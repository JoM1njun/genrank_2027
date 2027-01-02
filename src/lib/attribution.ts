/**
 * 공통 출처 표기 및 측정 주 계산 유틸리티
 *
 * 기준 문서: agent.md 5절 · DESIGN.md 1.1절 · docs/spec-one-artifact.md
 * - GenRank.com URL 검증·404 방어·폴백 규칙은 src/lib/genrankLinks.ts로 중앙화한다.
 * - 모든 화면 하단 고정 슬롯에 "측정 주 YYYY-MM-DD · 출처 GenRank.com"을 표기한다.
 * - 데이터 검증·상세 영역(/artifact/[id], /gap/[museum]/[week], /gaps/[week])에
 *   측정 주와 카테고리·질문·브랜드/지수·뉴스룸 상세 링크를 안전하게 묶어 배치한다.
 */

import {
  GENRANK_DETAIL_URL_BUILDERS,
  GENRANK_HUB_URLS,
  resolveFooterCategoryLink,
  resolveGenRankDetailLinks,
  resolveSafeGenRankUrl,
  resolveSafeSourceQuestionUrl,
  type GenRankLinkKind,
  type GenRankResolvedLink,
} from "./genrankLinks.ts";

export {
  GENRANK_DETAIL_URL_BUILDERS,
  GENRANK_HUB_URLS,
  resolveFooterCategoryLink,
  resolveGenRankDetailLinks,
  resolveSafeGenRankUrl,
  resolveSafeSourceQuestionUrl,
};

export const GENRANK_ATTRIBUTION = {
  /** 화면 하단 고정 표기 문구 */
  footerLabel: "출처 GenRank.com",
  /** 브랜드명 */
  siteName: "GenRank.com",
  /** 공식 사이트 URL */
  siteUrl: GENRANK_HUB_URLS.home,
  /** 한국어 지수 URL */
  koreanIndexUrl: GENRANK_HUB_URLS.koreanIndex,
  /** AI 가시성 지수 URL */
  indexUrl: GENRANK_HUB_URLS.index,
  /** 뉴스룸 URL */
  newsroomUrl: GENRANK_HUB_URLS.newsroom,
  /** 카테고리별 AI 순위 허브 URL */
  categoriesUrl: GENRANK_HUB_URLS.categories,
  /** 측정 주 접두어 */
  weekPrefix: "측정 주",
  /** 하단 표기 구분자 */
  separator: " · ",
  /** 원문 링크 기본 라벨 */
  sourceLinkLabel: "원본 질문 보기",
  /** 원문 상세 경로 미확정/만료 시 안전한 대체 안내 문구 */
  sourceFallbackNote: "상위 카테고리·지수/뉴스룸 링크로 안전 연결 · GenRank.com 기준 데이터",
  /** 주간 스냅샷 갱신 일정 안내 */
  refreshScheduleLabel: "매주 월요일 스냅샷 갱신 (일요일 무료 한도 보호)",
  /** 기획서 기준 초기 측정 시작 주 (2026-12-20, 일요일 기준 주 시작일) */
  baselineWeekStart: "2026-12-20",
} as const;

export const GENRANK_DETAIL_HUB_URLS = {
  home: GENRANK_HUB_URLS.home,
  koreanIndex: GENRANK_HUB_URLS.koreanIndex,
  index: GENRANK_HUB_URLS.index,
  newsroom: GENRANK_HUB_URLS.newsroom,
  categories: GENRANK_HUB_URLS.categories,
  categoryDetail: GENRANK_DETAIL_URL_BUILDERS.categoryDetail,
  brandDetail: GENRANK_DETAIL_URL_BUILDERS.brandDetail,
} as const;

export type GenRankReferenceLinkKind = GenRankLinkKind;

export type GenRankReferenceLink = GenRankResolvedLink;

export interface MetricAttribution {
  /** 측정 주 시작일 (YYYY-MM-DD) */
  measuredWeek: string;
  /** 화면 표시용 측정 주 텍스트 (예: "측정 주 2026-12-20") */
  measuredWeekLabel: string;
  /** 고정 출처 문구 ("출처 GenRank.com") */
  creditLabel: typeof GENRANK_ATTRIBUTION.footerLabel;
  /** 공식 출처 URL */
  creditUrl: typeof GENRANK_ATTRIBUTION.siteUrl;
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
  /** 404 검증 및 안전 폴백을 통과한 GenRank.com 세부 출처 링크 목록 */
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
  /** 한국어 지수 세부 링크 */
  koreanIndexUrl: typeof GENRANK_ATTRIBUTION.koreanIndexUrl;
  /** 뉴스룸 세부 링크 */
  newsroomUrl: typeof GENRANK_ATTRIBUTION.newsroomUrl;
  /** 단일 줄 결합 텍스트 (예: "측정 주 2026-12-20 · 출처 GenRank.com") */
  combinedText: string;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/**
 * 리포트·유물 상세 영역에서 사용할 GenRank.com 세부 링크 묶음을 조립한다.
 * (검증·404 방어·상위 카테고리/지수/뉴스룸 폴백은 src/lib/genrankLinks.ts에 위임)
 */
export function buildGenRankReferenceLinks(params: {
  sourceQuestionUrl?: string | null;
  categoryUrl?: string | null;
  brandUrl?: string | null;
  brandLabel?: string | null;
  isLiveVerified?: boolean;
  invalidUrls?: ReadonlySet<string>;
}): GenRankReferenceLink[] {
  return resolveGenRankDetailLinks(params).links;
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
    newsroomUrl: GENRANK_ATTRIBUTION.newsroomUrl,
    combinedText: `${measuredWeekLabel}${GENRANK_ATTRIBUTION.separator}${GENRANK_ATTRIBUTION.footerLabel}`,
  };
}

/**
 * 데이터 검증·상세 영역에 부착하는 측정 주, 출처 및 GenRank 세부 링크 메타데이터를 생성한다.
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
  const resolved = resolveGenRankDetailLinks({
    sourceQuestionUrl: params.sourceQuestionUrl,
    categoryUrl: params.categoryUrl,
    brandUrl: params.brandUrl,
    brandLabel: params.brandLabel,
    isLiveVerified: params.isLiveVerified,
    invalidUrls: params.invalidUrls,
  });

  return {
    measuredWeek: params.measuredWeek,
    measuredWeekLabel: formatMeasurementWeekLabel(params.measuredWeek),
    creditLabel: GENRANK_ATTRIBUTION.footerLabel,
    creditUrl: GENRANK_ATTRIBUTION.siteUrl,
    sourceQuestionUrl: resolved.verifiedQuestionUrl,
    hasVerifiedSourceUrl: resolved.verifiedQuestionUrl !== null,
    sourceLinkLabel: params.sourceLinkLabel ?? GENRANK_ATTRIBUTION.sourceLinkLabel,
    sourceFallbackNote: GENRANK_ATTRIBUTION.sourceFallbackNote,
    refreshScheduleLabel: GENRANK_ATTRIBUTION.refreshScheduleLabel,
    referenceLinks: resolved.links,
  };
}
