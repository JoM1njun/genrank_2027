import { ImageResponse } from "next/og";
import { GENRANK_ATTRIBUTION } from "@/lib/attribution";
import { getMuseumWeeklyGapReport } from "@/lib/server/snapshot-store";

export const alt = "이번 주 빈틈 — AI가 부른 유물 vs 닫힌 전시실 안내 여부";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

interface OgProps {
  params: Promise<{ museum: string; week: string }>;
}

export default async function MuseumGapOpenGraphImage({ params }: OgProps) {
  const { museum, week } = await params;
  const report = getMuseumWeeklyGapReport(
    decodeURIComponent(museum),
    decodeURIComponent(week)
  );

  const museumName = report.status === "ok" ? report.data.museum.museum_name : "국립중앙박물관";
  const weekStart =
    report.status === "ok" ? report.data.week_start : GENRANK_ATTRIBUTION.baselineWeekStart;
  const totalAnswers =
    report.status === "ok" ? report.data.museum.total_ai_answers_checked : 6;
  const closedMentioned =
    report.status === "ok" ? report.data.museum.answers_mentioning_closed_galleries : 0;
  const eligibleCount =
    report.status === "ok" ? report.data.museum.eligible_unmentioned_count : 22;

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
          <span>하나만 보고 나오기 · 이번 주 빈틈</span>
          <span>{`측정 주 ${weekStart}`}</span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ fontSize: 54, fontWeight: 600, lineHeight: 1.25 }}>
            {museumName}
          </div>
          <div style={{ fontSize: 32, color: "#A5A198", lineHeight: 1.45 }}>
            {`AI 답변 ${totalAnswers}편 중 닫힌 전시실 안내 ${closedMentioned}편 · 열린 전시실 후보 ${eligibleCount}점`}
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
          <span>AI가 부른 유물 vs 닫힌 전시실 안내 여부</span>
          <span>{GENRANK_ATTRIBUTION.footerLabel}</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
