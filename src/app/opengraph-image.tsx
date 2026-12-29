import { ImageResponse } from "next/og";
import { GENRANK_ATTRIBUTION } from "@/lib/attribution";

export const alt = "하나만 보고 나오기 — AI가 말하지 않은 한 점만 보세요";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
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
          <span>GENRANK.COM 2027</span>
          <span>모바일 전시 관람 웹앱</span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          <div
            style={{
              fontSize: 64,
              fontWeight: 600,
              lineHeight: 1.25,
              letterSpacing: "-0.02em",
              color: "#EDEAE3",
            }}
          >
            하나만 보고 나오기
          </div>
          <div
            style={{
              fontSize: 30,
              lineHeight: 1.45,
              color: "#A5A198",
            }}
          >
            AI가 말하지 않은 한 점만 보세요. 휴대폰은 엎어 두고.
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
          <span>설치·로그인 없음 · 오늘의 한 점 → 엎어 두기 → 열리는 이야기</span>
          <span>{GENRANK_ATTRIBUTION.footerLabel}</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
