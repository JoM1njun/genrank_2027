import { GENRANK_ATTRIBUTION } from "@/lib/attribution";
import type { ComparativeInsightsSummary } from "@/lib/server/comparative-insights";

interface ComparativeInsightListProps {
  insights: ComparativeInsightsSummary;
  heading?: string;
}

/**
 * /artifact/[id] 및 주간 빈틈 리포트(/gap/[museum]/[week], /gaps/[week]) 전용
 * 교차 비교 인사이트 블록 (홈 본문 비노출 원칙 준수)
 * - 카드 중첩 없이 1px 헤어라인 구분선(--border-hairline)과 타이포그래피 위계로만 구성한다.
 */
export function ComparativeInsightList({
  insights,
  heading = "교차 비교로 확인한 사실",
}: ComparativeInsightListProps) {
  if (!insights.items || insights.items.length === 0) {
    return null;
  }

  return (
    <div className="comparative-insight-block" aria-label={heading}>
      <div className="comparative-insight-header">
        <h3 className="gap-section-title">{heading}</h3>
        <span className="gap-block-caption num-tabular">
          측정 주 {insights.measured_week} · {GENRANK_ATTRIBUTION.footerLabel}
        </span>
      </div>

      <ul className="comparative-insight-list">
        {insights.items.map((item) => (
          <li key={item.id} className="comparative-insight-item">
            <div className="comparative-insight-top">
              <span className="comparative-insight-label">{item.label}</span>
              <span
                className={
                  item.tone === "primary"
                    ? "comparative-insight-metric metric-primary-text num-tabular"
                    : item.tone === "status"
                      ? "comparative-insight-metric metric-status-text num-tabular"
                      : "comparative-insight-metric metric-muted-text num-tabular"
                }
              >
                {item.headline_metric}
              </span>
            </div>
            <p className="comparative-insight-sentence">{item.comparison_sentence}</p>
            <p className="comparative-insight-basis num-tabular">{item.basis_metrics}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
