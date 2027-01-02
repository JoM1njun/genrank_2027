import { OneArtifactExperience } from "@/components/OneArtifactExperience";
import { GENRANK_ATTRIBUTION } from "@/lib/attribution";
import { drawOneArtifactHybrid } from "@/lib/server/snapshot-store";

export const dynamic = "force-dynamic";

interface HomePageProps {
  searchParams: Promise<{ invite?: string; room?: string }>;
}

/**
 * 설치·로그인 없이 바로 열리는 메인 화면
 * - 시각 UI는 Apple HIG Progressive Disclosure(그림자·필터·핵심 CTA·출처 바) 경량 구조를 유지한다.
 * - 첫 SSR HTML에는 검색·스크린리더를 위한 서비스 개요, 열린 전시실 요약, 측정 주,
 *   GenRank.com 출처 및 JSON-LD 구조화 데이터를 스포일러·시크릿 없이 서버 렌더링한다.
 */
export default async function HomePage({ searchParams }: HomePageProps) {
  const resolvedParams = await searchParams;
  const inviteId =
    typeof resolvedParams.invite === "string" && resolvedParams.invite.trim().length > 0
      ? resolvedParams.invite.trim()
      : null;
  const room =
    typeof resolvedParams.room === "string" && resolvedParams.room.trim().length > 0
      ? resolvedParams.room.trim()
      : null;

  const rawDraw = await drawOneArtifactHybrid({
    room,
    inviteId,
  });

  // 홈 RSC 페이로드에는 스포일러 가능성이 있는 엔티티명 목록을 직렬화하지 않는다.
  const initialDraw = {
    ...rawDraw,
    evidence: {
      ...rawDraw.evidence,
      genrank_meta: {
        ...rawDraw.evidence.genrank_meta,
        live_mentioned_canonicals: [],
      },
    },
  };

  const { evidence } = initialDraw;
  const { cross_analysis: cross, genrank_meta: syncMeta } = evidence;
  const openGallerySummary = evidence.open_galleries
    .map((g) => `${g.gallery_name}(현장 확인 미언급 후보 ${g.eligible_count}점)`)
    .join(", ");
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://genrank2027.vercel.app";

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: "하나만 보고 나오기",
    alternateName: "One Artifact — AI가 말하지 않은 한 점",
    url: siteUrl,
    applicationCategory: "TravelApplication",
    operatingSystem: "Any",
    inLanguage: "ko",
    isAccessibleForFree: true,
    description: `설치·로그인 없이 박물관에서 바로 여는 모바일 웹앱. ${GENRANK_ATTRIBUTION.weekPrefix} ${evidence.week_start}(누적 ${evidence.measured_week_count}주) GenRank.com AI 답변에서 빠진 국립중앙박물관 열린 전시실 유물 ${evidence.ai_unmentioned_candidates_count}점 중 한 점을 그림자로 찾아 휴대폰을 엎고 바라봅니다.`,
    isBasedOn: {
      "@type": "Dataset",
      name: "GenRank.com AI 박물관 추천 답변 주간 스냅샷",
      url: GENRANK_ATTRIBUTION.siteUrl,
      temporalCoverage: evidence.week_start,
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <OneArtifactExperience
        initialDraw={initialDraw}
        initialInviteId={inviteId}
        initialRoom={room}
      />

      <aside className="sr-only" aria-label="하나만 보고 나오기 서비스 개요 및 데이터 기준">
        <h2>하나만 보고 나오기 — AI가 말하지 않은 국립중앙박물관 한 점</h2>
        <p>
          하나만 보고 나오기는 설치와 로그인 없이 국립중앙박물관 현장에서 바로 여는 모바일
          웹앱입니다. AI 박물관 추천 답변에서 반복 언급되는 대표 유물 대신, AI가 한 번도
          말하지 않은 열린 전시실 유물 한 점을 실루엣 그림자만으로 찾고 휴대폰 화면을 바닥으로
          엎어 둔 채 온전히 바라본 뒤 박물관 공식 소장품 이야기를 확인합니다.
        </p>

        <h3>3단계 관람 흐름과 현장 관람 예절</h3>
        <p>
          1단계 오늘의 한 점에서는 유물 이름과 공식 설명, 원본 사진을 숨긴 채 실루엣과 열린
          전시실 위치, 단계별 힌트(시대·위치)만 제공합니다. 2단계 엎어 두기에서는 알림음과 진동
          없이 저휘도 다크 화면으로 전환되어 2초 이상 휴대폰을 엎어 둔 시간을 조용히 기록하며,
          박물관 밖에서도 1분 체험 모달로 동일한 흐름을 미리 경험할 수 있습니다. 3단계 열리는
          이야기에서는 휴대폰을 뒤집는 순간 누적 감상 시간과 박물관 공개 소장품 정보, 공식 원문
          페이지 링크를 열어 주고 기기 로컬에 한 줄 기록을 남길 수 있습니다.
        </p>

        <h3>열린 전시실 요약 및 AI 교차 필터링 근거</h3>
        <p>
          측정 주 {evidence.week_start}(누적 {evidence.measured_week_count}주 측정) 기준{" "}
          {GENRANK_ATTRIBUTION.siteName}의 AI 박물관 추천 답변 {evidence.total_ai_answers_checked}
          편과 국립중앙박물관 상설전시실 개방·휴실 일정, 14일 현장 전시 확인표를 서버에서 교차
          대조했습니다. 현재 열려 있는 1차 대상 전시실은 {openGallerySummary}이며, AI 언급 대표
          유물 {evidence.ai_mentioned_artifacts_count}종과 휴실 중인 닫힌 전시실{" "}
          {evidence.closed_galleries_excluded_count}곳을 자동 제외한 결과 전체 대상 대비{" "}
          {evidence.ai_unmentioned_rate_percent}%에 해당하는{" "}
          {evidence.ai_unmentioned_candidates_count}점이 미언급 열린 후보로 선정되었습니다. AI
          추천 답변 중 대표 구역 편중 비율은 {cross.ai_mentioned_outside_target_rate_percent}%,
          휴실 전시실 안내 누락률은 {cross.closed_gallery_omission_rate_percent}%로 확인되었습니다.
        </p>

        <h3>측정 주 · 서버 연동 모드 · 출처</h3>
        <p>
          데이터 연동 기준은 {syncMeta.source_mode_label}({syncMeta.api_domain} API v2 주간·1시간
          캐시 및 로컬 주간 스냅샷 폴백 분리 운영)이며, {evidence.refresh_schedule_label} 일정에
          따라 다음 갱신 예정일은 {syncMeta.next_refresh_date}입니다. 주별 상세 교차 분석과
          닫힌 전시실 제외 사유는 이번 주 빈틈 리포트에서 확인할 수 있으며 모든 AI 언급 통계의
          출처는 {GENRANK_ATTRIBUTION.footerLabel}({GENRANK_ATTRIBUTION.siteUrl})입니다.
        </p>
      </aside>
    </>
  );
}
