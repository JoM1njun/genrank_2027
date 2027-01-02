import { NextRequest, NextResponse } from "next/server";
import { getArtifactRevealHybrid } from "@/lib/server/snapshot-store";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/artifacts/[id]/reveal
 * - 휴대폰을 뒤집은 뒤 유물명, 시대, 크기, 재질, 박물관 공식 설명, 소장품 원문 링크를 반환한다.
 */
export async function GET(_request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  const artifactId = decodeURIComponent(id).trim();

  if (!artifactId || artifactId.length > 120) {
    return NextResponse.json(
      {
        ok: false,
        code: "INVALID_ARTIFACT_ID",
        message: "유효하지 않은 유물 식별자입니다.",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const reveal = await getArtifactRevealHybrid(artifactId);
  if (!reveal) {
    return NextResponse.json(
      {
        ok: false,
        code: "ARTIFACT_NOT_FOUND",
        message: "해당 유물 정보를 찾을 수 없습니다. 오늘의 한 점을 다시 뽑아 주세요.",
      },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(reveal, {
    status: 200,
    headers: {
      "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
    },
  });
}
