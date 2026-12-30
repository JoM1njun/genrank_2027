import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AnalysisSamplePreview } from "@/components/AnalysisSamplePreview";
import { AttributionFooter } from "@/components/AttributionFooter";
import { DataEvidenceBadge } from "@/components/DataEvidenceBadge";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  GENRANK_ATTRIBUTION,
  resolveSafeSourceQuestionUrl,
} from "@/lib/attribution";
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
 * - 상단 GenRank API 하이브리드 동기화 배지 + '이 서비스가 아니면 알 수 없던 사실' 교차 분석 카드
 * - 전시실별 AI 언급 편중도 막대 비교 + 실제 선정 완료 예시 1건 프리뷰 토글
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

  return (
    <main className="shell shell-wide">
      <header className="floating-header">
        <Link href="/" className="subtle-link">
          하나만 보고 나오기
        </Link>
        <div className="top-bar-actions">
          <Link href={`/gaps/${data.week_start}`} className="subtle-link">
            전체 박물관
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <div className="shell-body">
        <div className="gap-page">
          <section className="gap-header">
            <p className="step-label num-tabular">
              {item.museum_name} · 이번 주 빈틈 · 누적 {data.measured_week_count}주 측정
            </p>
            <h1 className="headline">
              AI가 부른 유물과
              <br />
              닫힌 전시실 안내 여부
            </h1>
            <DataEvidenceBadge meta={item.genrank_meta} />
          </section>

          <section className="gap-summary-block" aria-labelledby="gap-insight-heading">
            <h2 id="gap-insight-heading" className="gap-section-title">
              데이터 교차 분석으로 확인한 이번 주 사실
            </h2>

            <dl className="evidence-grid">
              <div className="evidence-metric">
                <dt className="evidence-metric-label">AI 언급 유물 중 열린 전시실 비율</dt>
                <dd className="evidence-metric-value num-tabular">
                  {cross.ai_mentioned_in_open_rate_percent}% ({cross.ai_mentioned_in_open_galleries}/
                  {cross.ai_mentioned_total}종)
                </dd>
                <dd className="evidence-metric-note num-tabular">
                  1차 열린 도자실({item.open_target_galleries.join("·")}) 소장은{" "}
                  {cross.ai_mentioned_in_target_open_galleries}종(
                  {cross.ai_mentioned_in_target_rate_percent}%)이며{" "}
                  {cross.ai_mentioned_outside_target_rate_percent}%는 대표 포토존에 편중
                </dd>
              </div>

              <div className="evidence-metric">
                <dt className="evidence-metric-label">AI가 한 번도 말하지 않은 열린 유물</dt>
                <dd className="evidence-metric-value num-tabular">
                  {cross.unmentioned_open_verified_count}점 ({cross.unmentioned_share_percent}%)
                </dd>
                <dd className="evidence-metric-note num-tabular">
                  14일 현장 확인을 통과한 미언급 열린 전시실 후보
                </dd>
              </div>

              <div className="evidence-metric">
                <dt className="evidence-metric-label">휴실 전시실 안내 누락률</dt>
                <dd className="evidence-metric-value num-tabular">
                  {cross.closed_gallery_omission_rate_percent}%
                </dd>
                <dd className="evidence-metric-note num-tabular">
                  닫힌 전시실 {cross.closed_galleries_active_count}곳 · AI 답변{" "}
                  {cross.total_ai_answers_checked}편 중 {cross.answers_mentioning_closed_count}편만
                  안내
                </dd>
              </div>
            </dl>

            <div className="concentration-block">
              <h3 className="gap-section-title">전시실별 AI 언급 편중도 vs 미언급 열린 후보</h3>
              <ul className="concentration-list">
                {cross.gallery_concentration.map((row) => (
                  <li key={row.gallery_name} className="concentration-row">
                    <div className="gap-list-row">
                      <span className="gap-item-name">
                        {row.gallery_name}
                        {row.is_phase1_target ? " (1차 열린 대상)" : ""}
                      </span>
                      <span className="gap-item-meta num-tabular">
                        AI 언급 {row.ai_mentioned_count}종 ({row.ai_mention_share_percent}%)
                        {row.unmentioned_open_count > 0
                          ? ` · 미언급 열린 후보 ${row.unmentioned_open_count}점`
                          : ""}
                      </span>
                    </div>
                    <div className="concentration-bar-track" aria-hidden="true">
                      <div
                        className="concentration-bar-fill"
                        style={{ width: `${Math.max(row.ai_mention_share_percent, 4)}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <p className="gap-metric-credit">
              <span className="num-tabular">{item.metric_attribution.measuredWeekLabel}</span>
              <span aria-hidden="true">{GENRANK_ATTRIBUTION.separator}</span>
              <span>{item.metric_attribution.refreshScheduleLabel}</span>
              <span aria-hidden="true">{GENRANK_ATTRIBUTION.separator}</span>
              {item.metric_attribution.hasVerifiedSourceUrl &&
              item.metric_attribution.sourceQuestionUrl ? (
                <a
                  href={item.metric_attribution.sourceQuestionUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="gap-inline-link"
                >
                  {item.metric_attribution.sourceLinkLabel}
                </a>
              ) : (
                <span>{item.metric_attribution.sourceFallbackNote}</span>
              )}
            </p>
          </section>

          <AnalysisSamplePreview
            sample={item.featured_analysis_sample}
            weekStart={data.week_start}
          />

          <div className="gap-columns">
            <section className="gap-section" aria-labelledby="ai-mentioned-heading">
              <h2 id="ai-mentioned-heading" className="gap-section-title">
                AI 답변에 나온 유물 (후보에서 제외)
              </h2>
              <ul className="gap-list">
                {item.ai_mentioned_artifacts.map((artifact) => {
                  const verifiedUrl = resolveSafeSourceQuestionUrl(
                    artifact.source_question_urls[0]
                  );
                  return (
                    <li key={artifact.name} className="gap-list-item">
                      <div className="gap-list-row">
                        <span className="gap-item-name">{artifact.name}</span>
                        <span className="gap-item-meta num-tabular">
                          {artifact.mention_count}회 · {item.metric_attribution.measuredWeekLabel}
                        </span>
                      </div>
                      {verifiedUrl ? (
                        <a
                          href={verifiedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="gap-source-link"
                        >
                          {GENRANK_ATTRIBUTION.sourceLinkLabel}
                        </a>
                      ) : (
                        <p className="gap-item-note">
                          {GENRANK_ATTRIBUTION.footerLabel} · 상세 질문 경로 갱신 시 연결
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>

            <section className="gap-section" aria-labelledby="closed-galleries-heading">
              <h2 id="closed-galleries-heading" className="gap-section-title">
                현재 닫힌 전시실 (자동 제외 대상)
              </h2>
              <ul className="gap-list">
                {item.closed_galleries.map((gallery) => (
                  <li key={gallery.gallery_name} className="gap-list-item">
                    <div className="gap-list-row">
                      <span className="gap-item-name">{gallery.gallery_name}</span>
                      <span className="gap-item-meta num-tabular">
                        {gallery.closed_until}까지 · AI 안내{" "}
                        {gallery.mentioned_in_ai_answers ? "있음" : "없음"}
                      </span>
                    </div>
                    <p className="gap-item-note">{gallery.reason}</p>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <section className="gap-section" aria-labelledby="open-galleries-heading">
            <h2 id="open-galleries-heading" className="gap-section-title">
              지금 열려 있는 1차 대상 전시실
            </h2>
            <p className="gap-open-copy">
              {item.open_target_galleries.join(" · ")}에서 AI가 말하지 않은 현장 확인 유물{" "}
              <strong className="num-tabular">{item.eligible_unmentioned_count}점</strong>을 바로
              찾아볼 수 있습니다.
            </p>
            {sampleArtifacts.length > 0 ? (
              <ul className="gap-sample-grid" aria-label="열린 전시실 주요 미언급 소장품 상세 링크">
                {sampleArtifacts.map((sample) => (
                  <li key={sample.id}>
                    <Link
                      href={`/artifact/${encodeURIComponent(sample.id)}`}
                      className="gap-sample-link"
                    >
                      <span className="gap-item-name">{sample.title}</span>
                      <span className="gap-item-meta">
                        {sample.gallery_name} · {sample.era}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="action-stack">
              <Link href="/" className="btn-primary btn-link">
                오늘의 한 점 보러 가기
              </Link>
            </div>
          </section>
        </div>
      </div>

      <AttributionFooter
        weekStart={data.week_start}
        sourceQuestionUrl={item.metric_attribution.sourceQuestionUrl}
      />
    </main>
  );
}
