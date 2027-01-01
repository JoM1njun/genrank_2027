import { NextRequest, NextResponse } from "next/server";
import { toPublicSyncMetaSummary } from "@/lib/server/genrank-live";
import { getWeeklyGapReportHybrid } from "@/lib/server/snapshot-store";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ week: string }>;
}

/**
 * GET /api/gaps/[week]
 * - 주별 'AI가 부른 유물 vs 닫힌 전시실 안내 여부' 빈틈 스냅샷을 반환한다.
 * - week 파라미터는 YYYY-MM-DD 또는 latest/current를 지원한다.
 */
export async function GET(_request: NextRequest, context: RouteContext) {
  const { week } = await context.params;
  const decodedWeek = decodeURIComponent(week).trim();
  const report = await getWeeklyGapReportHybrid(decodedWeek);

  if (report.status === "invalid_week") {
    return NextResponse.json(
      {
        ok: false,
        code: "INVALID_WEEK_FORMAT",
        message: report.message,
        available_weeks: report.available_weeks,
      },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (report.status === "not_found") {
    return NextResponse.json(
      {
        ok: false,
        code: "WEEK_NOT_FOUND",
        message: report.message,
        available_weeks: report.available_weeks,
      },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  const primaryMeta = report.data.museums[0]?.genrank_meta;
  return NextResponse.json(
    {
      ...report.data,
      sync_meta: primaryMeta ? toPublicSyncMetaSummary(primaryMeta) : null,
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      },
    }
  );
}
