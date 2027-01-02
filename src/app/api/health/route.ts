import { NextResponse } from "next/server";
import { GENRANK_ATTRIBUTION } from "@/lib/attribution";
import {
  GENRANK_LIVE_DEFAULTS,
  toPublicSyncMetaSummary,
} from "@/lib/server/genrank-live";
import { getWeeklyGapReportHybrid } from "@/lib/server/snapshot-store";

export const dynamic = "force-dynamic";

/**
 * 서버 상태 및 GenRank 연동 모드 확인 엔드포인트
 * - API 키·시크릿·유물 스포일러는 절대 응답에 포함하지 않는다.
 */
export async function GET() {
  const report = await getWeeklyGapReportHybrid("latest");
  const primaryMeta =
    report.status === "ok" ? report.data.museums[0]?.genrank_meta ?? null : null;
  const dataMeta = report.status === "ok" ? report.data.data_meta : null;

  return NextResponse.json(
    {
      ok: true,
      service: "one-artifact",
      attribution: GENRANK_ATTRIBUTION.footerLabel,
      api_domain: GENRANK_LIVE_DEFAULTS.apiDomain,
      api_endpoints: GENRANK_LIVE_DEFAULTS.apiPaths,
      data_meta: dataMeta,
      sync_meta: primaryMeta ? toPublicSyncMetaSummary(primaryMeta) : null,
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    }
  );
}
