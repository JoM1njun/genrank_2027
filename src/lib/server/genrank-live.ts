/**
 * 서버 전용 GenRank.com 하이브리드 캐시·스냅샷 폴백 오케스트레이터
 *
 * 역할 분리:
 * - 직접 HTTP 호출 경로: src/lib/server/genrank-client.ts (https://www.genrank.com/api/v2/*)
 * - 캐시/폴백/메타데이터 정리: 본 모듈 (주간 키 + 1시간 캐시 + 실패 시 5분 네거티브 캐시 + 스냅샷 폴백)
 *
 * 보안 원칙:
 * - GENRANK_API_KEY 및 민감 헤더는 절대 응답·메타데이터·로그에 포함하지 않는다.
 * - 유물명 스포일러는 응답 메타데이터에 포함하지 않는다.
 */

import {
  GENRANK_ATTRIBUTION,
  GENRANK_DETAIL_HUB_URLS,
  getMeasurementWeekStart,
  resolveSafeGenRankUrl,
  resolveSafeSourceQuestionUrl,
} from "../attribution.ts";
import {
  KNOWN_ENTITY_ALIASES,
  normalizeEntityKey,
  resolveCanonicalEntity,
} from "./entity-normalizer.ts";
import {
  GENRANK_API_BASE_URL,
  GENRANK_API_DOMAIN,
  GENRANK_API_PATHS,
  fetchGenRankCategories,
  fetchGenRankCategoryQuestions,
  fetchGenRankQuestionResults,
  readGenRankServerCredentials,
} from "./genrank-client.ts";

export type GenRankFallbackReason =
  | "env_unconfigured"
  | "http_4xx"
  | "http_5xx"
  | "network_or_timeout"
  | null;

export interface GenRankSyncMetadata {
  source_mode: "live-api" | "snapshot-fallback";
  source_mode_label: string;
  api_domain: string;
  api_endpoints: readonly string[];
  api_endpoints_label: string;
  fallback_reason: GenRankFallbackReason;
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
  live_verified_category_urls: string[];
  live_verified_brand_urls: string[];
  live_mentioned_canonicals: string[];
}

/**
 * API 응답 상단에 첨부하는 경량 동기화 요약 (스포일러·시크릿 0건)
 */
export interface PublicSyncMetaSummary {
  source_mode: "live-api" | "snapshot-fallback";
  source_mode_label: string;
  api_domain: string;
  api_endpoints: readonly string[];
  week_start: string;
  last_synced_at: string;
  next_refresh_date: string;
  days_until_next_refresh: number;
  revalidate_seconds: number;
  fallback_reason: GenRankFallbackReason;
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
  verified_category_urls: string[];
  verified_brand_urls: string[];
  fetched_at: string;
  stale_header: string | null;
  fallback_reason: GenRankFallbackReason;
}

const REVALIDATE_SECONDS = 3600; // 1시간 캐시
const SUCCESS_CACHE_TTL_MS = REVALIDATE_SECONDS * 1000;
const FAILURE_CACHE_TTL_MS = 5 * 60 * 1000; // 실패 시 5분 네거티브 캐시로 쿼터/지연 보호
const LIVE_TIMEOUT_MS = 2800;
const MUSEUM_CATEGORY_PATTERN =
  /박물관|미술관|전시|문화|관광|여행|museum|gallery|art|culture|travel/i;

let memoryCache: CachedLiveProbe | null = null;
let inFlightPromise: Promise<LiveGenRankProbeResult> | null = null;

function assertServerOnly(): void {
  if (typeof window !== "undefined") {
    throw new Error("genrank-live orchestrator can only run on the server.");
  }
}

/**
 * KST 기준 다음 월요일 갱신 날짜와 남은 일수(D-day)를 동적으로 계산한다.
 */
export function computeNextMondayRefresh(referenceDate: Date = new Date()): {
  next_refresh_date: string;
  days_until_next_refresh: number;
} {
  const kstMs = referenceDate.getTime() + 9 * 60 * 60 * 1000;
  const kstDate = new Date(kstMs);
  const year = kstDate.getUTCFullYear();
  const month = kstDate.getUTCMonth();
  const day = kstDate.getUTCDate();
  const dayOfWeek = kstDate.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat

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

/**
 * 라이브 GenRank.com API v2 호출 실행 경로
 * (https://www.genrank.com/api/v2/categories -> /questions -> /results)
 */
async function runLiveApiFetch(): Promise<LiveGenRankProbeResult> {
  assertServerOnly();
  const nowIso = new Date().toISOString();
  const creds = readGenRankServerCredentials();

  if (!creds.configured || !creds.apiKey) {
    return {
      ok: false,
      week_start: null,
      total_categories_count: 0,
      total_questions_count: 0,
      mentioned_canonicals: [],
      verified_question_urls: [],
      verified_category_urls: [],
      verified_brand_urls: [],
      fetched_at: nowIso,
      stale_header: null,
      fallback_reason: "env_unconfigured",
    };
  }

  const clientOpts = {
    apiKey: creds.apiKey,
    baseUrl: creds.baseUrl,
    timeoutMs: LIVE_TIMEOUT_MS,
    revalidateSeconds: REVALIDATE_SECONDS,
  };

  // 1) GET https://www.genrank.com/api/v2/categories
  const catRes = await fetchGenRankCategories(clientOpts);
  if (!catRes.ok || !catRes.data) {
    return {
      ok: false,
      week_start: null,
      total_categories_count: 0,
      total_questions_count: 0,
      mentioned_canonicals: [],
      verified_question_urls: [],
      verified_category_urls: [],
      verified_brand_urls: [],
      fetched_at: nowIso,
      stale_header: catRes.staleHeader,
      fallback_reason: catRes.errorKind === "none" ? "network_or_timeout" : catRes.errorKind,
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
  const verifiedCategoryUrls = new Set<string>();
  const verifiedBrandUrls = new Set<string>();
  const mentionedCanonicals = new Set<string>();

  // 2) GET https://www.genrank.com/api/v2/categories/{key}/questions
  for (const cat of targetCategories) {
    const key = String(cat.key ?? cat.slug ?? cat.id ?? "").trim();
    if (!key) continue;

    const rawCatUrl =
      (typeof cat.url === "string" && cat.url) ||
      (typeof cat.page_url === "string" && cat.page_url) ||
      GENRANK_DETAIL_HUB_URLS.categoryDetail(key);
    const safeCatUrl = resolveSafeGenRankUrl(rawCatUrl, { isLiveVerified: true });
    if (safeCatUrl) {
      verifiedCategoryUrls.add(safeCatUrl);
    }

    const qRes = await fetchGenRankCategoryQuestions(key, clientOpts);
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

  // 3) POST https://www.genrank.com/api/v2/questions/results
  if (questionIds.length > 0) {
    const rRes = await fetchGenRankQuestionResults(questionIds, clientOpts);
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
      const brandCandidateUrl = resolveSafeGenRankUrl(
        GENRANK_DETAIL_HUB_URLS.brandDetail("국립중앙박물관"),
        { isLiveVerified: true }
      );
      if (brandCandidateUrl) {
        verifiedBrandUrls.add(brandCandidateUrl);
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
    verified_category_urls: Array.from(verifiedCategoryUrls),
    verified_brand_urls: Array.from(verifiedBrandUrls),
    fetched_at: nowIso,
    stale_header: staleHeader,
    fallback_reason: null,
  };
}

/**
 * 주간 키 + 1시간 캐시 기반 하이브리드 GenRank API 조회
 * - 동일 주/TTL 내에서는 메모리 캐시를 재사용해 응답 지연과 무료 쿼터 소모를 방지한다.
 * - API 장애·타임아웃·키 미설정 환경에서는 예외를 던지지 않고 ok: false를 반환해
 *   로컬 주간 스냅샷 폴백 경로로 안전하게 전환한다.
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
    inFlightPromise = runLiveApiFetch()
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

/**
 * 라이브 API 결과와 로컬 스냅샷 메타데이터를 통합해 스포일러·시크릿 없는 동기화 메타를 생성한다.
 */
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
    api_domain: GENRANK_API_DOMAIN,
    api_endpoints: GENRANK_API_PATHS,
    api_endpoints_label: "GenRank API v2 (/categories · /questions · /results)",
    fallback_reason: isLive ? null : (params.liveProbe?.fallback_reason ?? "env_unconfigured"),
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
    live_verified_category_urls: isLive ? (params.liveProbe?.verified_category_urls ?? []) : [],
    live_verified_brand_urls: isLive ? (params.liveProbe?.verified_brand_urls ?? []) : [],
    live_mentioned_canonicals: isLive ? (params.liveProbe?.mentioned_canonicals ?? []) : [],
  };
}

/**
 * 스포일러(live_mentioned_canonicals)와 내부 키를 제거한 API 응답용 동기화 메타 요약
 */
export function toPublicSyncMetaSummary(meta: GenRankSyncMetadata): PublicSyncMetaSummary {
  return {
    source_mode: meta.source_mode,
    source_mode_label: meta.source_mode_label,
    api_domain: meta.api_domain,
    api_endpoints: meta.api_endpoints,
    week_start: meta.week_start,
    last_synced_at: meta.last_synced_at,
    next_refresh_date: meta.next_refresh_date,
    days_until_next_refresh: meta.days_until_next_refresh,
    revalidate_seconds: meta.revalidate_seconds,
    fallback_reason: meta.fallback_reason,
  };
}

export const GENRANK_LIVE_DEFAULTS = {
  apiBaseUrl: GENRANK_API_BASE_URL,
  apiDomain: GENRANK_API_DOMAIN,
  apiPaths: GENRANK_API_PATHS,
  revalidateSeconds: REVALIDATE_SECONDS,
  siteUrl: GENRANK_ATTRIBUTION.siteUrl,
} as const;
