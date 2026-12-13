export type RateLimitDecision = {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
};

const WINDOW_MS = 60 * 60 * 1000; // 1 hour

/**
 * Lightweight per-IP sliding-window rate limiter inside the Worker isolate.
 * Keeps Workers Free tier quota safe when the worker is exposed with a default URL.
 */
export class IpRateLimiter {
  private buckets = new Map<string, number[]>();

  check(ip: string, maxPerHour: number, now = Date.now()): RateLimitDecision {
    if (maxPerHour <= 0) {
      return { allowed: true, remaining: Number.MAX_SAFE_INTEGER, retryAfterSeconds: 0 };
    }

    const cutoff = now - WINDOW_MS;
    const recent = (this.buckets.get(ip) ?? []).filter(ts => ts > cutoff);

    if (recent.length >= maxPerHour) {
      const oldest = recent[0];
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + WINDOW_MS - now) / 1000));
      this.buckets.set(ip, recent);
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }

    recent.push(now);
    this.buckets.set(ip, recent);

    // Prevent unbounded memory growth across many unique IPs
    if (this.buckets.size > 2000) {
      for (const [key, timestamps] of this.buckets) {
        if (timestamps.every(ts => ts <= cutoff)) {
          this.buckets.delete(key);
        }
      }
    }

    return {
      allowed: true,
      remaining: Math.max(0, maxPerHour - recent.length),
      retryAfterSeconds: 0,
    };
  }

  reset(): void {
    this.buckets.clear();
  }
}
