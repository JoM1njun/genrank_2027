import { NextRequest, NextResponse } from "next/server";
import { reportMissingArtifactAndRedrawHybrid } from "@/lib/server/snapshot-store";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

interface MissingRequestBody {
  room?: unknown;
  seen?: unknown;
  reason?: unknown;
  seed?: unknown;
}

function parseSeenList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw
      .filter((item): item is string => typeof item === "string")
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && s.length <= 120);
  }
  if (typeof raw === "string") {
    return raw
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && s.length <= 120);
  }
  return [];
}

/**
 * POST /api/artifacts/[id]/missing
 * - 관람객이 '없어요'를 선택하면 needs_check 큐에 기록하고 즉시 대체 1점을 추첨해 반환한다.
 */
export async function POST(request: NextRequest, context: RouteContext) {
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

  let body: MissingRequestBody = {};
  try {
    const rawText = await request.text();
    if (rawText.trim().length > 0) {
      const parsed: unknown = JSON.parse(rawText);
      if (typeof parsed === "object" && parsed !== null) {
        body = parsed as MissingRequestBody;
      }
    }
  } catch {
    return NextResponse.json(
      {
        ok: false,
        code: "INVALID_JSON_BODY",
        message: "요청 형식을 읽을 수 없습니다.",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const room = typeof body.room === "string" ? body.room.trim() : null;
  const reason = typeof body.reason === "string" ? body.reason.trim() : undefined;
  const seed = typeof body.seed === "string" ? body.seed.trim() : null;
  const seenIds = parseSeenList(body.seen);

  const result = await reportMissingArtifactAndRedrawHybrid({
    artifactId,
    room,
    seenIds,
    reason,
    seed,
  });

  if (!result) {
    return NextResponse.json(
      {
        ok: false,
        code: "ARTIFACT_NOT_FOUND",
        message: "신고 대상 유물을 찾을 수 없습니다.",
      },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  // 대체 추첨 응답에서도 스포일러 가능성 있는 엔티티명 목록을 비운다
  const safeResult = {
    ...result,
    replacement: result.replacement
      ? {
          ...result.replacement,
          evidence: {
            ...result.replacement.evidence,
            genrank_meta: {
              ...result.replacement.evidence.genrank_meta,
              live_mentioned_canonicals: [],
            },
          },
        }
      : null,
    replacement_shortage: result.replacement_shortage
      ? {
          ...result.replacement_shortage,
          evidence: {
            ...result.replacement_shortage.evidence,
            genrank_meta: {
              ...result.replacement_shortage.evidence.genrank_meta,
              live_mentioned_canonicals: [],
            },
          },
        }
      : null,
  };

  return NextResponse.json(safeResult, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
