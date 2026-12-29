import { ImageResponse } from "next/og";
import { GENRANK_ATTRIBUTION } from "@/lib/attribution";
import { getWeeklyGapReport } from "@/lib/server/snapshot-store";

export const alt = "주별 빈틈 리포트 — 하나만 보고 나오기";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

interface OgProps {
  params: Promise<{ week: string }>;
}

export default async function WeeklyGapOpenGraphImage({ params }: OgProps) {
  const { week } = await params;
  const report = getWeeklyGapReport(decodeURIComponent(week));
  const weekStart =
    report.status === "ok" ? report.data.week_start : GENRANK_ATTRIBUTION.baselineWeekStart;
  const weekCount = report.status === "ok" ? report.data.measured_week_count : 1;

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
            fontSize: 22,
            color: "#A5A198",
          }}
        >
          <span>하나만 보고 나오기 · 주별 빈틈</span>
          <span>{`측정 주 ${weekStart} · 누적 ${weekCount}주`}</span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ fontSize: 54, fontWeight: 600, lineHeight: 1.25 }}>
            AI가 부른 유물 vs 닫힌 전시실 안내 여부
          </div>
          <div style={{ fontSize: 28, color: "#A5A198", lineHeight: 1.45 }}>
            박물관별 AI 답변의 빈틈과 지금 열려 있는 전시실의 유물 후보를 매주 기록합니다.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            borderTop: "1px solid #252830",
            paddingTop: 24,
            fontSize: 22,
            color: "#949087",
          }}
        >
          <span>설치·로그인 없는 모바일 전시 웹앱</span>
          <span>{GENRANK_ATTRIBUTION.footerLabel}</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
