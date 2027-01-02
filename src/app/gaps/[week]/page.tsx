import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AnalysisSamplePreview } from "@/components/AnalysisSamplePreview";
import { AttributionFooter } from "@/components/AttributionFooter";
import { ComparativeInsightList } from "@/components/ComparativeInsightList";
import { DataEvidenceBadge } from "@/components/DataEvidenceBadge";
import { DataStateNotice } from "@/components/DataStateNotice";
import { GapDetailTabs } from "@/components/GapDetailTabs";
import { GenRankSourceLinks } from "@/components/GenRankSourceLinks";
import { IconArrowRight } from "@/components/MuseumIcons";
import { ThemeToggle } from "@/components/ThemeToggle";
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
 * - 박물관별 컴팩트 KPI 스트립 + Segmented Control 상세 탭
 */
export default async function WeeklyGapsPage({ params }: PageProps) {
  const { week } = await params;
  const report = await getWeeklyGapReportHybrid(decodeURIComponent(week));

  if (report.status !== "ok") {
    notFound();
  }

  const { data } = report;
  const isLiveApiDegraded =
    data.data_meta.fallback_reason === "network_or_timeout" ||
    data.data_meta.fallback_reason === "http_4xx" ||
    data.data_meta.fallback_reason === "http_5xx";

  return (
    <main className="shell shell-wide">
      <header className="floating-header">
        <Link href="/" className="subtle-link subtle-link-accent">
          하나만 보고 나오기
        </Link>
        <ThemeToggle />
      </header>

      <div className="shell-body">
        <div className="gap-page">
          {isLiveApiDegraded ? (
            <DataStateNotice
              state={
                data.data_meta.fallback_reason === "network_or_timeout"
                  ? "slow"
                  : "error"
              }
              layout="banner"
              message={
                data.data_meta.fallback_reason === "network_or_timeout"
                  ? "실시간 응답 지연으로 최근 정상 스냅샷을 표시 중입니다."
                  : "요청 오류로 최근 정상 스냅샷을 표시 중입니다."
              }
              lastSyncedAt={data.data_meta.last_synced_at}
              measuredWeek={data.week_start}
              cacheSourceLabel={data.data_meta.cache_source_label}
              retryLabel="다시 불러오기"
              switchRoomHref="/"
              switchRoomLabel="다른 전시실 보기"
            />
          ) : null}

          <section className="gap-header">
            <p className="step-label num-tabular">
              이번 주 빈틈 · 누적 {data.measured_week_count}주
            </p>
            <h1 className="headline">
              AI가 부른 유물과
              <br />
              닫힌 전시실 안내 여부
            </h1>
          </section>

          {data.museums.length === 0 ? (
            <DataStateNotice
              state="empty"
              title="집계된 박물관 빈틈 데이터가 없습니다"
              message="선택하신 측정 주의 박물관 데이터가 아직 준비되지 않았습니다. 열린 전시실에서 오늘의 한 점을 먼저 만나보세요."
              lastSyncedAt={data.data_meta.last_synced_at}
              measuredWeek={data.week_start}
              switchRoomHref="/"
              switchRoomLabel="다른 전시실 보기"
              gapReportHref="/gap/nmk/latest"
              gapReportLabel="최신 이번 주 빈틈 리포트 보기"
            />
          ) : null}

          {data.museums.map((museum) => (
            <article key={museum.museum_id} className="gap-museum-card">
              <div className="gap-summary-block">
                <div className="top-bar">
                  <h2 className="artifact-title">{museum.museum_name}</h2>
                  <Link
                    href={`/gap/${encodeURIComponent(museum.museum_id)}/${encodeURIComponent(data.week_start)}`}
                    className="subtle-link subtle-link-accent"
                  >
                    기관 상세 리포트
                  </Link>
                </div>
                <DataEvidenceBadge meta={museum.genrank_meta} dataMeta={data.data_meta} />
                <dl className="kpi-strip" aria-label={`${museum.museum_name} 핵심 지표 3종`}>
                  <div className="kpi-cell">
                    <dt className="kpi-label">AI 언급·열림</dt>
                    <dd className="kpi-value kpi-value-primary num-tabular">
                      {museum.cross_analysis.ai_mentioned_in_open_rate_percent}%
                    </dd>
                    <dd className="kpi-sub num-tabular">
                      {museum.cross_analysis.ai_mentioned_in_open_galleries}/
                      {museum.cross_analysis.ai_mentioned_total}종 · 편중{" "}
                      {museum.cross_analysis.ai_mentioned_outside_target_rate_percent}%
                    </dd>
                  </div>

                  <div className="kpi-cell">
                    <dt className="kpi-label">미언급 열린 유물</dt>
                    <dd className="kpi-value kpi-value-primary num-tabular">
                      {museum.cross_analysis.unmentioned_open_verified_count}점
                    </dd>
                    <dd className="kpi-sub num-tabular">
                      전체 후보의 {museum.cross_analysis.unmentioned_share_percent}%
                    </dd>
                  </div>

                  <div className="kpi-cell">
                    <dt className="kpi-label">휴실 안내 누락률</dt>
                    <dd
                      className={
                        museum.cross_analysis.closed_gallery_omission_rate_percent > 0
                          ? "kpi-value kpi-value-status num-tabular"
                          : "kpi-value kpi-value-primary num-tabular"
                      }
                    >
                      {museum.cross_analysis.closed_gallery_omission_rate_percent}%
                    </dd>
                    <dd className="kpi-sub num-tabular">
                      휴실 {museum.cross_analysis.closed_galleries_active_count}곳 ·{" "}
                      {museum.cross_analysis.answers_mentioning_closed_count}/
                      {museum.cross_analysis.total_ai_answers_checked}편
                    </dd>
                  </div>
                </dl>
                <ComparativeInsightList insights={museum.comparative_insights} />
                <GenRankSourceLinks attribution={museum.metric_attribution} />
              </div>

              <GapDetailTabs
                measuredWeekLabel={museum.metric_attribution.measuredWeekLabel}
                lastSyncedAt={data.data_meta.last_synced_at}
                aiMentionedArtifacts={museum.ai_mentioned_artifacts}
                closedGalleries={museum.closed_galleries}
                openTargetGalleries={museum.open_target_galleries}
                eligibleUnmentionedCount={museum.eligible_unmentioned_count}
              />

              <AnalysisSamplePreview
                sample={museum.featured_analysis_sample}
                weekStart={data.week_start}
              />
            </article>
          ))}

          <div className="gap-cta-block">
            <Link href="/" className="btn-primary btn-link">
              <IconArrowRight size={17} />
              <span>오늘의 한 점 보러 가기</span>
            </Link>
          </div>
        </div>
      </div>

      <AttributionFooter weekStart={data.week_start} />
    </main>
  );
}
