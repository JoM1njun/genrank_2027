/**
 * 서버 전용 GenRank.com 외부 세부 링크 404 검증·캐시 헬퍼
 *
 * - 외부 상세 경로가 404/410으로 응답하면 서버 메모리 캐시에 기록해
 *   화면 렌더링 시 깨진 링크 대신 안전한 폴백(측정 주·출처 안내 또는 유효 허브 링크)으로 전환한다.
 * - 무료 쿼터 및 레이트리밋(429) 보호를 위해 URL당 6시간 캐시·1.5초 타임아웃·요청당 최대 3건만 검증한다.
 */

import { resolveSafeGenRankUrl } from "../genrankLinks.ts";

interface UrlHealthEntry {
  status: "ok" | "not_found" | "indeterminate";
  httpStatus: number;
  expiresAt: number;
}

const CACHE_TTL_OK_MS = 6 * 60 * 60 * 1000; // 6시간
const CACHE_TTL_404_MS = 60 * 60 * 1000; // 1시간
const CACHE_TTL_INDETERMINATE_MS = 10 * 60 * 1000; // 10분
const HEAD_TIMEOUT_MS = 1500;
const MAX_PROBES_PER_CALL = 6;

const urlHealthCache = new Map<string, UrlHealthEntry>();

function assertServerOnly(): void {
  if (typeof window !== "undefined") {
    throw new Error("genrank-links validator can only run on the server.");
  }
}

/**
 * 단일 외부 GenRank URL이 404/410인지 서버에서 확인한다.
 * - 404/410이면 "not_found"를 반환해 화면 노출을 차단한다.
 * - 오프라인·타임아웃·429 응답은 서비스 중단을 막기 위해 "indeterminate"로 안전 처리한다.
 */
export async function checkGenRankUrlHealth(rawUrl: string): Promise<UrlHealthEntry> {
  assertServerOnly();
  const safe = resolveSafeGenRankUrl(rawUrl, { allowRootPath: true });
  if (!safe) {
    return { status: "not_found", httpStatus: 400, expiresAt: Date.now() + CACHE_TTL_404_MS };
  }

  const now = Date.now();
  const cached = urlHealthCache.get(safe);
  if (cached && now < cached.expiresAt) {
    return cached;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HEAD_TIMEOUT_MS);

  try {
    const res = await fetch(safe, {
      method: "HEAD",
      redirect: "follow",
      signal: controller.signal,
    });

    const isBroken = res.status === 404 || res.status === 410;
    const isOk = res.status >= 200 && res.status < 400;
    const entry: UrlHealthEntry = isBroken
      ? { status: "not_found", httpStatus: res.status, expiresAt: now + CACHE_TTL_404_MS }
      : isOk
        ? { status: "ok", httpStatus: res.status, expiresAt: now + CACHE_TTL_OK_MS }
        : {
            status: "indeterminate",
            httpStatus: res.status,
            expiresAt: now + CACHE_TTL_INDETERMINATE_MS,
          };

    urlHealthCache.set(safe, entry);
    return entry;
  } catch {
    const entry: UrlHealthEntry = {
      status: "indeterminate",
      httpStatus: 0,
      expiresAt: now + CACHE_TTL_INDETERMINATE_MS,
    };
    urlHealthCache.set(safe, entry);
    return entry;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 후보 외부 GenRank URL 목록 중 404/410으로 판명된 URL 집합을 반환한다.
 */
export async function detectBrokenGenRankUrls(
  candidateUrls: Array<string | null | undefined>
): Promise<Set<string>> {
  assertServerOnly();
  const broken = new Set<string>();
  const uniqueSafeUrls: string[] = [];

  for (const raw of candidateUrls) {
    const safe = resolveSafeGenRankUrl(raw, { allowRootPath: false });
    if (safe && !uniqueSafeUrls.includes(safe)) {
      uniqueSafeUrls.push(safe);
    }
  }

  const toCheck = uniqueSafeUrls.slice(0, MAX_PROBES_PER_CALL);
  for (const url of toCheck) {
    const health = await checkGenRankUrlHealth(url);
    if (health.status === "not_found") {
      broken.add(url);
    }
  }

  return broken;
}
