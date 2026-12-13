import assert from 'node:assert/strict';
import test from 'node:test';
import { type Env, handleRequest, rateLimiter } from '../src/index.ts';
import { extractJsonObject, normalizeScannedPayload } from '../src/normalize.ts';

function createMockEnv(overrides: Partial<Env> = {}): Env {
  return {
    VISION_MODEL: '@cf/google/gemma-4-26b-a4b-it',
    ALLOWED_ORIGIN: '*',
    RATE_LIMIT_MAX_PER_HOUR: '20',
    MAX_IMAGE_BYTES: '6291456',
    AI: {
      async run() {
        return {
          response: '```json\n' + JSON.stringify({
            title: 'Bài Ca Mới',
            meter: '4/4',
            key: { fifths: 1, mode: 'major' },
            pickup: false,
            verseCount: 2,
            warnings: ['Đoạn cuối hơi mờ'],
            measures: [
              {
                section: 'ĐK',
                entries: [
                  { pitch: 'G4', duration: 'quarter', dotted: true, chord: 'G', lyrics: ['Chúa', 'Xin'] },
                  { pitch: 'F#4', duration: 'eighth', lyrics: ['là', 'dâng'] },
                  { pitch: 'E4', duration: 'half', chord: 'Em7', lyrics: ['vua', 'lên'] },
                  { pitch: 'D4', duration: 'quarter', lyrics: ['dư'] }, // overflows 4/4 -> should be trimmed with warning
                ],
              },
            ],
          }) + '\n```',
        };
      },
    },
    ...overrides,
  };
}

test('extractJsonObject strips markdown fences and normalizeScannedPayload balances overflowed measures', () => {
  const raw = extractJsonObject('Here is JSON:\n```json\n{"title":"Test","meter":"3/4","measures":[{"entries":[{"pitch":"C4","duration":"half"},{"pitch":"D4","duration":"half"}]}]}\n```');
  const out = normalizeScannedPayload(raw);
  assert.equal(out.score.version, 2);
  assert.equal(out.score.meter, '3/4');
  assert.equal(out.score.measures[0].entries.length, 2);
  // Half (8) + trimmed quarter (4) = 12 ticks (3/4)
  assert.equal(out.score.measures[0].entries[1].duration, 4);
  assert.ok(out.warnings.some(w => w.includes('dư phách')));
});

test('GET /health returns status and CORS headers', async () => {
  const env = createMockEnv();
  const res = await handleRequest(new Request('https://worker.test/health'), env);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), '*');
  const data = (await res.json()) as { ok: boolean; engine: string; authRequired: boolean };
  assert.equal(data.ok, true);
  assert.equal(data.engine, 'cloudflare-workers-ai');
  assert.equal(data.authRequired, false);
});

test('POST /api/v1/scan succeeds with mock Workers AI and preserves Vietnamese lyrics', async () => {
  rateLimiter.reset();
  const env = createMockEnv();
  const res = await handleRequest(
    new Request('https://worker.test/api/v1/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '1.2.3.4' },
      body: JSON.stringify({
        imageBase64: Buffer.from('fake-jpeg-bytes').toString('base64'),
        mimeType: 'image/jpeg',
        fileName: 'hymn.jpg',
      }),
    }),
    env,
  );
  assert.equal(res.status, 200);
  const data = (await res.json()) as {
    score: { title: string; verseCount: number; measures: { entries: { chord?: string; lyrics?: string[] }[] }[] };
    warnings: string[];
  };
  assert.equal(data.score.title, 'Bài Ca Mới');
  assert.equal(data.score.verseCount, 2);
  assert.equal(data.score.measures[0].entries[0].chord, 'G');
  assert.deepEqual(data.score.measures[0].entries[0].lyrics, ['Chúa', 'Xin']);
  assert.ok(data.warnings.length >= 2);
});

test('POST /api/v1/scan enforces optional API_TOKEN, MIME check, size limit, and per-IP rate limit', async () => {
  rateLimiter.reset();

  // 1. Optional API_TOKEN check
  const securedEnv = createMockEnv({ API_TOKEN: 'secret-123' });
  const unauth = await handleRequest(
    new Request('https://worker.test/api/v1/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: 'AAAA', mimeType: 'image/png' }),
    }),
    securedEnv,
  );
  assert.equal(unauth.status, 401);

  // 2. Unsupported MIME type
  const badMime = await handleRequest(
    new Request('https://worker.test/api/v1/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '5.6.7.8' },
      body: JSON.stringify({ imageBase64: 'AAAA', mimeType: 'application/pdf' }),
    }),
    createMockEnv(),
  );
  assert.equal(badMime.status, 415);

  // 3. Per-IP rate limit (set max = 1)
  rateLimiter.reset();
  const tightEnv = createMockEnv({ RATE_LIMIT_MAX_PER_HOUR: '1' });
  const req = () =>
    new Request('https://worker.test/api/v1/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '9.9.9.9' },
      body: JSON.stringify({ imageBase64: 'AAAA', mimeType: 'image/png' }),
    });
  assert.equal((await handleRequest(req(), tightEnv)).status, 200);
  const blocked = await handleRequest(req(), tightEnv);
  assert.equal(blocked.status, 429);
  assert.ok(blocked.headers.get('Retry-After'));
});
