/**
 * 서버 전용 하이브리드 GenRank.com API v2 클라이언트 (주간/revalidate 캐시 + 스냅샷 폴백)
 *
 * 설계 원칙:
 * - 모든 호출은 서버 전용(Route Handlers / Server Components)에서만 수행한다.
 * - GENRANK_API_KEY 및 GENRANK_BASE_URL은 절대 클라이언트 응답이나 로그에 노출하지 않는다.
 * - 무료 쿼터(분 10 / 일 100 / 월 1,000) 보호를 위해 주간 키 + 1시간(3600s) 캐시 및
 *   실패 시 5분 네거티브 캐시를 두고, 실패/타임아웃/키 미설정 시 즉시 로컬 스냅샷으로 폴백한다.
 */

import {
  GENRANK_ATTRIBUTION,
  getMeasurementWeekStart,
  resolveSafeSourceQuestionUrl,
} from "../attribution.ts";
import {
  KNOWN_ENTITY_ALIASES,
  normalizeEntityKey,
  resolveCanonicalEntity,
} from "./entity-normalizer.ts";

export interface GenRankSyncMetadata {
  source_mode: "live-api" | "snapshot-fallback";
  source_mode_label: string;
  api_endpoints_label: string;
  week_start: string;
  total_categories_count: number;
  total_questions_count: number;
  mentioned_artifacts_count: number;
  last_synced_at: string;
  next_refresh_date: string;
  days_until_next_refresh: number;
  revalidate_seconds: number;
  stale_header: string | null;
  live_verified_urls: string[];
  live_mentioned_canonicals: string[];
}

interface CachedLiveProbe {
  cacheKey: string;
  expiresAt: number;
  result: LiveGenRankProbeResult;
}

export interface LiveGenRankProbeResult {
  ok: boolean;
  week_start: string | null;
  total_categories_count: number;
  total_questions_count: number;
  mentioned_canonicals: string[];
  verified_question_urls: string[];
  fetched_at: string;
  stale_header: string | null;
  fallback_reason: string | null;
}

const REVALIDATE_SECONDS = 3600; // 1시간 캐시
const SUCCESS_CACHE_TTL_MS = REVALIDATE_SECONDS * 1000;
const FAILURE_CACHE_TTL_MS = 5 * 60 * 1000; // 실패 시 5분 네거티브 캐시로 쿼터/지연 보호
const LIVE_TIMEOUT_MS = 2800;
const MUSEUM_CATEGORY_PATTERN = /박물관|미술관|전시|문화|관광|여행|museum|gallery|art|culture|travel/i;

let memoryCache: CachedLiveProbe | null = null;
let inFlightPromise: Promise<LiveGenRankProbeResult> | null = null;

function assertServerOnly(): void {
  if (typeof window !== "undefined") {
    throw new Error("genrank-live client can only run on the server.");
  }
}

/**
 * KST 기준 다음 월요일 갱신 날짜와 남은 일수(D-day)를 동적으로 계산한다.
 */
export function computeNextMondayRefresh(referenceDate: Date = new Date()): {
  next_refresh_date: string;
  days_until_next_refresh: number;
} {
  // KST (+09:00) 기준으로 날짜 경계를 계산
  const kstMs = referenceDate.getTime() + 9 * 60 * 60 * 1000;
  const kstDate = new Date(kstMs);
  const year = kstDate.getUTCFullYear();
  const month = kstDate.getUTCMonth();
  const day = kstDate.getUTCDate();
  const dayOfWeek = kstDate.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat

  // 월요일(1)까지 남은 일수: 월요일이면 다음 주 월요일까지 7일(또는 당일 갱신 완료 후 다음 주기)
  const daysUntilNextMonday = dayOfWeek === 1 ? 7 : (8 - dayOfWeek) % 7;
  const targetUtc = new Date(Date.UTC(year, month, day + daysUntilNextMonday));
  const yyyy = targetUtc.getUTCFullYear();
  const mm = String(targetUtc.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(targetUtc.getUTCDate()).padStart(2, "0");

  return {
    next_refresh_date: `${yyyy}-${mm}-${dd}`,
    days_until_next_refresh: daysUntilNextMonday,
  };
}

function extractArray(payload: unknown, keys: string[]): unknown[] {
  if (Array.isArray(payload)) {
    return payload;
  }
  if (typeof payload === "object" && payload !== null) {
    const rec = payload as Record<string, unknown>;
    for (const k of keys) {
      if (Array.isArray(rec[k])) {
        return rec[k] as unknown[];
      }
    }
    if (typeof rec.data === "object" && rec.data !== null) {
      return extractArray(rec.data, keys);
    }
  }
  return [];
}

function extractWeekStartFromPayload(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null) {
    return null;
  }
  const rec = payload as Record<string, unknown>;
  for (const key of ["week_start", "measured_week", "week", "period_start"]) {
    const val = rec[key];
    if (typeof val === "string" && /^\d{4}-\d{2}-\d{2}/.test(val)) {
      return val.slice(0, 10);
    }
  }
  if (typeof rec.meta === "object" && rec.meta !== null) {
    return extractWeekStartFromPayload(rec.meta);
  }
  if (typeof rec.data === "object" && rec.data !== null) {
    return extractWeekStartFromPayload(rec.data);
  }
  return null;
}

function extractCanonicalsFromUnknown(payload: unknown): string[] {
  const found = new Set<string>();
  const rawStrings: string[] = [];

  const walk = (node: unknown, depth: number): void => {
    if (depth > 4 || node === null || node === undefined) return;
    if (typeof node === "string") {
      if (node.length >= 2) {
        rawStrings.push(node);
      }
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node.slice(0, 60)) {
        walk(item, depth + 1);
      }
      return;
    }
    if (typeof node === "object") {
      const obj = node as Record<string, unknown>;
      for (const key of [
        "name",
        "entity",
        "title",
        "text",
        "answer",
        "response",
        "summary",
        "entities",
        "mentions",
        "results",
        "items",
        "data",
      ]) {
        if (key in obj) {
          walk(obj[key], depth + 1);
        }
      }
    }
  };

  walk(payload, 0);

  const combinedNorm = normalizeEntityKey(rawStrings.join(" "));
  if (combinedNorm.length > 0) {
    for (const rule of KNOWN_ENTITY_ALIASES) {
      if (rule.category === "museum") continue;
      const keys = [rule.canonical, ...rule.aliases].map(normalizeEntityKey);
      if (keys.some((k) => k.length >= 3 && combinedNorm.includes(k))) {
        found.add(rule.canonical);
      }
    }
  }

  for (const str of rawStrings) {
    if (str.length >= 2 && str.length <= 40) {
      const resolved = resolveCanonicalEntity(str);
      if (resolved.category === "artifact") {
        found.add(resolved.canonical);
      }
    }
  }

  return Array.from(found);
}

async function fetchGenRankJson(
  url: string,
  apiKey: string,
  options?: { method?: "GET" | "POST"; body?: unknown }
): Promise<{ ok: boolean; status: number; data: unknown; staleHeader: string | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LIVE_TIMEOUT_MS);

  try {
    const method = options?.method ?? "GET";
    const headers: Record<string, string> = {
      Accept: "application/json",
      Authorization: `Bearer ${apiKey}`,
      "X-API-Key": apiKey,
    };
    let body: string | undefined;
    if (method === "POST" && options?.body !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(options.body);
    }

    const res = await fetch(url, {
      method,
      headers,
      body,
      signal: controller.signal,
      next: { revalidate: REVALIDATE_SECONDS },
    });

    const staleHeader = res.headers.get("x-genrank-stale");
    if (!res.ok) {
      return { ok: false, status: res.status, data: null, staleHeader };
    }

    const text = await res.text();
    const data = text.trim().length > 0 ? (JSON.parse(text) as unknown) : null;
    return { ok: true, status: res.status, data, staleHeader };
  } catch {
    return { ok: false, status: 0, data: null, staleHeader: null };
  } finally {
    clearTimeout(timer);
  }
}

async function runLiveProbe(): Promise<LiveGenRankProbeResult> {
  assertServerOnly();
  const nowIso = new Date().toISOString();
  const baseUrl = process.env.GENRANK_BASE_URL?.trim().replace(/\/+$/, "");
  const apiKey = process.env.GENRANK_API_KEY?.trim();

  if (!baseUrl || !apiKey) {
    return {
      ok: false,
      week_start: null,
      total_categories_count: 0,
      total_questions_count: 0,
      mentioned_canonicals: [],
      verified_question_urls: [],
      fetched_at: nowIso,
      stale_header: null,
      fallback_reason: "env_unconfigured",
    };
  }

  // 1) GET /categories (revalidate 1시간 캐시)
  const catRes = await fetchGenRankJson(`${baseUrl}/categories`, apiKey);
  if (!catRes.ok || !catRes.data) {
    return {
      ok: false,
      week_start: null,
      total_categories_count: 0,
      total_questions_count: 0,
      mentioned_canonicals: [],
      verified_question_urls: [],
      fetched_at: nowIso,
      stale_header: catRes.staleHeader,
      fallback_reason: catRes.status > 0 ? `http_${catRes.status}` : "network_or_timeout",
    };
  }

  const rawCategories = extractArray(catRes.data, ["categories", "items", "results"]) as Array<
    Record<string, unknown>
  >;
  const matchedCategories = rawCategories.filter((cat) => {
    const label = `${String(cat.key ?? "")} ${String(cat.slug ?? "")} ${String(cat.name ?? "")} ${String(cat.title ?? "")}`;
    return MUSEUM_CATEGORY_PATTERN.test(label);
  });

  const targetCategories = (matchedCategories.length > 0 ? matchedCategories : rawCategories).slice(
    0,
    2
  );

  let detectedWeekStart = extractWeekStartFromPayload(catRes.data);
  let totalQuestionsCount = 0;
  let staleHeader = catRes.staleHeader;
  const questionIds: string[] = [];
  const verifiedUrls = new Set<string>();
  const mentionedCanonicals = new Set<string>();

  // 2) GET /categories/{key}/questions
  for (const cat of targetCategories) {
    const key = String(cat.key ?? cat.slug ?? cat.id ?? "").trim();
    if (!key) continue;

    const qRes = await fetchGenRankJson(
      `${baseUrl}/categories/${encodeURIComponent(key)}/questions`,
      apiKey
    );
    if (!qRes.ok || !qRes.data) continue;

    if (qRes.staleHeader && !staleHeader) {
      staleHeader = qRes.staleHeader;
    }
    if (!detectedWeekStart) {
      detectedWeekStart = extractWeekStartFromPayload(qRes.data);
    }

    const rawQuestions = extractArray(qRes.data, ["questions", "items", "results"]) as Array<
      Record<string, unknown>
    >;
    totalQuestionsCount += rawQuestions.length;

    for (const q of rawQuestions) {
      if (q.retired === true || q.status === "retired") continue;
      const qId = String(q.id ?? q.question_id ?? q.slug ?? "").trim();
      if (qId && questionIds.length < 20) {
        questionIds.push(qId);
      }
      const rawUrl =
        (typeof q.url === "string" && q.url) ||
        (typeof q.page_url === "string" && q.page_url) ||
        null;
      const safeUrl = resolveSafeSourceQuestionUrl(rawUrl, { isLiveVerified: true });
      if (safeUrl) {
        verifiedUrls.add(safeUrl);
      }
    }
  }

  // 3) POST /questions/results (최대 20개 일괄 조회로 언급 엔티티 교차 보강)
  if (questionIds.length > 0) {
    const rRes = await fetchGenRankJson(`${baseUrl}/questions/results`, apiKey, {
      method: "POST",
      body: { question_ids: questionIds.slice(0, 20) },
    });
    if (rRes.ok && rRes.data) {
      if (rRes.staleHeader && !staleHeader) {
        staleHeader = rRes.staleHeader;
      }
      if (!detectedWeekStart) {
        detectedWeekStart = extractWeekStartFromPayload(rRes.data);
      }
      for (const canonical of extractCanonicalsFromUnknown(rRes.data)) {
        mentionedCanonicals.add(canonical);
      }
    }
  }

  return {
    ok: true,
    week_start: detectedWeekStart,
    total_categories_count: rawCategories.length,
    total_questions_count: totalQuestionsCount,
    mentioned_canonicals: Array.from(mentionedCanonicals),
    verified_question_urls: Array.from(verifiedUrls),
    fetched_at: nowIso,
    stale_header: staleHeader,
    fallback_reason: null,
  };
}

/**
 * 주간 키 + 1시간 캐시 기반 하이브리드 GenRank API 조회
 * - 동일 주/TTL 내에서는 메모리 캐시를 재사용해 응답 지연과 무료 쿼터 소모를 방지한다.
 * - API 장애·타임아웃·오프라인 환경에서는 예외를 던지지 않고 ok: false를 반환해 스냅샷 폴백으로 안전하게 전환한다.
 */
export async function probeGenRankLiveCached(
  referenceDate: Date = new Date()
): Promise<LiveGenRankProbeResult> {
  assertServerOnly();
  const weekKey = getMeasurementWeekStart(referenceDate);
  const now = Date.now();

  if (memoryCache && memoryCache.cacheKey === weekKey && now < memoryCache.expiresAt) {
    return memoryCache.result;
  }

  if (!inFlightPromise) {
    inFlightPromise = runLiveProbe()
      .then((result) => {
        memoryCache = {
          cacheKey: weekKey,
          expiresAt: Date.now() + (result.ok ? SUCCESS_CACHE_TTL_MS : FAILURE_CACHE_TTL_MS),
          result,
        };
        return result;
      })
      .finally(() => {
        inFlightPromise = null;
      });
  }

  return inFlightPromise;
}

export function buildGenRankSyncMetadata(params: {
  liveProbe: LiveGenRankProbeResult | null;
  snapshotWeekStart: string;
  snapshotGeneratedAt: string;
  snapshotQuestionsCount: number;
  snapshotMentionedCount: number;
  referenceDate?: Date;
}): GenRankSyncMetadata {
  const refDate = params.referenceDate ?? new Date();
  const { next_refresh_date, days_until_next_refresh } = computeNextMondayRefresh(refDate);
  const isLive = Boolean(params.liveProbe?.ok);

  const effectiveWeekStart =
    (isLive && params.liveProbe?.week_start) || params.snapshotWeekStart;
  const effectiveQuestionsCount =
    isLive && (params.liveProbe?.total_questions_count ?? 0) > 0
      ? params.liveProbe!.total_questions_count
      : params.snapshotQuestionsCount;
  const effectiveMentionedCount = Math.max(
    params.snapshotMentionedCount,
    isLive ? (params.liveProbe?.mentioned_canonicals.length ?? 0) : 0
  );

  return {
    source_mode: isLive ? "live-api" : "snapshot-fallback",
    source_mode_label: isLive
      ? "GenRank API 캐시 연동 (실시간)"
      : "GenRank 주간 스냅샷 폴백",
    api_endpoints_label: "GenRank API v2 (/categories · /questions · /results)",
    week_start: effectiveWeekStart,
    total_categories_count: isLive ? (params.liveProbe?.total_categories_count ?? 0) : 0,
    total_questions_count: effectiveQuestionsCount,
    mentioned_artifacts_count: effectiveMentionedCount,
    last_synced_at:
      isLive && params.liveProbe?.fetched_at
        ? params.liveProbe.fetched_at
        : params.snapshotGeneratedAt,
    next_refresh_date,
    days_until_next_refresh,
    revalidate_seconds: REVALIDATE_SECONDS,
    stale_header: isLive ? (params.liveProbe?.stale_header ?? null) : null,
    live_verified_urls: isLive ? (params.liveProbe?.verified_question_urls ?? []) : [],
    live_mentioned_canonicals: isLive ? (params.liveProbe?.mentioned_canonicals ?? []) : [],
  };
}

export const GENRANK_LIVE_DEFAULTS = {
  revalidateSeconds: REVALIDATE_SECONDS,
  siteUrl: GENRANK_ATTRIBUTION.siteUrl,
} as const;
