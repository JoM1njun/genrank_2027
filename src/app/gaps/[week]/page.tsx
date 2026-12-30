import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AttributionFooter } from "@/components/AttributionFooter";
import { DataEvidenceBadge } from "@/components/DataEvidenceBadge";
import { ThemeToggle } from "@/components/ThemeToggle";
import { GENRANK_ATTRIBUTION } from "@/lib/attribution";
import { getWeeklyGapReportHybrid } from "@/lib/server/snapshot-store";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ week: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { week } = await params;
  const report = await getWeeklyGapReportHybrid(decodeURIComponent(week));
  if (report.status !== "ok") {
    return {
      title: "이번 주 빈틈 — 하나만 보고 나오기",
      description: "주별 AI 박물관 답변의 빈틈과 닫힌 전시실 안내 여부를 확인합니다.",
    };
  }
  const title = `${report.data.week_start} 이번 주 빈틈 — 하나만 보고 나오기`;
  const description = `측정 주 ${report.data.week_start}(누적 ${report.data.measured_week_count}주) 기준 AI가 부른 유물과 닫힌 전시실 안내 여부를 비교합니다.`;
  return {
    title,
    description,
    alternates: {
      canonical: `/gaps/${encodeURIComponent(report.data.week_start)}`,
    },
    openGraph: {
      title,
      description,
      type: "article",
      locale: "ko_KR",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

/**
 * 주별 빈틈 통합 SSR 페이지 (/gaps/[week])
 * - Compact(<640px) 단일 컬럼 / Regular(>=640px) 2컬럼 적응형 레이아웃
 */
export default async function WeeklyGapsPage({ params }: PageProps) {
  const { week } = await params;
  const report = await getWeeklyGapReportHybrid(decodeURIComponent(week));

  if (report.status !== "ok") {
    notFound();
  }

  const { data } = report;

  return (
    <main className="shell shell-wide">
      <header className="floating-header">
        <Link href="/" className="subtle-link">
          하나만 보고 나오기
        </Link>
        <ThemeToggle />
      </header>

      <div className="shell-body">
        <div className="gap-page">
          <section className="gap-header">
            <p className="step-label num-tabular">
              이번 주 빈틈 · 누적 {data.measured_week_count}주 측정
            </p>
            <h1 className="headline">
              AI가 부른 유물과
              <br />
              닫힌 전시실 안내 여부
            </h1>
          </section>

          {data.museums.map((museum) => (
            <article key={museum.museum_id} className="gap-museum-card">
              <div className="gap-summary-block">
                <div className="top-bar">
                  <h2 className="artifact-title">{museum.museum_name}</h2>
                  <Link
                    href={`/gap/${encodeURIComponent(museum.museum_id)}/${encodeURIComponent(data.week_start)}`}
                    className="subtle-link"
                  >
                    기관 상세 주소
                  </Link>
                </div>
                <DataEvidenceBadge meta={museum.genrank_meta} />
                <p className="gap-stat-main">
                  AI 언급 유물{" "}
                  <strong className="num-tabular">{museum.cross_analysis.ai_mentioned_total}종</strong>{" "}
                  중 열린 전시실 비율{" "}
                  <strong className="num-tabular">
                    {museum.cross_analysis.ai_mentioned_in_open_rate_percent}%
                  </strong>
                  {" · "}AI 미언급 열린 후보{" "}
                  <strong className="num-tabular">
                    {museum.cross_analysis.unmentioned_open_verified_count}점
                  </strong>
                  {" · "}닫힌 전시실 안내 누락률{" "}
                  <strong className="num-tabular">
                    {museum.cross_analysis.closed_gallery_omission_rate_percent}%
                  </strong>
                </p>
                <p className="gap-metric-credit">
                  <span className="num-tabular">{museum.metric_attribution.measuredWeekLabel}</span>
                  <span aria-hidden="true">{GENRANK_ATTRIBUTION.separator}</span>
                  <span>{museum.metric_attribution.refreshScheduleLabel}</span>
                  <span aria-hidden="true">{GENRANK_ATTRIBUTION.separator}</span>
                  {museum.metric_attribution.hasVerifiedSourceUrl &&
                  museum.metric_attribution.sourceQuestionUrl ? (
                    <a
                      href={museum.metric_attribution.sourceQuestionUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="gap-inline-link"
                    >
                      {museum.metric_attribution.sourceLinkLabel}
                    </a>
                  ) : (
                    <span>{museum.metric_attribution.sourceFallbackNote}</span>
                  )}
                </p>
              </div>

              <div className="gap-columns">
                <section className="gap-section">
                  <h3 className="gap-section-title">AI 답변에 나온 유물 (후보에서 제외)</h3>
                  <ul className="gap-list">
                    {museum.ai_mentioned_artifacts.map((artifact) => (
                      <li key={artifact.name} className="gap-list-item">
                        <div className="gap-list-row">
                          <span className="gap-item-name">{artifact.name}</span>
                          <span className="gap-item-meta num-tabular">
                            {artifact.mention_count}회 · {museum.metric_attribution.measuredWeekLabel}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>

                <section className="gap-section">
                  <h3 className="gap-section-title">현재 닫힌 전시실 (자동 제외 대상)</h3>
                  <ul className="gap-list">
                    {museum.closed_galleries.map((gallery) => (
                      <li key={gallery.gallery_name} className="gap-list-item">
                        <div className="gap-list-row">
                          <span className="gap-item-name">{gallery.gallery_name}</span>
                          <span className="gap-item-meta num-tabular">
                            {gallery.closed_until}까지 · AI 안내{" "}
                            {gallery.mentioned_in_ai_answers ? "있음" : "없음"}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>

              <section className="gap-section">
                <h3 className="gap-section-title">지금 열려 있는 1차 대상 전시실</h3>
                <p className="gap-open-copy">
                  {museum.open_target_galleries.join(" · ")} — AI가 말하지 않은 현장 확인 후보{" "}
                  <strong className="num-tabular">{museum.eligible_unmentioned_count}점</strong>
                </p>
              </section>
            </article>
          ))}
        </div>
      </div>

      <AttributionFooter
        weekStart={data.week_start}
        sourceQuestionUrl={data.museums[0]?.metric_attribution.sourceQuestionUrl}
      />
    </main>
  );
}
