import { NextRequest, NextResponse } from "next/server";
import { toPublicSyncMetaSummary } from "@/lib/server/genrank-live";
import {
  drawOneArtifactHybrid,
  type DrawRelaxationMode,
} from "@/lib/server/snapshot-store";

export const dynamic = "force-dynamic";

function parseSeenIds(searchParams: URLSearchParams): string[] {
  const rawValues = [
    ...searchParams.getAll("seen"),
    ...searchParams.getAll("exclude"),
  ];
  const ids = new Set<string>();
  for (const val of rawValues) {
    for (const part of val.split(",")) {
      const cleaned = part.trim();
      if (cleaned.length > 0 && cleaned.length <= 120) {
        ids.add(cleaned);
      }
    }
  }
  return Array.from(ids);
}

function parseRelaxMode(raw: string | null): DrawRelaxationMode {
  if (raw === "all_open_rooms" || raw === "seen") {
    return raw;
  }
  return "none";
}

/**
 * GET /api/draw
 * - 열린 전시실 AND 14일 이내 현장 확인 완료 AND GenRank excluded_entities 미포함 AND 기감상 ID 제외
 * - 이름·설명·원본 사진은 절대 반환하지 않고 실루엣·전시실 라벨·측정 주·원문 링크만 반환한다.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const room = searchParams.get("room") ?? searchParams.get("gallery");
  const inviteId = searchParams.get("invite");
  const seenIds = parseSeenIds(searchParams);
  const relax = parseRelaxMode(searchParams.get("relax"));
  const seed = searchParams.get("seed");

  const result = await drawOneArtifactHybrid({
    room,
    inviteId,
    seenIds,
    relax,
    seed,
  });

  const syncMeta = toPublicSyncMetaSummary(result.evidence.genrank_meta);
  const safePayload = {
    ...result,
    evidence: {
      ...result.evidence,
      genrank_meta: {
        ...result.evidence.genrank_meta,
        // /api/draw 응답에서는 스포일러 가능성 있는 엔티티명 목록을 비운다
        live_mentioned_canonicals: [],
      },
    },
    sync_meta: syncMeta,
  };

  if (!result.ok) {
    const status = result.code === "SNAPSHOT_UNAVAILABLE" ? 503 : 404;
    return NextResponse.json(safePayload, {
      status,
      headers: { "Cache-Control": "no-store" },
    });
  }

  return NextResponse.json(safePayload, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
