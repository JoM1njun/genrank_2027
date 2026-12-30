import {
  GENRANK_ATTRIBUTION,
  createFooterAttributionSlot,
} from "@/lib/attribution";

interface AttributionFooterProps {
  weekStart?: string;
  sourceQuestionUrl?: string;
}

/**
 * 모든 화면 하단 고정 출처 바 (Controls vs Content 분리 · 반투명 블러 머티리얼)
 * - 측정 주 + 원본 질문 링크 + "출처 GenRank.com"
 */
export function AttributionFooter({
  weekStart = GENRANK_ATTRIBUTION.baselineWeekStart,
  sourceQuestionUrl,
}: AttributionFooterProps) {
  const slot = createFooterAttributionSlot(weekStart);
  const safeQuestionUrl =
    sourceQuestionUrl &&
    (sourceQuestionUrl.startsWith("https://www.genrank.com") ||
      sourceQuestionUrl.startsWith("https://genrank.com"))
      ? sourceQuestionUrl
      : null;

  return (
    <footer className="footer-attribution" aria-label="데이터 출처 및 측정 기준">
      <div className="footer-attribution-inner">
        <span className="num-tabular">{slot.measuredWeekLabel}</span>
        {safeQuestionUrl ? (
          <>
            <span aria-hidden="true">{GENRANK_ATTRIBUTION.separator}</span>
            <a href={safeQuestionUrl} target="_blank" rel="noopener noreferrer">
              {GENRANK_ATTRIBUTION.sourceLinkLabel}
            </a>
          </>
        ) : null}
        <span aria-hidden="true">{GENRANK_ATTRIBUTION.separator}</span>
        <a href={slot.creditUrl} target="_blank" rel="noopener noreferrer">
          {slot.creditLabel}
        </a>
      </div>
    </footer>
  );
}
