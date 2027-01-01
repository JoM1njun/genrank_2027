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
 * - 검증된 외부 GenRank 상세 질문 URL이 있으면 '원본 질문 보기'를 연결하고,
 *   없는 경우에도 홈 링크에만 머무르지 않도록 유효한 카테고리 순위(/categories) 및
 *   '출처 GenRank.com' 링크를 함께 제공한다(404 경로 자동 차단).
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
        <span aria-hidden="true">{GENRANK_ATTRIBUTION.separator}</span>
        {verifiedQuestionUrl ? (
          <a href={verifiedQuestionUrl} target="_blank" rel="noopener noreferrer">
            {GENRANK_ATTRIBUTION.sourceLinkLabel}
          </a>
        ) : (
          <a href={slot.categoriesUrl} target="_blank" rel="noopener noreferrer">
            카테고리 순위
          </a>
        )}
        <span aria-hidden="true">{GENRANK_ATTRIBUTION.separator}</span>
        <a href={slot.creditUrl} target="_blank" rel="noopener noreferrer">
          {slot.creditLabel}
        </a>
      </div>
    </footer>
  );
}
