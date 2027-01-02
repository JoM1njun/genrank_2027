import type {
  GenRankSyncMetadata,
  ResponseDataMeta,
} from "@/lib/server/genrank-live";

interface DataEvidenceBadgeProps {
  meta: GenRankSyncMetadata;
  dataMeta?: ResponseDataMeta;
}

/**
 * ISO 타임스탬프를 KST 기준 MM-DD HH:mm으로 결정론적으로 포맷한다.
 * (서버/클라이언트 로케일 차이에 의한 hydration mismatch 방지)
 */
function formatSyncTimestampCompactKst(iso: string): string {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) {
    return iso.slice(5, 16).replace("T", " ");
  }
  const kst = new Date(parsed + 9 * 60 * 60 * 1000);
  const mm = String(kst.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(kst.getUTCDate()).padStart(2, "0");
  const hh = String(kst.getUTCHours()).padStart(2, "0");
  const mi = String(kst.getUTCMinutes()).padStart(2, "0");
  return `${mm}-${dd} ${hh}:${mi} KST`;
}

/**
 * GenRank.com API 하이브리드 연결 증빙 컴팩트 메타 스트립 (스포일러·API 키 노출 0건)
 */
export function DataEvidenceBadge({ meta, dataMeta }: DataEvidenceBadgeProps) {
  const dDayLabel =
    meta.days_until_next_refresh <= 0
      ? "오늘 갱신"
      : `D-${meta.days_until_next_refresh}`;
  const isLive = meta.source_mode === "live-api";
  const cacheLabel = dataMeta?.cache_source_label ?? meta.cache_source_label;
  const queriedAt = dataMeta?.queried_at ?? meta.queried_at;
  const measuredWeek = dataMeta?.measured_week ?? meta.week_start;

  return (
    <div className="meta-evidence-strip" aria-label="GenRank 데이터 동기화 및 조회 근거">
      <span className={isLive ? "status-pill status-pill-open" : "status-pill status-pill-neutral"}>
        <span
          className={isLive ? "status-dot status-dot-open" : "status-dot status-dot-neutral"}
          aria-hidden="true"
        />
        {cacheLabel}
      </span>
      <span className="meta-evidence-item num-tabular">측정 주 {measuredWeek}</span>
      <span className="meta-evidence-sep" aria-hidden="true">
        ·
      </span>
      <span className="meta-evidence-item num-tabular">
        조회 {formatSyncTimestampCompactKst(queriedAt)}
      </span>
      <span className="meta-evidence-sep" aria-hidden="true">
        ·
      </span>
      <span className="meta-evidence-item num-tabular">
        질문 {meta.total_questions_count}건 · AI {meta.mentioned_artifacts_count}종
      </span>
      <span className="meta-evidence-sep" aria-hidden="true">
        ·
      </span>
      <span className="meta-evidence-item num-tabular">
        스냅샷 {formatSyncTimestampCompactKst(meta.last_synced_at)} · 다음 갱신 {dDayLabel}
      </span>
    </div>
  );
}
