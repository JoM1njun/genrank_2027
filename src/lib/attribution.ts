/**
 * 공통 출처 표기 및 측정 주 계산 상수/유틸리티
 *
 * 기준 문서: docs/spec-one-artifact.md (2차본 기획서 8절 표기 규칙)
 * - 모든 수치/통계 옆에 측정 주와 원본 GenRank 질문 페이지 링크를 표기한다.
 * - 모든 화면 하단 고정 슬롯에 "출처 GenRank.com"을 표기한다.
 * - 누적 측정 주 수는 최초 기준 주와 현재 측정 주를 바탕으로 자동 계산한다.
 */

export const GENRANK_ATTRIBUTION = {
  /** 화면 하단 고정 표기 문구 */
  footerLabel: "출처 GenRank.com",
  /** 브랜드명 */
  siteName: "GenRank.com",
  /** 공식 사이트 URL */
  siteUrl: "https://www.genrank.com",
  /** 측정 주 접두어 */
  weekPrefix: "측정 주",
  /** 하단 표기 구분자 */
  separator: " · ",
  /** 원문 링크 기본 라벨 */
  sourceLinkLabel: "원본 질문 보기",
  /** 기획서 기준 초기 측정 시작 주 (2026-12-20, 일요일 기준 주 시작일) */
  baselineWeekStart: "2026-12-20",
} as const;

export interface MetricAttribution {
  /** 측정 주 시작일 (YYYY-MM-DD) */
  measuredWeek: string;
  /** 화면 표시용 측정 주 텍스트 (예: "측정 주 2026-12-20") */
  measuredWeekLabel: string;
  /** 원본 GenRank 질문 페이지 URL */
  sourceQuestionUrl: string;
  /** 링크 접근성/표시 라벨 */
  sourceLinkLabel: string;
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
  /** 단일 줄 결합 텍스트 (예: "측정 주 2026-12-20 · 출처 GenRank.com") */
  combinedText: string;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

function pad2(value: number): string {
  return String(value).padStart(2, "0");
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
 * 기획서 2차본 기준(예: 2026-12-20)과 동일하게 일요일을 주 시작일로 계산한다.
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
 * 모든 화면 하단에 "측정 주 YYYY-MM-DD · 출처 GenRank.com" 형태로 일관되게 사용한다.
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
    combinedText: `${measuredWeekLabel}${GENRANK_ATTRIBUTION.separator}${GENRANK_ATTRIBUTION.footerLabel}`,
  };
}

/**
 * 숫자/통계 옆에 부착하는 측정 주 및 GenRank 원문 질문 링크 메타데이터를 생성한다.
 */
export function createMetricAttribution(params: {
  measuredWeek: string;
  sourceQuestionUrl: string;
  sourceLinkLabel?: string;
}): MetricAttribution {
  const url = params.sourceQuestionUrl.trim();
  const safeUrl =
    url.startsWith("https://www.genrank.com") || url.startsWith("https://genrank.com")
      ? url
      : GENRANK_ATTRIBUTION.siteUrl;

  return {
    measuredWeek: params.measuredWeek,
    measuredWeekLabel: formatMeasurementWeekLabel(params.measuredWeek),
    sourceQuestionUrl: safeUrl,
    sourceLinkLabel: params.sourceLinkLabel ?? GENRANK_ATTRIBUTION.sourceLinkLabel,
  };
}
