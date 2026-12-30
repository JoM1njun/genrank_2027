import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AttributionFooter } from "@/components/AttributionFooter";
import { DataEvidenceBadge } from "@/components/DataEvidenceBadge";
import { ThemeToggle } from "@/components/ThemeToggle";
import { GENRANK_ATTRIBUTION } from "@/lib/attribution";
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
 * - 검색 노출과 개별 공유를 위해 공식 소장품 메타데이터, AI 미언급 사유, 현장 확인 근거,
 *   GenRank 측정 주 출처, 인접 열린 유물 링크, JSON-LD 구조화 데이터를 첫 HTML에 SSR 렌더링한다.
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
        <Link href="/" className="subtle-link">
          하나만 보고 나오기
        </Link>
        <div className="top-bar-actions">
          <Link href={`/gap/nmk/${encodeURIComponent(data.week_start)}`} className="subtle-link">
            이번 주 빈틈
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <div className="shell-body">
        <div className="gap-page">
          <section className="gap-header">
            <p className="step-label num-tabular">
              {data.museum_name} · {data.room_label} · {data.metric_attribution.measuredWeekLabel}
            </p>
            <h1 className="headline">{data.title}</h1>
            <p className="artifact-submeta">{metaLine || data.era}</p>
            <DataEvidenceBadge meta={data.genrank_meta} />
          </section>

          <section className="gap-summary-block" aria-labelledby="artifact-evidence-heading">
            <h2 id="artifact-evidence-heading" className="gap-section-title">
              AI 언급 여부 및 선정 사유
            </h2>
            <p className="gap-stat-main">{data.ai_mention_reason}</p>
            <dl className="evidence-grid">
              <div className="evidence-metric">
                <dt className="evidence-metric-label">GenRank AI 답변 기준</dt>
                <dd className="evidence-metric-value">
                  {data.mentioned_by_ai ? "AI 언급 포함 (제외)" : "AI 미언급 확인 (후보)"}
                </dd>
                <dd className="evidence-metric-note num-tabular">
                  AI 언급 유물 {data.ai_mentioned_artifacts_count}종 제외 대상 대조 완료
                </dd>
              </div>
              <div className="evidence-metric">
                <dt className="evidence-metric-label">소속 전시실 개방 상태</dt>
                <dd className="evidence-metric-value">
                  {data.is_gallery_open ? `지금 열림 (${data.room_label})` : "휴실·확인 필요"}
                </dd>
                <dd className="evidence-metric-note num-tabular">
                  닫힌 전시실 {data.closed_galleries_excluded_count}곳 자동 제외
                </dd>
              </div>
              <div className="evidence-metric">
                <dt className="evidence-metric-label">14일 현장 확인</dt>
                <dd className="evidence-metric-value num-tabular">{data.verified_at}</dd>
                <dd className="evidence-metric-note">
                  {data.verification_valid ? "현장 전시 확인 유효" : "현장 재확인 대기"}
                </dd>
              </div>
            </dl>
            <p className="gap-metric-credit">
              <span className="num-tabular">{data.metric_attribution.measuredWeekLabel}</span>
              <span aria-hidden="true">{GENRANK_ATTRIBUTION.separator}</span>
              <span className="num-tabular">누적 {data.measured_week_count}주</span>
              <span aria-hidden="true">{GENRANK_ATTRIBUTION.separator}</span>
              <span>{data.refresh_schedule_label}</span>
              <span aria-hidden="true">{GENRANK_ATTRIBUTION.separator}</span>
              {data.metric_attribution.hasVerifiedSourceUrl &&
              data.metric_attribution.sourceQuestionUrl ? (
                <a
                  href={data.metric_attribution.sourceQuestionUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="gap-inline-link"
                >
                  {data.metric_attribution.sourceLinkLabel}
                </a>
              ) : (
                <span>{data.metric_attribution.sourceFallbackNote}</span>
              )}
            </p>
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
                {data.location_hint ? (
                  <p className="caption-sub">{data.location_hint}</p>
                ) : null}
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
                  이 그림자로 전시실에서 엎어 두기 시작
                </Link>
                <Link
                  href={`/gap/nmk/${encodeURIComponent(data.week_start)}`}
                  className="btn-secondary btn-link"
                >
                  이번 주 빈틈 리포트 보기
                </Link>
              </div>
            </section>
          </div>

          {data.adjacent_artifacts.length > 0 ? (
            <section className="gap-section" aria-labelledby="adjacent-artifacts-heading">
              <h2 id="adjacent-artifacts-heading" className="gap-section-title">
                같은 열린 전시실의 다른 미언급 유물 보기
              </h2>
              <ul className="gap-sample-grid">
                {data.adjacent_artifacts.map((neighbor) => (
                  <li key={neighbor.id}>
                    <Link
                      href={`/artifact/${encodeURIComponent(neighbor.id)}`}
                      className="gap-sample-link"
                    >
                      <span className="gap-item-name">{neighbor.title}</span>
                      <span className="gap-item-meta">{neighbor.gallery_name}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </div>

      <AttributionFooter
        weekStart={data.week_start}
        sourceQuestionUrl={data.metric_attribution.sourceQuestionUrl}
      />
    </main>
  );
}
