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
import { GENRANK_ATTRIBUTION } from "@/lib/attribution";
import {
  getMuseumWeeklyGapReportHybrid,
  listSampleOpenArtifacts,
} from "@/lib/server/snapshot-store";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ museum: string; week: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { museum, week } = await params;
  const decodedMuseum = decodeURIComponent(museum);
  const decodedWeek = decodeURIComponent(week);
  const report = await getMuseumWeeklyGapReportHybrid(decodedMuseum, decodedWeek);

  if (report.status !== "ok") {
    return {
      title: "이번 주 빈틈 — 하나만 보고 나오기",
      description: "AI 박물관 추천 답변이 말하지 않은 유물과 닫힌 전시실 안내 여부를 확인합니다.",
    };
  }

  const { data } = report;
  const title = `${data.museum.museum_name} ${data.week_start} 빈틈 — 하나만 보고 나오기`;
  const description = `측정 주 ${data.week_start}(누적 ${data.measured_week_count}주) 기준 ${data.museum.museum_name} AI 답변 ${data.museum.total_ai_answers_checked}편 중 닫힌 전시실 안내 ${data.museum.answers_mentioning_closed_galleries}편. AI가 말하지 않은 열린 전시실 유물 ${data.museum.eligible_unmentioned_count}점을 만나보세요.`;
  const canonicalPath = `/gap/${encodeURIComponent(data.museum.museum_id)}/${encodeURIComponent(data.week_start)}`;

  return {
    title,
    description,
    robots: {
      index: true,
      follow: true,
    },
    alternates: {
      canonical: canonicalPath,
    },
    openGraph: {
      title,
      description,
      type: "article",
      locale: "ko_KR",
      url: canonicalPath,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

/**
 * 박물관별·주별 고유 URL SSR 페이지 (/gap/[museum]/[week])
 * - 상단 컴팩트 KPI 3열 스트립 (핵심 숫자에만 청자/테라코타 포인트 컬러 절제 적용)
 * - 전시실별 AI 언급 편중도(테라코타/중립) vs 미언급 열린 후보(청자 비색) 시각 대비 막대
 * - 하단 3개 상세 목록을 Segmented Control 탭으로 분리해 스크롤 피로도 최소화
 */
export default async function MuseumWeeklyGapPage({ params }: PageProps) {
  const { museum, week } = await params;
  const report = await getMuseumWeeklyGapReportHybrid(
    decodeURIComponent(museum),
    decodeURIComponent(week)
  );

  if (report.status !== "ok") {
    notFound();
  }

  const { data } = report;
  const item = data.museum;
  const cross = item.cross_analysis;
  const sampleArtifacts = listSampleOpenArtifacts(4);
  const totalUnmentionedInChart = Math.max(
    1,
    cross.gallery_concentration.reduce((sum, r) => sum + r.unmentioned_open_count, 0)
  );
  const closedGalleryNames = item.closed_galleries.map((g) => g.gallery_name).join(" · ");
  const isLiveApiDegraded =
    data.data_meta.fallback_reason === "network_or_timeout" ||
    data.data_meta.fallback_reason === "http_4xx" ||
    data.data_meta.fallback_reason === "http_5xx";
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://genrank2027.vercel.app";
  const reportUrl = `${siteUrl}/gap/${encodeURIComponent(item.museum_id)}/${encodeURIComponent(data.week_start)}`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: `${item.museum_name} ${data.week_start} AI 답변 빈틈 리포트`,
    url: reportUrl,
    inLanguage: "ko",
    dateModified: item.genrank_meta.last_synced_at,
    description: `측정 주 ${data.week_start}(누적 ${data.measured_week_count}주) 기준 ${item.museum_name} AI 미언급 열린 유물 ${cross.unmentioned_open_verified_count}점(${cross.unmentioned_share_percent}%), 대표 구역 편중 ${cross.ai_mentioned_outside_target_rate_percent}%, 휴실 전시실 ${cross.closed_galleries_active_count}곳 안내 누락률 ${cross.closed_gallery_omission_rate_percent}%.`,
    isBasedOn: {
      "@type": "Dataset",
      name: "GenRank.com AI 박물관 추천 답변 주간 데이터",
      url: GENRANK_ATTRIBUTION.siteUrl,
      temporalCoverage: `${data.first_measured_week}/${data.week_start}`,
    },
  };

  return (
    <main className="shell shell-wide">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <header className="floating-header">
        <Link href="/" className="subtle-link subtle-link-accent">
          하나만 보고 나오기
        </Link>
        <div className="top-bar-actions">
          <Link href={`/gaps/${data.week_start}`} className="subtle-link subtle-link-accent">
            전체 박물관
          </Link>
          <ThemeToggle />
        </div>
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

          {item.eligible_unmentioned_count === 0 ? (
            <DataStateNotice
              state="empty"
              layout="banner"
              message="현재 열린 1차 전시실의 미언급 후보가 비어 있습니다. 다른 전시실 조건을 확인해 보세요."
              lastSyncedAt={data.data_meta.last_synced_at}
              measuredWeek={data.week_start}
              switchRoomHref="/"
              switchRoomLabel="다른 전시실 보기"
            />
          ) : null}

          <section className="gap-header">
            <p className="step-label num-tabular">
              {item.museum_name} · 이번 주 빈틈 · 누적 {data.measured_week_count}주
            </p>
            <h1 className="headline">
              AI가 부른 유물과
              <br />
              닫힌 전시실 안내 여부
            </h1>
            <DataEvidenceBadge meta={item.genrank_meta} dataMeta={data.data_meta} />
          </section>

          <section className="gap-summary-block" aria-labelledby="gap-insight-heading">
            <div className="gap-block-header">
              <h2 id="gap-insight-heading" className="gap-section-title">
                이번 주 교차 분석 요약
              </h2>
              <span className="gap-block-caption num-tabular">
                {item.metric_attribution.measuredWeekLabel}
              </span>
            </div>

            <dl className="kpi-strip" aria-label="핵심 지표 3종">
              <div className="kpi-cell">
                <dt className="kpi-label">AI 언급·열림</dt>
                <dd className="kpi-value kpi-value-primary num-tabular">
                  {cross.ai_mentioned_in_open_rate_percent}%
                </dd>
                <dd className="kpi-sub num-tabular">
                  {cross.ai_mentioned_in_open_galleries}/{cross.ai_mentioned_total}종 · 편중{" "}
                  {cross.ai_mentioned_outside_target_rate_percent}%
                </dd>
              </div>

              <div className="kpi-cell">
                <dt className="kpi-label">미언급 열린 유물</dt>
                <dd className="kpi-value kpi-value-primary num-tabular">
                  {cross.unmentioned_open_verified_count}점
                </dd>
                <dd className="kpi-sub num-tabular">
                  전체 후보의 {cross.unmentioned_share_percent}%
                </dd>
              </div>

              <div className="kpi-cell">
                <dt className="kpi-label">휴실 안내 누락률</dt>
                <dd
                  className={
                    cross.closed_gallery_omission_rate_percent > 0
                      ? "kpi-value kpi-value-status num-tabular"
                      : "kpi-value kpi-value-primary num-tabular"
                  }
                >
                  {cross.closed_gallery_omission_rate_percent}%
                </dd>
                <dd className="kpi-sub num-tabular">
                  휴실 {cross.closed_galleries_active_count}곳 ·{" "}
                  {cross.answers_mentioning_closed_count}/{cross.total_ai_answers_checked}편
                </dd>
              </div>
            </dl>

            <ComparativeInsightList insights={item.comparative_insights} />

            <div className="concentration-block">
              <div className="concentration-header">
                <h3 className="gap-section-title">전시실별 AI 언급 편중도</h3>
                <div className="chart-legend" aria-label="막대 색상 범례">
                  <span className="chart-legend-item">
                    <span className="legend-swatch legend-swatch-status" aria-hidden="true" />
                    대표 구역 편중
                  </span>
                  <span className="chart-legend-item">
                    <span className="legend-swatch legend-swatch-primary" aria-hidden="true" />
                    미언급 열린 후보
                  </span>
                </div>
              </div>

              <ul className="concentration-list">
                {cross.gallery_concentration.map((row) => {
                  const aiBarWidth = Math.max(row.ai_mention_share_percent, 4);
                  const unmentionedPercent =
                    row.unmentioned_open_count > 0
                      ? Math.max(
                          Math.round(
                            (row.unmentioned_open_count / totalUnmentionedInChart) * 100
                          ),
                          8
                        )
                      : 0;
                  const isConcentratedOutside = !row.is_phase1_target;

                  return (
                    <li key={row.gallery_name} className="concentration-row">
                      <div className="concentration-row-head">
                        <span className="concentration-gallery-name">
                          {row.is_phase1_target ? (
                            <span
                              className="status-dot status-dot-open"
                              aria-hidden="true"
                            />
                          ) : (
                            <span
                              className="status-dot status-dot-warn"
                              aria-hidden="true"
                            />
                          )}
                          <span>{row.gallery_name}</span>
                        </span>
                        <span className="concentration-metrics num-tabular">
                          <span
                            className={
                              isConcentratedOutside
                                ? "metric-status-text"
                                : "metric-muted-text"
                            }
                          >
                            AI {row.ai_mention_share_percent}%
                          </span>
                          {row.unmentioned_open_count > 0 ? (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="metric-primary-text">
                                후보 {row.unmentioned_open_count}점
                              </span>
                            </>
                          ) : null}
                        </span>
                      </div>

                      <div className="concentration-bars" aria-hidden="true">
                        <div className="concentration-bar-track">
                          <div
                            className={
                              isConcentratedOutside
                                ? "concentration-bar-fill concentration-bar-status"
                                : "concentration-bar-fill concentration-bar-neutral"
                            }
                            style={{ width: `${aiBarWidth}%` }}
                          />
                        </div>
                        {row.unmentioned_open_count > 0 ? (
                          <div className="concentration-bar-track">
                            <div
                              className="concentration-bar-fill concentration-bar-primary"
                              style={{ width: `${unmentionedPercent}%` }}
                            />
                          </div>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            <dl className="evidence-basis-list" aria-label="측정 주 비교 및 제외 사유 근거">
              <div className="evidence-basis-row">
                <dt className="evidence-basis-label">측정 주 비교</dt>
                <dd className="evidence-basis-value num-tabular">
                  최초 기준 {data.first_measured_week} → 현재 {data.week_start} (누적{" "}
                  {data.measured_week_count}주 · {item.genrank_meta.api_domain} API{" "}
                  {item.genrank_meta.source_mode === "live-api" ? "캐시 연동" : "스냅샷 폴백"})
                </dd>
              </div>
              <div className="evidence-basis-row">
                <dt className="evidence-basis-label">닫힌 전시실 제외 사유</dt>
                <dd className="evidence-basis-value num-tabular">
                  {closedGalleryNames} ({cross.closed_galleries_active_count}곳) — 상설전시실
                  개편·일부 휴실 중 AI 안내 {cross.answers_mentioning_closed_count}/
                  {cross.total_ai_answers_checked}편 누락 방지를 위해 자동 제외
                </dd>
              </div>
            </dl>

            <GenRankSourceLinks attribution={item.metric_attribution} />
          </section>

          <GapDetailTabs
            measuredWeekLabel={item.metric_attribution.measuredWeekLabel}
            lastSyncedAt={data.data_meta.last_synced_at}
            aiMentionedArtifacts={item.ai_mentioned_artifacts}
            closedGalleries={item.closed_galleries}
            openTargetGalleries={item.open_target_galleries}
            eligibleUnmentionedCount={item.eligible_unmentioned_count}
            sampleArtifacts={sampleArtifacts}
          />

          <AnalysisSamplePreview
            sample={item.featured_analysis_sample}
            weekStart={data.week_start}
          />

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
