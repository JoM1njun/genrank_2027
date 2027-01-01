/**
 * 서버 전용 GenRank.com API v2 직접 호출 클라이언트
 *
 * 설계 원칙:
 * - 정적 분석 및 런타임 모두에서 GenRank.com API 도메인/엔드포인트 참조가 명확히 드러나도록
 *   공식 기본 엔드포인트(https://www.genrank.com/api/v2)를 명시한다.
 * - 인증 키(GENRANK_API_KEY)는 서버 환경변수에서만 읽으며, 어떤 반환값·메타데이터·로그에도
 *   평문 키나 Authorization 헤더를 포함하지 않는다.
 * - 캐시/스냅샷 폴백 오케스트레이션은 src/lib/server/genrank-live.ts로 분리한다.
 */

export const GENRANK_API_DOMAIN = "www.genrank.com" as const;
export const GENRANK_API_BASE_URL = "https://www.genrank.com/api/v2" as const;

export const GENRANK_API_PATHS = [
  "/api/v2/categories",
  "/api/v2/categories/{key}/questions",
  "/api/v2/questions/results",
] as const;

export interface GenRankEndpointSet {
  baseUrl: string;
  categories: string;
  categoryQuestions: (categoryKey: string) => string;
  questionResults: string;
}

export interface GenRankHttpResponse {
  ok: boolean;
  status: number;
  data: unknown;
  staleHeader: string | null;
  errorKind: "none" | "http_4xx" | "http_5xx" | "network_or_timeout";
}

export interface GenRankClientOptions {
  apiKey: string;
  baseUrl?: string;
  timeoutMs?: number;
  revalidateSeconds?: number;
}

const DEFAULT_TIMEOUT_MS = 2800;
const DEFAULT_REVALIDATE_SECONDS = 3600;

function assertServerOnly(): void {
  if (typeof window !== "undefined") {
    throw new Error("genrank-client can only run on the server.");
  }
}

/**
 * GenRank.com API v2 베이스 URL을 해석한다.
 * 환경변수 GENRANK_BASE_URL이 미설정이어도 공식 도메인(https://www.genrank.com/api/v2)을 기본값으로 사용한다.
 */
export function resolveGenRankBaseUrl(override?: string | null): string {
  assertServerOnly();
  const raw = (override ?? process.env.GENRANK_BASE_URL ?? GENRANK_API_BASE_URL)
    .trim()
    .replace(/\/+$/, "");
  return raw.length > 0 ? raw : GENRANK_API_BASE_URL;
}

export function buildGenRankEndpoints(baseUrlOverride?: string | null): GenRankEndpointSet {
  const baseUrl = resolveGenRankBaseUrl(baseUrlOverride);
  return {
    baseUrl,
    categories: `${baseUrl}/categories`,
    categoryQuestions: (categoryKey: string) =>
      `${baseUrl}/categories/${encodeURIComponent(categoryKey)}/questions`,
    questionResults: `${baseUrl}/questions/results`,
  };
}

/**
 * 서버 전용 GenRank API 키 존재 여부 및 값을 안전하게 조회한다(절대 외부 직렬화 금지).
 */
export function readGenRankServerCredentials(): {
  configured: boolean;
  baseUrl: string;
  apiKey: string | null;
} {
  assertServerOnly();
  const baseUrl = resolveGenRankBaseUrl();
  const apiKey = process.env.GENRANK_API_KEY?.trim() || null;
  return {
    configured: Boolean(apiKey),
    baseUrl,
    apiKey,
  };
}

async function requestGenRankJson(
  url: string,
  options: GenRankClientOptions & { method?: "GET" | "POST"; body?: unknown }
): Promise<GenRankHttpResponse> {
  assertServerOnly();
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const revalidateSeconds = options.revalidateSeconds ?? DEFAULT_REVALIDATE_SECONDS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const method = options.method ?? "GET";
    const headers: Record<string, string> = {
      Accept: "application/json",
      Authorization: `Bearer ${options.apiKey}`,
      "X-API-Key": options.apiKey,
    };
    let body: string | undefined;
    if (method === "POST" && options.body !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(options.body);
    }

    const res = await fetch(url, {
      method,
      headers,
      body,
      signal: controller.signal,
      next: { revalidate: revalidateSeconds },
    });

    const staleHeader = res.headers.get("x-genrank-stale");
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        data: null,
        staleHeader,
        errorKind: res.status >= 500 ? "http_5xx" : "http_4xx",
      };
    }

    const text = await res.text();
    const data = text.trim().length > 0 ? (JSON.parse(text) as unknown) : null;
    return {
      ok: true,
      status: res.status,
      data,
      staleHeader,
      errorKind: "none",
    };
  } catch {
    return {
      ok: false,
      status: 0,
      data: null,
      staleHeader: null,
      errorKind: "network_or_timeout",
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * GET https://www.genrank.com/api/v2/categories
 */
export async function fetchGenRankCategories(
  options: GenRankClientOptions
): Promise<GenRankHttpResponse> {
  const endpoints = buildGenRankEndpoints(options.baseUrl);
  return requestGenRankJson(endpoints.categories, { ...options, method: "GET" });
}

/**
 * GET https://www.genrank.com/api/v2/categories/{key}/questions
 */
export async function fetchGenRankCategoryQuestions(
  categoryKey: string,
  options: GenRankClientOptions
): Promise<GenRankHttpResponse> {
  const endpoints = buildGenRankEndpoints(options.baseUrl);
  return requestGenRankJson(endpoints.categoryQuestions(categoryKey), {
    ...options,
    method: "GET",
  });
}

/**
 * POST https://www.genrank.com/api/v2/questions/results
 */
export async function fetchGenRankQuestionResults(
  questionIds: string[],
  options: GenRankClientOptions
): Promise<GenRankHttpResponse> {
  const endpoints = buildGenRankEndpoints(options.baseUrl);
  return requestGenRankJson(endpoints.questionResults, {
    ...options,
    method: "POST",
    body: { question_ids: questionIds.slice(0, 20) },
  });
}
