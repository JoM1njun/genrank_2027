import { NextResponse } from "next/server";
import { GENRANK_ATTRIBUTION } from "@/lib/attribution";

/**
 * 서버 상태 확인 엔드포인트 (절대 API 키 등 민감 값을 응답에 포함하지 않는다)
 */
export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "one-artifact",
    attribution: GENRANK_ATTRIBUTION.footerLabel,
  });
}
