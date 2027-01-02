"use client";

import { useId, useState } from "react";
import type {
  GenRankSyncMetadata,
  ResponseDataMeta,
} from "@/lib/server/genrank-live";
import { IconChevronDown } from "./MuseumIcons";

interface DataEvidenceBadgeProps {
  meta: GenRankSyncMetadata;
  dataMeta?: ResponseDataMeta;
}

/**
 * ISO 타임스탬프를 KST 기준 YYYY-MM-DD HH:mm KST로 결정론적으로 포맷한다.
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
 * GenRank.com 데이터 동기화·스냅샷 메타 스트립 (기본 접힘 disclosure 적용)
 * - 기본 상태: 연동 모드와 측정 주(YYYY-MM-DD) 한 줄만 컴팩트 표시
 * - 토글 펼침 시: 마지막 정상 스냅샷 시각, 조회 시각, 캐시/폴백 여부, 질문·AI 건수, 다음 월요일 갱신 표시
 */
export function DataEvidenceBadge({ meta, dataMeta }: DataEvidenceBadgeProps) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();

  const dDayLabel =
    meta.days_until_next_refresh <= 0
      ? "오늘 갱신"
      : `D-${meta.days_until_next_refresh}`;
  const isLive = meta.source_mode === "live-api";
  const cacheLabel = dataMeta?.cache_source_label ?? meta.cache_source_label;
  const queriedAt = dataMeta?.queried_at ?? meta.queried_at;
  const measuredWeek = dataMeta?.measured_week ?? meta.week_start;

  return (
    <div className="meta-evidence-wrap" aria-label="GenRank 데이터 동기화 및 스냅샷 정보">
      <div className="meta-evidence-strip">
        <span className={isLive ? "status-pill status-pill-open" : "status-pill status-pill-neutral"}>
          <span
            className={isLive ? "status-dot status-dot-open" : "status-dot status-dot-neutral"}
            aria-hidden="true"
          />
          {cacheLabel}
        </span>
        <span className="meta-evidence-item num-tabular">측정 주 {measuredWeek}</span>
        <button
          type="button"
          className="status-banner-toggle"
          aria-expanded={expanded}
          aria-controls={detailsId}
          onClick={() => setExpanded((prev) => !prev)}
        >
          <span>{expanded ? "상세 접기" : "스냅샷 상세"}</span>
          <IconChevronDown
            size={14}
            className={
              expanded
                ? "disclosure-chevron disclosure-chevron-open"
                : "disclosure-chevron"
            }
          />
        </button>
      </div>

      {expanded ? (
        <dl id={detailsId} className="status-banner-details num-tabular">
          <div className="status-banner-detail-item">
            <dt className="status-banner-detail-label">마지막 정상 스냅샷</dt>
            <dd className="status-banner-detail-value">
              {formatSyncTimestampKst(meta.last_synced_at)}
            </dd>
          </div>
          <div className="status-banner-detail-item">
            <dt className="status-banner-detail-label">서버 조회 시각</dt>
            <dd className="status-banner-detail-value">
              {formatSyncTimestampKst(queriedAt)}
            </dd>
          </div>
          <div className="status-banner-detail-item">
            <dt className="status-banner-detail-label">집계·갱신 주기</dt>
            <dd className="status-banner-detail-value">
              질문 {meta.total_questions_count}건 · AI {meta.mentioned_artifacts_count}종 · 다음
              월요일 갱신 {dDayLabel}
            </dd>
          </div>
        </dl>
      ) : null}
    </div>
  );
}
