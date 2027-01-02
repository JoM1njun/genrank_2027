import {
  GENRANK_ATTRIBUTION,
  createFooterAttributionSlot,
} from "@/lib/attribution";
import { resolveFooterCategoryLink } from "@/lib/genrankLinks";

interface AttributionFooterProps {
  weekStart?: string;
  /** 첫 화면 하단 푸터에서만 카테고리 순위 링크를 노출한다 */
  showCategoryLink?: boolean;
}

/**
 * 모든 화면 하단 고정 출처 바 (Controls vs Content 분리 · 반투명 블러 머티리얼)
 * - 모든 화면에 "측정 주 YYYY-MM-DD · 출처 GenRank.com"을 고정 표기한다.
 * - 첫 화면(showCategoryLink=true) 하단 푸터에만 중앙 검증 헬퍼로 해석한
 *   안전한 카테고리 순위 링크(/categories -> 지수/뉴스룸 폴백)를 함께 배치한다.
 */
export function AttributionFooter({
  weekStart = GENRANK_ATTRIBUTION.baselineWeekStart,
  showCategoryLink = false,
}: AttributionFooterProps) {
  const slot = createFooterAttributionSlot(weekStart);
  const categoryLink = showCategoryLink ? resolveFooterCategoryLink() : null;

  return (
    <footer className="footer-attribution" aria-label="데이터 출처 및 측정 기준">
      <div className="footer-attribution-inner">
        <span className="num-tabular">{slot.measuredWeekLabel}</span>
        {categoryLink ? (
          <>
            <span aria-hidden="true">{GENRANK_ATTRIBUTION.separator}</span>
            <a href={categoryLink.url} target="_blank" rel="noopener noreferrer">
              {categoryLink.label}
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
