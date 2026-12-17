/**
 * IUCN Red List API Token 輪流管理與全域平穩節流器
 * - 自動讀取 IUCN_API_TOKEN、IUCN_API_TOKEN2（以及後續 IUCN_API_TOKEN3...）並 Round-Robin 輪流使用
 * - 由於 IUCN API v4（Cloudflare）實施 IP 層級速率限制（約 ~90 req/min），
 *   內建全域節流排程器將請求均勻分散（預設每 720ms 一次，約 83 req/min），避免爆發請求觸發 60 秒罰停。
 */

const DEFAULT_INTERVAL_MS = 620;
const MIN_INTERVAL_MS = 540;
const MAX_INTERVAL_MS = 1100;

let nextTokenIndex = 0;
let currentIntervalMs = DEFAULT_INTERVAL_MS;
let safeFloorIntervalMs = MIN_INTERVAL_MS;
let nextAllowedAt = 0;
let consecutiveSuccesses = 0;

/**
 * 取得所有已設定的 IUCN API Token（去重、去除空白）
 */
export function getIucnApiTokens(): string[] {
  const candidates: Array<string | undefined> = [
    process.env.IUCN_API_TOKEN,
    process.env.IUCN_API_TOKEN2,
    process.env.IUCN_API_TOKEN3,
    process.env.IUCN_API_TOKEN4,
    process.env.IUCN_API_TOKEN5,
  ];

  const unique: string[] = [];
  const seen = new Set<string>();
  for (const raw of candidates) {
    const trimmed = (raw || '').trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      unique.push(trimmed);
    }
  }
  return unique;
}

/**
 * 以 Round-Robin 輪流取得下一條 IUCN API Token
 */
export function acquireIucnToken(): {
  token: string | null;
  totalTokens: number;
} {
  const tokens = getIucnApiTokens();
  if (tokens.length === 0) {
    return { token: null, totalTokens: 0 };
  }

  const idx = nextTokenIndex % tokens.length;
  nextTokenIndex = (idx + 1) % tokens.length;
  return { token: tokens[idx], totalTokens: tokens.length };
}

/**
 * 全域請求節流排程：確保對 IUCN API 的請求以安全間隔平穩發出，避免觸發 Cloudflare 429
 */
export async function waitForIucnRequestSlot(): Promise<void> {
  const now = Date.now();
  const scheduledAt = Math.max(now, nextAllowedAt);
  nextAllowedAt = scheduledAt + currentIntervalMs;
  const waitMs = scheduledAt - now;
  if (waitMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
}

/**
 * 記錄成功回應：連續穩定成功後自動微幅加速，貼近不觸發 429 的最高安全速率
 */
export function recordIucnRequestSuccess(): void {
  consecutiveSuccesses += 1;
  if (consecutiveSuccesses >= 40 && currentIntervalMs > safeFloorIntervalMs) {
    currentIntervalMs = Math.max(safeFloorIntervalMs, currentIntervalMs - 20);
    consecutiveSuccesses = 0;
  }
}

/**
 * 記錄觸發 429 限流：同步鎖定全域冷卻時間並調高安全下限，避免反覆撞限流
 */
export function recordIucnRateLimitHit(retryAfterSeconds: number): void {
  const safeSeconds = Math.max(1, retryAfterSeconds);
  const cooldownUntil = Date.now() + safeSeconds * 1000;
  if (cooldownUntil > nextAllowedAt) {
    nextAllowedAt = cooldownUntil;
  }
  consecutiveSuccesses = 0;
  const nextInterval = Math.min(MAX_INTERVAL_MS, currentIntervalMs + 80);
  currentIntervalMs = nextInterval;
  // 提高安全下限，避免下次又探回剛才撞牆的速度
  safeFloorIntervalMs = Math.min(MAX_INTERVAL_MS, Math.max(safeFloorIntervalMs, nextInterval - 20));
}
