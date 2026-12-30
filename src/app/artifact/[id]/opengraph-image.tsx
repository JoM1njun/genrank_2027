import { ImageResponse } from "next/og";
import { GENRANK_ATTRIBUTION } from "@/lib/attribution";
import { getArtifactDetailPageData } from "@/lib/server/snapshot-store";

export const alt = "하나만 보고 나오기 — AI가 말하지 않은 유물 상세";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

interface OgProps {
  params: Promise<{ id: string }>;
}

export default async function ArtifactOpenGraphImage({ params }: OgProps) {
  const { id } = await params;
  const data = getArtifactDetailPageData(decodeURIComponent(id));

  const museumLine = data
    ? `${data.museum_name} · ${data.room_label}`
    : "국립중앙박물관 · 열린 전시실";
  const titleLine = data ? data.title : "AI가 말하지 않은 한 점";
  const subLine = data
    ? `${data.era} · AI 미언급 확인 · 14일 현장 확인 (${data.verified_at})`
    : "설치·로그인 없이 그림자로 찾아 엎어 두고 바라보는 모바일 웹앱";
  const weekLine = data
    ? `측정 주 ${data.week_start} · 누적 ${data.measured_week_count}주`
    : `측정 주 ${GENRANK_ATTRIBUTION.baselineWeekStart}`;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          backgroundColor: "#0E0F12",
          color: "#EDEAE3",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: 22,
            color: "#A5A198",
          }}
        >
          <span>{museumLine}</span>
          <span>하나만 보고 나오기</span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          <div
            style={{
              fontSize: 56,
              fontWeight: 600,
              lineHeight: 1.28,
              letterSpacing: "-0.02em",
              color: "#EDEAE3",
            }}
          >
            {titleLine}
          </div>
          <div
            style={{
              fontSize: 26,
              lineHeight: 1.45,
              color: "#A5A198",
            }}
          >
            {subLine}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderTop: "1px solid #252830",
            paddingTop: 24,
            fontSize: 22,
            color: "#949087",
          }}
        >
          <span>{weekLine}</span>
          <span>{GENRANK_ATTRIBUTION.footerLabel}</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
