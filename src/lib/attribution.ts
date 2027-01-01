/**
 * 공통 출처 표기, GenRank.com 세부 링크 및 404 방어 유틸리티
 *
 * 기준 문서: docs/spec-one-artifact.md (2차본 기획서 8절 표기 규칙)
 * - 모든 수치/통계 옆에 측정 주와 검증된 GenRank 세부 링크(질문·카테고리·브랜드·한국어 인덱스)를 표기한다.
 * - 외부 상세 경로가 비어 있거나 상대 경로·만료·시드 임시 경로·404 응답 대상이면
 *   404 링크 노출을 차단하고 유효한 GenRank 허브 페이지 또는 측정 주·출처 안전 폴백으로 전환한다.
 * - 모든 화면 하단 고정 슬롯에 "출처 GenRank.com"을 표기한다.
 */

export const GENRANK_ATTRIBUTION = {
  /** 화면 하단 고정 표기 문구 */
  footerLabel: "출처 GenRank.com",
  /** 브랜드명 */
  siteName: "GenRank.com",
  /** 공식 사이트 URL */
  siteUrl: "https://www.genrank.com",
  /** 한국어 인덱스 URL */
  koreanIndexUrl: "https://www.genrank.com/ko-kr",
  /** 카테고리별 AI 순위 허브 URL */
  categoriesUrl: "https://www.genrank.com/categories",
  /** 측정 주 접두어 */
  weekPrefix: "측정 주",
  /** 하단 표기 구분자 */
  separator: " · ",
  /** 원문 링크 기본 라벨 */
  sourceLinkLabel: "원본 질문 보기",
  /** 원문 상세 경로 미확정/만료 시 안전한 대체 안내 문구 */
  sourceFallbackNote: "상세 질문 경로 404 방지 폴백 적용 · GenRank.com 기준 데이터",
  /** 주간 스냅샷 갱신 일정 안내 */
  refreshScheduleLabel: "매주 월요일 스냅샷 갱신 (일요일 무료 한도 보호)",
  /** 기획서 기준 초기 측정 시작 주 (2026-12-20, 일요일 기준 주 시작일) */
  baselineWeekStart: "2026-12-20",
} as const;

export const GENRANK_DETAIL_HUB_URLS = {
  home: GENRANK_ATTRIBUTION.siteUrl,
  koreanIndex: GENRANK_ATTRIBUTION.koreanIndexUrl,
  categories: GENRANK_ATTRIBUTION.categoriesUrl,
  categoryDetail: (slug: string) =>
    `https://www.genrank.com/ko-kr/c/${encodeURIComponent(slug.trim())}`,
  brandDetail: (slug: string) =>
    `https://www.genrank.com/b/${encodeURIComponent(slug.trim())}`,
} as const;

const ALLOWED_GENRANK_HOSTS = new Set(["www.genrank.com", "genrank.com"]);

const INVALID_OR_EXPIRED_PATH_PATTERNS: RegExp[] = [
  /^\/questions\/korea-museum-recommendation\/?$/i,
  /(?:^|\/)(?:placeholder|example|dummy|sample|todo|undefined|null|404|not-found)(?:\/|$)/i,
];

export type GenRankReferenceLinkKind = "question" | "category" | "brand" | "index";

export interface GenRankReferenceLink {
  kind: GenRankReferenceLinkKind;
  label: string;
  url: string;
  verified: boolean;
}

export interface MetricAttribution {
  /** 측정 주 시작일 (YYYY-MM-DD) */
  measuredWeek: string;
  /** 화면 표시용 측정 주 텍스트 (예: "측정 주 2026-12-20") */
  measuredWeekLabel: string;
  /** 검증된 외부 원본 질문 상세 URL (유효하지 않으면 null -> 안전 폴백 표시) */
  sourceQuestionUrl: string | null;
  /** 검증된 외부 원본 질문 링크 보유 여부 */
  hasVerifiedSourceUrl: boolean;
  /** 링크 접근성/표시 라벨 */
  sourceLinkLabel: string;
  /** 원본 질문 링크 부재/만료 시 대체 안내 문구 */
  sourceFallbackNote: string;
  /** 스냅샷 갱신 일정 안내 */
  refreshScheduleLabel: string;
  /** 404 검증을 통과한 GenRank.com 세부 출처 링크 목록 (질문/카테고리/브랜드/한국어 인덱스) */
  referenceLinks: GenRankReferenceLink[];
}

export interface FooterAttributionSlot {
  /** 측정 주 시작일 (YYYY-MM-DD) */
  measuredWeek: string;
  /** 측정 주 라벨 (예: "측정 주 2026-12-20") */
  measuredWeekLabel: string;
  /** 고정 출처 문구 ("출처 GenRank.com") */
  creditLabel: typeof GENRANK_ATTRIBUTION.footerLabel;
  /** 공식 출처 URL */
  creditUrl: typeof GENRANK_ATTRIBUTION.siteUrl;
  /** 카테고리 허브 세부 링크 */
  categoriesUrl: typeof GENRANK_ATTRIBUTION.categoriesUrl;
  /** 한국어 인덱스 세부 링크 */
  koreanIndexUrl: typeof GENRANK_ATTRIBUTION.koreanIndexUrl;
  /** 단일 줄 결합 텍스트 (예: "측정 주 2026-12-20 · 출처 GenRank.com") */
  combinedText: string;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/**
 * GenRank.com 외부 URL 공통 검증 헬퍼
 * - 허용 호스트(www.genrank.com / genrank.com), http(s) 스킴, 임시/만료/404 패턴,
 *   서버 404 검증 캐시(invalidUrls)를 일괄 검사한다.
 */
export function resolveSafeGenRankUrl(
  rawUrl: string | null | undefined,
  options?: {
    allowRootPath?: boolean;
    isLiveVerified?: boolean;
    invalidUrls?: ReadonlySet<string>;
  }
): string | null {
  if (options?.isLiveVerified === false) {
    return null;
  }
  if (!rawUrl || typeof rawUrl !== "string") {
    return null;
  }

  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith("/") || trimmed.startsWith(".")) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }

  if (!ALLOWED_GENRANK_HOSTS.has(parsed.hostname.toLowerCase())) {
    return null;
  }

  const pathname = parsed.pathname.trim();
  if (!options?.allowRootPath && /^\/?$/.test(pathname)) {
    return null;
  }

  if (INVALID_OR_EXPIRED_PATH_PATTERNS.some((pattern) => pattern.test(pathname))) {
    return null;
  }

  const normalized = parsed.toString();
  if (options?.invalidUrls?.has(normalized)) {
    return null;
  }

  return normalized;
}

/**
 * 외부 GenRank 원본 질문 상세 URL을 검증한다.
 * - 루트 경로(/), 임시·만료 패턴, 404 확인 URL을 차단한다.
 */
export function resolveSafeSourceQuestionUrl(
  rawUrl: string | null | undefined,
  options?: { isLiveVerified?: boolean; invalidUrls?: ReadonlySet<string> }
): string | null {
  return resolveSafeGenRankUrl(rawUrl, {
    allowRootPath: false,
    isLiveVerified: options?.isLiveVerified,
    invalidUrls: options?.invalidUrls,
  });
}

/**
 * 리포트·유물 화면에서 홈 링크에만 머무르지 않도록 유효한 GenRank.com 세부 링크 묶음을 조립한다.
 * - 404로 확인된 외부 URL(invalidUrls)은 자동 제외하고 유효 허브 페이지로 안전 폴백한다.
 */
export function buildGenRankReferenceLinks(params: {
  sourceQuestionUrl?: string | null;
  categoryUrl?: string | null;
  brandUrl?: string | null;
  brandLabel?: string | null;
  isLiveVerified?: boolean;
  invalidUrls?: ReadonlySet<string>;
}): GenRankReferenceLink[] {
  const links: GenRankReferenceLink[] = [];
  const seenUrls = new Set<string>();

  const pushUnique = (item: GenRankReferenceLink) => {
    if (seenUrls.has(item.url)) return;
    seenUrls.add(item.url);
    links.push(item);
  };

  const verifiedQuestion = resolveSafeSourceQuestionUrl(params.sourceQuestionUrl, {
    isLiveVerified: params.isLiveVerified,
    invalidUrls: params.invalidUrls,
  });
  if (verifiedQuestion) {
    pushUnique({
      kind: "question",
      label: GENRANK_ATTRIBUTION.sourceLinkLabel,
      url: verifiedQuestion,
      verified: true,
    });
  }

  const verifiedCategory = resolveSafeGenRankUrl(params.categoryUrl, {
    allowRootPath: false,
    isLiveVerified: params.isLiveVerified,
    invalidUrls: params.invalidUrls,
  });
  if (verifiedCategory) {
    pushUnique({
      kind: "category",
      label: "박물관·문화 카테고리 순위",
      url: verifiedCategory,
      verified: true,
    });
  } else {
    const safeCategoriesHub = resolveSafeGenRankUrl(GENRANK_DETAIL_HUB_URLS.categories, {
      allowRootPath: false,
      invalidUrls: params.invalidUrls,
    });
    if (safeCategoriesHub) {
      pushUnique({
        kind: "category",
        label: "GenRank 카테고리 순위",
        url: safeCategoriesHub,
        verified: false,
      });
    }
  }

  const verifiedBrand = resolveSafeGenRankUrl(params.brandUrl, {
    allowRootPath: false,
    isLiveVerified: params.isLiveVerified,
    invalidUrls: params.invalidUrls,
  });
  if (verifiedBrand) {
    pushUnique({
      kind: "brand",
      label: params.brandLabel ? `${params.brandLabel} 브랜드 가시성` : "기관 브랜드 가시성",
      url: verifiedBrand,
      verified: true,
    });
  }

  const safeKoreanIndex = resolveSafeGenRankUrl(GENRANK_DETAIL_HUB_URLS.koreanIndex, {
    allowRootPath: false,
    invalidUrls: params.invalidUrls,
  });
  if (safeKoreanIndex) {
    pushUnique({
      kind: "index",
      label: "GenRank 한국어 인덱스",
      url: safeKoreanIndex,
      verified: false,
    });
  }

  return links;
}

/**
 * YYYY-MM-DD 문자열을 UTC 자정 기준 타임스탬프로 파싱한다.
 */
function parseIsoDateUtc(dateStr: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) {
    throw new Error(`Invalid YYYY-MM-DD date format: ${dateStr}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  return Date.UTC(year, month, day);
}

/**
 * 주어진 시각(KST 기준)이 속한 측정 주 시작일(일요일, YYYY-MM-DD)을 반환한다.
 */
export function getMeasurementWeekStart(input: Date | string = new Date()): string {
  const dateObj = typeof input === "string" ? new Date(input) : input;
  const kstDate = new Date(dateObj.getTime() + KST_OFFSET_MS);
  const kstYear = kstDate.getUTCFullYear();
  const kstMonth = kstDate.getUTCMonth();
  const kstDay = kstDate.getUTCDate();
  const dayOfWeek = kstDate.getUTCDay(); // 0 = Sunday

  const sundayUtc = new Date(Date.UTC(kstYear, kstMonth, kstDay - dayOfWeek));
  return `${sundayUtc.getUTCFullYear()}-${pad2(sundayUtc.getUTCMonth() + 1)}-${pad2(sundayUtc.getUTCDate())}`;
}

/**
 * 기준 시작 주부터 대상 측정 주까지의 누적 주 수를 자동 계산한다(최소 1주).
 */
export function calculateMeasuredWeekCount(
  firstWeekStart: string,
  latestWeekStart: string = getMeasurementWeekStart()
): number {
  const startMs = parseIsoDateUtc(firstWeekStart);
  const endMs = parseIsoDateUtc(latestWeekStart);
  if (endMs < startMs) {
    return 1;
  }
  return Math.floor((endMs - startMs) / (7 * MS_PER_DAY)) + 1;
}

/**
 * "측정 주 YYYY-MM-DD" 형식으로 변환한다.
 */
export function formatMeasurementWeekLabel(measuredWeek: string): string {
  return `${GENRANK_ATTRIBUTION.weekPrefix} ${measuredWeek}`;
}

/**
 * 화면 하단 고정 출처 슬롯 데이터를 생성한다.
 */
export function createFooterAttributionSlot(
  measuredWeek: string = GENRANK_ATTRIBUTION.baselineWeekStart
): FooterAttributionSlot {
  const measuredWeekLabel = formatMeasurementWeekLabel(measuredWeek);
  return {
    measuredWeek,
    measuredWeekLabel,
    creditLabel: GENRANK_ATTRIBUTION.footerLabel,
    creditUrl: GENRANK_ATTRIBUTION.siteUrl,
    categoriesUrl: GENRANK_ATTRIBUTION.categoriesUrl,
    koreanIndexUrl: GENRANK_ATTRIBUTION.koreanIndexUrl,
    combinedText: `${measuredWeekLabel}${GENRANK_ATTRIBUTION.separator}${GENRANK_ATTRIBUTION.footerLabel}`,
  };
}

/**
 * 숫자/통계 옆에 부착하는 측정 주 및 GenRank 세부 링크 메타데이터를 생성한다.
 */
export function createMetricAttribution(params: {
  measuredWeek: string;
  sourceQuestionUrl?: string | null;
  categoryUrl?: string | null;
  brandUrl?: string | null;
  brandLabel?: string | null;
  sourceLinkLabel?: string;
  isLiveVerified?: boolean;
  invalidUrls?: ReadonlySet<string>;
}): MetricAttribution {
  const verifiedUrl = resolveSafeSourceQuestionUrl(params.sourceQuestionUrl, {
    isLiveVerified: params.isLiveVerified,
    invalidUrls: params.invalidUrls,
  });

  const referenceLinks = buildGenRankReferenceLinks({
    sourceQuestionUrl: verifiedUrl,
    categoryUrl: params.categoryUrl,
    brandUrl: params.brandUrl,
    brandLabel: params.brandLabel,
    isLiveVerified: params.isLiveVerified,
    invalidUrls: params.invalidUrls,
  });

  return {
    measuredWeek: params.measuredWeek,
    measuredWeekLabel: formatMeasurementWeekLabel(params.measuredWeek),
    sourceQuestionUrl: verifiedUrl,
    hasVerifiedSourceUrl: verifiedUrl !== null,
    sourceLinkLabel: params.sourceLinkLabel ?? GENRANK_ATTRIBUTION.sourceLinkLabel,
    sourceFallbackNote: GENRANK_ATTRIBUTION.sourceFallbackNote,
    refreshScheduleLabel: GENRANK_ATTRIBUTION.refreshScheduleLabel,
    referenceLinks,
  };
}
