import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AttributionFooter } from "@/components/AttributionFooter";
import { ComparativeInsightList } from "@/components/ComparativeInsightList";
import { DataEvidenceBadge } from "@/components/DataEvidenceBadge";
import { DataStateNotice } from "@/components/DataStateNotice";
import { GenRankSourceLinks } from "@/components/GenRankSourceLinks";
import {
  IconBarChart,
  IconCheck,
  IconMapPin,
} from "@/components/MuseumIcons";
import { ThemeToggle } from "@/components/ThemeToggle";
import { getArtifactDetailPageDataHybrid } from "@/lib/server/snapshot-store";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const decodedId = decodeURIComponent(id);
  const data = await getArtifactDetailPageDataHybrid(decodedId);

  if (!data) {
    return {
      title: "소장품 상세 — 하나만 보고 나오기",
      description:
        "AI 박물관 추천 답변에서 빠진 열린 전시실 유물의 공식 소장품 정보와 현장 확인 기준을 확인합니다.",
    };
  }

  const canonicalPath = `/artifact/${encodeURIComponent(data.artifact_id)}`;
  const title = `${data.title} (${data.gallery_name}) — 하나만 보고 나오기`;
  const description = `${data.museum_name} ${data.room_label} · ${data.era}. 측정 주 ${data.week_start} GenRank AI 답변에서 빠진 열린 전시실 유물입니다. 박물관 공식 소장품 정보와 14일 현장 확인 근거를 확인하세요.`;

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
 * 유물별 고유 상세·공유 SSR 페이지 (/artifact/[id])
 * - 공식 소장품 메타데이터 + AI 미언급 비율·전시실별 편중·닫힌 전시실 제외 사유·측정 주 비교 근거를
 *   첫 HTML에 SSR 렌더링한다.
 * - 유물명·시대·크기·재질·설명은 박물관 공개 데이터만 사용하며 AI 생성 문구를 넣지 않는다.
 */
export default async function ArtifactDetailPage({ params }: PageProps) {
  const { id } = await params;
  const data = await getArtifactDetailPageDataHybrid(decodeURIComponent(id));

  if (!data) {
    notFound();
  }

  const metaLine = [data.era, data.dimensions, data.material]
    .filter((v) => v && v.trim().length > 0 && v !== "공식 API 동기화 대기")
    .join(" · ");
  const closedGalleryNames = data.closed_galleries_summary
    .map((g) => g.gallery_name)
    .join(" · ");
  const isLiveApiDegraded =
    data.data_meta.fallback_reason === "network_or_timeout" ||
    data.data_meta.fallback_reason === "http_4xx" ||
    data.data_meta.fallback_reason === "http_5xx";

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://genrank2027.vercel.app";
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "VisualArtwork",
    name: data.title,
    url: `${siteUrl}/artifact/${encodeURIComponent(data.artifact_id)}`,
    sameAs: data.official_page_url,
    artMedium: data.material !== "공식 API 동기화 대기" ? data.material : undefined,
    temporalCoverage: data.era,
    isPartOf: {
      "@type": "Museum",
      name: `${data.museum_name} ${data.room_label}`,
    },
    description: data.description_available ? data.description : data.ai_mention_reason,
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
          <Link
            href={`/gap/nmk/${encodeURIComponent(data.week_start)}`}
            className="subtle-link subtle-link-accent"
          >
            이번 주 빈틈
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

          <section className="gap-header">
            <p className="step-label num-tabular">
              {data.museum_name} · {data.room_label} · {data.metric_attribution.measuredWeekLabel}
            </p>
            <h1 className="headline">{data.title}</h1>
            <p className="artifact-submeta">{metaLine || data.era}</p>
            <DataEvidenceBadge meta={data.genrank_meta} dataMeta={data.data_meta} />
          </section>

          <section className="gap-summary-block" aria-labelledby="artifact-evidence-heading">
            <div className="gap-block-header">
              <h2 id="artifact-evidence-heading" className="gap-section-title">
                AI 교차 분석 및 선정 근거
              </h2>
              <span
                className={
                  data.mentioned_by_ai
                    ? "status-pill status-pill-warn"
                    : "status-pill status-pill-open"
                }
              >
                <span
                  className={
                    data.mentioned_by_ai
                      ? "status-dot status-dot-warn"
                      : "status-dot status-dot-open"
                  }
                  aria-hidden="true"
                />
                {data.mentioned_by_ai ? "AI 언급 제외" : "AI 미언급 후보"}
              </span>
            </div>

            <p className="gap-stat-main">{data.ai_mention_reason}</p>

            <dl className="kpi-strip" aria-label="소장품 교차 분석 핵심 수치">
              <div className="kpi-cell">
                <dt className="kpi-label">AI 미언급 비율</dt>
                <dd className="kpi-value kpi-value-primary num-tabular">
                  {data.unmentioned_share_percent}%
                </dd>
                <dd className="kpi-sub num-tabular">
                  열린 후보 {data.unmentioned_open_verified_count}점 · AI{" "}
                  {data.ai_mentioned_artifacts_count}종 제외
                </dd>
              </div>

              <div className="kpi-cell">
                <dt className="kpi-label">{data.gallery_name} 후보</dt>
                <dd className="kpi-value kpi-value-primary num-tabular">
                  {data.gallery_unmentioned_count}점
                </dd>
                <dd className="kpi-sub num-tabular">
                  이 실 AI 언급 {data.gallery_ai_mentioned_count}종 · 외부 편중{" "}
                  {data.ai_mentioned_outside_target_rate_percent}%
                </dd>
              </div>

              <div className="kpi-cell">
                <dt className="kpi-label">휴실 제외·확인</dt>
                <dd
                  className={
                    data.closed_gallery_omission_rate_percent > 0
                      ? "kpi-value kpi-value-status num-tabular"
                      : "kpi-value kpi-value-primary num-tabular"
                  }
                >
                  {data.closed_galleries_excluded_count}곳
                </dd>
                <dd className="kpi-sub num-tabular">
                  안내 누락 {data.closed_gallery_omission_rate_percent}% · {data.verified_at}
                </dd>
              </div>
            </dl>

            <ComparativeInsightList
              insights={data.comparative_insights}
              heading="전시실·AI 교차 비교 인사이트"
            />

            <dl className="evidence-basis-list" aria-label="측정 주 비교 및 휴실 제외 근거">
              <div className="evidence-basis-row">
                <dt className="evidence-basis-label">측정 주 비교</dt>
                <dd className="evidence-basis-value num-tabular">
                  최초 기준 {data.first_measured_week} → 현재 {data.week_start} (누적{" "}
                  {data.measured_week_count}주 ·{" "}
                  {data.verification_valid ? "14일 현장 확인 유효" : "현장 재확인 대기"})
                </dd>
              </div>
              <div className="evidence-basis-row">
                <dt className="evidence-basis-label">닫힌 전시실 제외 사유</dt>
                <dd className="evidence-basis-value num-tabular">
                  {closedGalleryNames
                    ? `${closedGalleryNames} — 상설전시실 개편·일부 휴실 기간 중 헛걸음 방지를 위해 자동 제외`
                    : "현재 제외된 휴실 전시실 없음"}
                </dd>
              </div>
            </dl>

            <GenRankSourceLinks
              attribution={data.metric_attribution}
              refreshScheduleLabel={data.refresh_schedule_label}
            />
          </section>

          <div className="artifact-detail-grid">
            <section className="silhouette-stage" aria-label="유물 윤곽과 위치 안내">
              {data.image_url && data.free_use_verified ? (
                <img
                  src={data.image_url}
                  alt={data.title}
                  width={184}
                  height={184}
                  className="detail-official-img"
                />
              ) : (
                <img
                  src={data.silhouette_url}
                  alt={`${data.title} 실루엣`}
                  width={184}
                  height={184}
                  className="silhouette-img"
                />
              )}
              <div className="stage-caption">
                <p className="caption-main">{data.room_label}</p>
                <p className="stage-status-line">
                  <IconMapPin
                    size={14}
                    className={data.is_gallery_open ? "stage-pin-icon" : "metric-status-text"}
                  />
                  <span className={data.is_gallery_open ? "status-label-open" : "metric-status-text"}>
                    {data.is_gallery_open ? "지금 열림" : "휴실·확인 필요"}
                  </span>
                  {data.location_hint ? (
                    <>
                      <span className="status-sep" aria-hidden="true">
                        ·
                      </span>
                      <span className="stage-room-text">{data.location_hint}</span>
                    </>
                  ) : null}
                </p>
              </div>
            </section>

            <section className="artifact-reveal-block" aria-labelledby="official-meta-heading">
              <h2 id="official-meta-heading" className="gap-section-title">
                박물관 공식 소장품 요약
              </h2>
              <div className="reveal-description">
                {data.description_available ? (
                  <p>{data.description}</p>
                ) : (
                  <p className="description-notice">{data.description_notice}</p>
                )}
                {data.image_license_note ? (
                  <p className="license-note">{data.image_license_note}</p>
                ) : null}
                <a
                  href={data.official_page_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="official-link"
                >
                  박물관 소장품 원문 페이지 보기
                </a>
              </div>

              <div className="action-stack">
                <Link
                  href={`/?invite=${encodeURIComponent(data.artifact_id)}`}
                  className="btn-primary btn-link"
                >
                  <IconCheck size={18} />
                  <span>이 그림자로 전시실에서 엎어 두기 시작</span>
                </Link>
                <Link
                  href={`/gap/nmk/${encodeURIComponent(data.week_start)}`}
                  className="btn-secondary btn-link"
                >
                  <IconBarChart size={16} />
                  <span>이번 주 빈틈 리포트 보기</span>
                </Link>
              </div>
            </section>
          </div>

          {data.adjacent_artifacts.length > 0 ? (
            <section className="surface-card" aria-labelledby="adjacent-artifacts-heading">
              <h2 id="adjacent-artifacts-heading" className="gap-section-title">
                같은 열린 전시실의 다른 미언급 유물 보기
              </h2>
              <ul className="gap-compact-list">
                {data.adjacent_artifacts.map((neighbor) => (
                  <li key={neighbor.id} className="gap-compact-row-link-wrap">
                    <Link
                      href={`/artifact/${encodeURIComponent(neighbor.id)}`}
                      className="gap-compact-row-link"
                    >
                      <div className="gap-compact-top">
                        <span className="gap-row-title">{neighbor.title}</span>
                        <span className="status-pill status-pill-open">
                          <span className="status-dot status-dot-open" aria-hidden="true" />
                          지금 열림
                        </span>
                      </div>
                      <span className="gap-compact-meta">
                        {neighbor.gallery_name} · 소장품 상세 보기
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <DataStateNotice
              state="empty"
              layout="banner"
              message="같은 전시실의 다른 미언급 유물이 없습니다. 다른 열린 전시실을 둘러보세요."
              lastSyncedAt={data.data_meta.last_synced_at}
              measuredWeek={data.week_start}
              switchRoomHref="/"
              switchRoomLabel="다른 전시실 보기"
            />
          )}
        </div>
      </div>

      <AttributionFooter weekStart={data.week_start} />
    </main>
  );
}
