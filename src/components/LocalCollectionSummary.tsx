"use client";

import { useEffect, useState } from "react";

const SEEN_STORAGE_KEY = "one-artifact:seen:v1";
const SEEN_LOG_STORAGE_KEY = "one-artifact:seen-log:v1";
const NOTES_STORAGE_KEY = "one-artifact:notes:v1";

interface SeenLogItem {
  artifact_id: string;
  week_start: string;
  seen_at: string;
}

interface StoredNoteItem {
  artifact_id: string;
  title: string;
  note: string;
  duration_label: string;
  saved_at: string;
}

export function recordArtifactSeenForWeek(artifactId: string, weekStart: string): void {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(SEEN_LOG_STORAGE_KEY);
    const parsed: SeenLogItem[] = raw ? (JSON.parse(raw) as SeenLogItem[]) : [];
    const safeList = Array.isArray(parsed) ? parsed : [];
    const filtered = safeList.filter(
      (item) => !(item.artifact_id === artifactId && item.week_start === weekStart)
    );
    const next: SeenLogItem[] = [
      {
        artifact_id: artifactId,
        week_start: weekStart,
        seen_at: new Date().toISOString().slice(0, 10),
      },
      ...filtered,
    ].slice(0, 120);
    window.localStorage.setItem(SEEN_LOG_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}

interface LocalCollectionSummaryProps {
  weekStart: string;
  totalEligibleCount: number;
  nextRefreshDate: string;
  daysUntilNextRefresh: number;
  refreshKey?: number;
  hideNotesToggle?: boolean;
}

/**
 * 재방문 리텐션 블록 (로컬 컬렉션 요약 + 다음 측정 주 업데이트 D-day 예고)
 * - SSR 시에는 0 기준으로 렌더링하고 마운트 후 localStorage를 읽어 hydration mismatch를 방지한다.
 */
export function LocalCollectionSummary({
  weekStart,
  totalEligibleCount,
  nextRefreshDate,
  daysUntilNextRefresh,
  refreshKey = 0,
  hideNotesToggle = false,
}: LocalCollectionSummaryProps) {
  const [totalSeenCount, setTotalSeenCount] = useState(0);
  const [thisWeekCount, setThisWeekCount] = useState(0);
  const [notes, setNotes] = useState<StoredNoteItem[]>([]);
  const [showNotes, setShowNotes] = useState(false);

  useEffect(() => {
    try {
      const seenRaw = window.localStorage.getItem(SEEN_STORAGE_KEY);
      const seenIds: string[] = seenRaw ? (JSON.parse(seenRaw) as string[]) : [];
      const uniqueSeen = Array.isArray(seenIds)
        ? Array.from(new Set(seenIds.filter((v) => typeof v === "string")))
        : [];
      setTotalSeenCount(uniqueSeen.length);

      const logRaw = window.localStorage.getItem(SEEN_LOG_STORAGE_KEY);
      const logList: SeenLogItem[] = logRaw ? (JSON.parse(logRaw) as SeenLogItem[]) : [];
      const weekCount = Array.isArray(logList)
        ? logList.filter((item) => item.week_start === weekStart).length
        : 0;
      setThisWeekCount(weekCount);

      const notesRaw = window.localStorage.getItem(NOTES_STORAGE_KEY);
      const parsedNotes: StoredNoteItem[] = notesRaw
        ? (JSON.parse(notesRaw) as StoredNoteItem[])
        : [];
      setNotes(Array.isArray(parsedNotes) ? parsedNotes : []);
    } catch {
      // ignore storage errors
    }
  }, [weekStart, refreshKey]);

  const progressPercent =
    totalEligibleCount > 0
      ? Math.min(100, Math.round((totalSeenCount / totalEligibleCount) * 100))
      : 0;
  const dDayLabel = daysUntilNextRefresh <= 0 ? "오늘 갱신" : `D-${daysUntilNextRefresh}`;

  return (
    <section className="collection-block" aria-labelledby="collection-summary-heading">
      <div className="collection-header">
        <h2 id="collection-summary-heading" className="evidence-heading">
          내가 본 한 점 컬렉션 · 다음 측정 주 예고
        </h2>
        <span className="meta-badge-pill num-tabular">
          다음 갱신 {nextRefreshDate} ({dDayLabel})
        </span>
      </div>

      <div className="collection-stats-row num-tabular">
        <span>이번 주 감상 {thisWeekCount}점</span>
        <span aria-hidden="true">·</span>
        <span>
          누적 {totalSeenCount} / {totalEligibleCount}점 ({progressPercent}%)
        </span>
        <span aria-hidden="true">·</span>
        <span>한 줄 기록 {notes.length}건</span>
      </div>

      <div
        className="collection-progress-track"
        role="progressbar"
        aria-label="열린 전시실 미언급 유물 감상 진행률"
        aria-valuenow={progressPercent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="collection-progress-fill"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      <p className="evidence-meta-line">
        매주 월요일({nextRefreshDate}) GenRank AI 답변을 다시 대조해 새로 빠진 유물과 휴실
        변동을 반영합니다. 감상 기록은 이 기기에만 저장됩니다.
      </p>

      {!hideNotesToggle && notes.length > 0 ? (
        <div className="collection-notes-wrap">
          <button
            type="button"
            className="text-btn"
            aria-expanded={showNotes}
            onClick={() => setShowNotes((prev) => !prev)}
          >
            {showNotes ? "저장된 한 줄 기록 접기" : `내 한 줄 기록 보기 (${notes.length}건)`}
          </button>
          {showNotes ? (
            <ul className="saved-notes-list">
              {notes.slice(0, 4).map((item) => (
                <li key={`${item.artifact_id}-${item.saved_at}`} className="saved-note-item">
                  <p className="saved-note-text">{item.note}</p>
                  <p className="saved-note-meta num-tabular">
                    {item.title} · {item.duration_label} · {item.saved_at}
                  </p>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
