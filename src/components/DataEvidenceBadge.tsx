import type { GenRankSyncMetadata } from "@/lib/server/genrank-live";

interface DataEvidenceBadgeProps {
  meta: GenRankSyncMetadata;
}

/**
 * ISO 타임스탬프를 KST 기준 YYYY-MM-DD HH:mm으로 결정론적으로 포맷한다.
 * (서버/클라이언트 로케일 차이에 의한 hydration mismatch 방지)
 */
function formatSyncTimestampKst(iso: string): string {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) {
    return iso.slice(0, 16).replace("T", " ");
  }
  const kst = new Date(parsed + 9 * 60 * 60 * 1000);
  const yyyy = kst.getUTCFullYear();
  const mm = String(kst.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(kst.getUTCDate()).padStart(2, "0");
  const hh = String(kst.getUTCHours()).padStart(2, "0");
  const mi = String(kst.getUTCMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${mi} KST`;
}

/**
 * GenRank.com API 하이브리드 연결 증빙 배지 (스포일러·API 키 노출 0건)
 */
export function DataEvidenceBadge({ meta }: DataEvidenceBadgeProps) {
  const dDayLabel =
    meta.days_until_next_refresh <= 0
      ? "오늘 갱신"
      : `D-${meta.days_until_next_refresh}`;

  return (
    <div className="meta-badge-strip" aria-label="GenRank 데이터 동기화 근거">
      <span
        className={
          meta.source_mode === "live-api"
            ? "meta-badge-pill meta-badge-live"
            : "meta-badge-pill"
        }
      >
        {meta.source_mode_label}
      </span>
      <span className="meta-badge-pill num-tabular">측정 주 {meta.week_start}</span>
      <span className="meta-badge-pill num-tabular">
        확인 질문 {meta.total_questions_count}건
      </span>
      <span className="meta-badge-pill num-tabular">
        AI 언급 유물 {meta.mentioned_artifacts_count}종
      </span>
      <span className="meta-badge-pill num-tabular">
        동기화 {formatSyncTimestampKst(meta.last_synced_at)}
      </span>
      <span className="meta-badge-pill num-tabular">
        다음 갱신 {meta.next_refresh_date} ({dDayLabel})
      </span>
    </div>
  );
}
