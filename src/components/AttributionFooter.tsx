import {
  GENRANK_ATTRIBUTION,
  createFooterAttributionSlot,
  resolveSafeSourceQuestionUrl,
} from "@/lib/attribution";

interface AttributionFooterProps {
  weekStart?: string;
  sourceQuestionUrl?: string | null;
}

/**
 * 모든 화면 하단 고정 출처 바 (Controls vs Content 분리 · 반투명 블러 머티리얼)
 * - 검증된 외부 GenRank 상세 질문 URL이 있을 때만 '원본 질문 보기' 외부 링크를 노출한다.
 * - 상세 경로가 비어 있거나 만료/임시 경로이면 404 링크 대신 측정 주와 '출처 GenRank.com' 안전 폴백을 표시한다.
 */
export function AttributionFooter({
  weekStart = GENRANK_ATTRIBUTION.baselineWeekStart,
  sourceQuestionUrl,
}: AttributionFooterProps) {
  const slot = createFooterAttributionSlot(weekStart);
  const verifiedQuestionUrl = resolveSafeSourceQuestionUrl(sourceQuestionUrl);

  return (
    <footer className="footer-attribution" aria-label="데이터 출처 및 측정 기준">
      <div className="footer-attribution-inner">
        <span className="num-tabular">{slot.measuredWeekLabel}</span>
        {verifiedQuestionUrl ? (
          <>
            <span aria-hidden="true">{GENRANK_ATTRIBUTION.separator}</span>
            <a href={verifiedQuestionUrl} target="_blank" rel="noopener noreferrer">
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
