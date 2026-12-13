import { extractJsonObject, normalizeScannedPayload } from './normalize';
import { IpRateLimiter } from './rateLimit';
import { buildUserPrompt, OMR_SYSTEM_PROMPT } from './visionPrompt';

export interface Env {
  AI: {
    run(model: string, input: Record<string, unknown>): Promise<unknown>;
  };
  VISION_MODEL?: string;
  ALLOWED_ORIGIN?: string;
  RATE_LIMIT_MAX_PER_HOUR?: string;
  MAX_IMAGE_BYTES?: string;
  API_TOKEN?: string;
}

const DEFAULT_MODEL = '@cf/google/gemma-4-26b-a4b-it';
const DEFAULT_MAX_BYTES = 6 * 1024 * 1024;
const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export const rateLimiter = new IpRateLimiter();

function corsHeaders(env: Env): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };
}

function jsonResponse(env: Env, body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders(env),
      ...extraHeaders,
    },
  });
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function estimateBase64Bytes(base64: string): number {
  const cleaned = base64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  const padding = cleaned.endsWith('==') ? 2 : cleaned.endsWith('=') ? 1 : 0;
  return Math.floor((cleaned.length * 3) / 4) - padding;
}

function extractTextFromAiResponse(response: unknown): string {
  if (typeof response === 'string') return response;
  if (!response || typeof response !== 'object') {
    throw new Error('Phản hồi từ Workers AI trống.');
  }
  const obj = response as Record<string, unknown>;
  if (typeof obj.response === 'string') return obj.response;
  if (Array.isArray(obj.choices) && obj.choices.length > 0) {
    const first = obj.choices[0] as { message?: { content?: unknown } };
    if (typeof first.message?.content === 'string') return first.message.content;
  }
  if (typeof obj.result === 'string') return obj.result;
  return JSON.stringify(response);
}

export async function handleRequest(request: Request, env: Env): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(env) });
  }

  const url = new URL(request.url);
  const model = env.VISION_MODEL || DEFAULT_MODEL;

  if (request.method === 'GET' && url.pathname === '/health') {
    return jsonResponse(env, {
      ok: true,
      engine: 'cloudflare-workers-ai',
      model,
      authRequired: Boolean(env.API_TOKEN),
      rateLimitPerHour: Number(env.RATE_LIMIT_MAX_PER_HOUR ?? 20),
    });
  }

  if (request.method === 'POST' && url.pathname === '/api/v1/scan') {
    // Optional token protection when deployed with `wrangler secret put API_TOKEN`
    if (env.API_TOKEN) {
      const auth = request.headers.get('Authorization') ?? '';
      if (auth !== `Bearer ${env.API_TOKEN}`) {
        return jsonResponse(env, { error: 'Thiếu hoặc sai mã truy cập (API Token).' }, 401);
      }
    }

    // Per-IP hourly rate limiting
    const ip = request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || 'anonymous';
    const maxPerHour = Number(env.RATE_LIMIT_MAX_PER_HOUR ?? 20);
    const limit = rateLimiter.check(ip, Number.isFinite(maxPerHour) ? maxPerHour : 20);
    if (!limit.allowed) {
      return jsonResponse(
        env,
        {
          error: `Bạn đã vượt giới hạn lượt quét trong giờ (${maxPerHour} lượt/giờ). Vui lòng thử lại sau.`,
        },
        429,
        { 'Retry-After': String(limit.retryAfterSeconds) },
      );
    }

    const maxBytes = Number(env.MAX_IMAGE_BYTES ?? DEFAULT_MAX_BYTES);
    const contentType = request.headers.get('Content-Type') ?? '';
    let imageBase64 = '';
    let mimeType = 'image/jpeg';
    let fileName: string | undefined;

    try {
      if (contentType.includes('multipart/form-data')) {
        const form = await request.formData();
        const file = form.get('file');
        if (!file || typeof file === 'string') {
          return jsonResponse(env, { error: 'Không tìm thấy tệp ảnh tải lên (trường "file").' }, 400);
        }
        mimeType = file.type || 'image/jpeg';
        fileName = file.name || undefined;
        if (!ALLOWED_MIMES.has(mimeType)) {
          return jsonResponse(
            env,
            { error: `Định dạng "${mimeType}" không hỗ trợ. Hãy gửi ảnh JPG, PNG hoặc WEBP.` },
            415,
          );
        }
        if (file.size > maxBytes) {
          return jsonResponse(
            env,
            { error: `Ảnh vượt quá giới hạn ${(maxBytes / (1024 * 1024)).toFixed(0)} MB.` },
            413,
          );
        }
        imageBase64 = arrayBufferToBase64(await file.arrayBuffer());
      } else {
        const body = (await request.json()) as {
          imageBase64?: unknown;
          mimeType?: unknown;
          fileName?: unknown;
        };
        if (typeof body.imageBase64 !== 'string' || !body.imageBase64.trim()) {
          return jsonResponse(env, { error: 'Thiếu dữ liệu ảnh (imageBase64).' }, 400);
        }
        mimeType = typeof body.mimeType === 'string' && body.mimeType ? body.mimeType : 'image/jpeg';
        fileName = typeof body.fileName === 'string' ? body.fileName : undefined;
        if (!ALLOWED_MIMES.has(mimeType)) {
          return jsonResponse(
            env,
            { error: `Định dạng "${mimeType}" không hỗ trợ. Hãy gửi ảnh JPG, PNG hoặc WEBP.` },
            415,
          );
        }
        const cleaned = body.imageBase64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
        if (estimateBase64Bytes(cleaned) > maxBytes) {
          return jsonResponse(
            env,
            { error: `Ảnh vượt quá giới hạn ${(maxBytes / (1024 * 1024)).toFixed(0)} MB.` },
            413,
          );
        }
        imageBase64 = cleaned;
      }
    } catch {
      return jsonResponse(env, { error: 'Không đọc được nội dung yêu cầu tải ảnh.' }, 400);
    }

    if (!env.AI || typeof env.AI.run !== 'function') {
      return jsonResponse(env, { error: 'Chưa gắn binding Workers AI (env.AI).' }, 500);
    }

    try {
      const dataUrl = `data:${mimeType};base64,${imageBase64}`;
      const aiResponse = await env.AI.run(model, {
        messages: [
          { role: 'system', content: OMR_SYSTEM_PROMPT },
          {
            role: 'user',
            content: [
              { type: 'text', text: buildUserPrompt(fileName) },
              { type: 'image_url', image_url: { url: dataUrl } },
            ],
          },
        ],
        max_tokens: 4096,
        temperature: 0.1,
      });

      const rawText = extractTextFromAiResponse(aiResponse);
      const parsed = extractJsonObject(rawText);
      const normalized = normalizeScannedPayload(
        parsed,
        fileName ? fileName.replace(/\.[^.]+$/, '') : 'Bản nhạc quét từ tài liệu',
      );

      return jsonResponse(
        env,
        {
          ...normalized,
          model,
        },
        200,
        { 'X-RateLimit-Remaining': String(limit.remaining) },
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Lỗi không xác định khi nhận diện bản nhạc.';
      return jsonResponse(
        env,
        { error: `Không thể phân tích bản nhạc từ ảnh: ${message}` },
        502,
      );
    }
  }

  return jsonResponse(env, { error: 'Không tìm thấy endpoint yêu cầu.' }, 404);
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handleRequest(request, env);
  },
};
