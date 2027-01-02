import { GENRANK_ATTRIBUTION, type MetricAttribution } from "@/lib/attribution";

interface GenRankSourceLinksProps {
  attribution: MetricAttribution;
  refreshScheduleLabel?: string;
}

/**
 * 상세·검증 영역(/artifact/[id], /gap/[museum]/[week], /gaps/[week]) 전용
 * GenRank.com 출처 및 세부 링크 블록 (DESIGN.md 1.1절 준수)
 * - 1px 헤어라인(--border-hairline)으로 구분하고 보조 텍스트 톤(--ink-secondary/--ink-muted)으로 배치한다.
 * - 측정 주(YYYY-MM-DD)와 "출처 GenRank.com" 표기를 항상 유지한다.
 */
export function GenRankSourceLinks({
  attribution,
  refreshScheduleLabel,
}: GenRankSourceLinksProps) {
  const scheduleText = refreshScheduleLabel ?? attribution.refreshScheduleLabel;

  return (
    <div className="gap-metric-credit" aria-label="GenRank.com 데이터 출처 및 상세 링크">
      <span className="num-tabular">{attribution.measuredWeekLabel}</span>
      <span aria-hidden="true">{GENRANK_ATTRIBUTION.separator}</span>
      <span>{attribution.creditLabel}</span>
      <span aria-hidden="true">{GENRANK_ATTRIBUTION.separator}</span>
      <span>{scheduleText}</span>
      {attribution.referenceLinks.map((refLink) => (
        <span key={refLink.url} className="gap-credit-item">
          <span aria-hidden="true">{GENRANK_ATTRIBUTION.separator}</span>
          <a
            href={refLink.url}
            target="_blank"
            rel="noopener noreferrer"
            className="gap-inline-link"
          >
            {refLink.label}
          </a>
        </span>
      ))}
      {!attribution.hasVerifiedSourceUrl ? (
        <span className="gap-credit-item">
          <span aria-hidden="true">{GENRANK_ATTRIBUTION.separator}</span>
          <span>{attribution.sourceFallbackNote}</span>
        </span>
      ) : null}
    </div>
  );
}
