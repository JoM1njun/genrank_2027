"use client";

/**
 * ③ 열리는 이야기 화면
 * - Compact(<768px): 단일 컬럼 세로 흐름
 * - Regular(>=768px, 태블릿·데스크톱): 2단(좌: 감상 시간·공식 소장품 정보, 우: 한 줄 기록·공유/다음 액션)
 */

import Link from "next/link";
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import type { ArtifactRevealPayload } from "@/lib/server/snapshot-store";
import { ApiErrorNotice, SlowLoadingNotice } from "./StatusFeedback";
import { LocalCollectionSummary } from "./LocalCollectionSummary";

export interface LocalReflectionNote {
  artifact_id: string;
  title: string;
  note: string;
  duration_label: string;
  saved_at: string;
}

const NOTES_STORAGE_KEY = "one-artifact:notes:v1";

function loadSavedNotes(): LocalReflectionNote[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(NOTES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalReflectionNote[]) : [];
  } catch {
    return [];
  }
}

function saveNoteToStorage(entry: LocalReflectionNote): LocalReflectionNote[] {
  const existing = loadSavedNotes().filter((item) => item.artifact_id !== entry.artifact_id);
  const next = [entry, ...existing].slice(0, 50);
  try {
    window.localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

interface StepRevealStoryProps {
  artifactId: string;
  revealData: ArtifactRevealPayload | null;
  loading: boolean;
  isSlow: boolean;
  errorMessage: string | null;
  formattedDuration: string;
  includedScreenOff: boolean;
  weekStart: string;
  totalEligibleCount: number;
  nextRefreshDate: string;
  daysUntilNextRefresh: number;
  onRetryReveal: () => void;
  onOpenShareSheet: () => void;
  onDrawNext: () => void;
}

export function StepRevealStory({
  artifactId,
  revealData,
  loading,
  isSlow,
  errorMessage,
  formattedDuration,
  includedScreenOff,
  weekStart,
  totalEligibleCount,
  nextRefreshDate,
  daysUntilNextRefresh,
  onRetryReveal,
  onOpenShareSheet,
  onDrawNext,
}: StepRevealStoryProps) {
  const [noteInput, setNoteInput] = useState("");
  const [savedNotes, setSavedNotes] = useState<LocalReflectionNote[]>([]);
  const [noteSavedToast, setNoteSavedToast] = useState<string | null>(null);

  useEffect(() => {
    const notes = loadSavedNotes();
    setSavedNotes(notes);
    const current = notes.find((n) => n.artifact_id === artifactId);
    setNoteInput(current?.note ?? "");
    setNoteSavedToast(null);
  }, [artifactId]);

  const handleSaveNote = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = noteInput.trim();
    if (!trimmed) return;
    const nextList = saveNoteToStorage({
      artifact_id: artifactId,
      title: revealData?.title ?? "오늘의 한 점",
      note: trimmed,
      duration_label: formattedDuration,
      saved_at: new Date().toISOString().slice(0, 10),
    });
    setSavedNotes(nextList);
    setNoteSavedToast("이 기기에 한 줄 기록을 저장했습니다.");
  };

  if (loading) {
    return (
      <section className="screen-content">
        <SlowLoadingNotice
          label="소장품 이야기를 열고 있습니다"
          isSlow={isSlow}
          onCancelRetry={onRetryReveal}
          onAlternateRoom={onDrawNext}
        />
      </section>
    );
  }

  if (errorMessage || !revealData) {
    return (
      <section className="screen-content">
        <ApiErrorNotice
          message={errorMessage ?? "소장품 정보를 불러오지 못했습니다."}
          onRetry={onRetryReveal}
          secondaryAction={{
            label: "다른 열린 유물 뽑기",
            onClick: onDrawNext,
          }}
          gapReportHref={`/gap/nmk/${encodeURIComponent(weekStart)}`}
        />
      </section>
    );
  }

  const metaLine = [revealData.era, revealData.dimensions, revealData.material]
    .filter((v) => v && v.trim().length > 0 && v !== "공식 API 동기화 대기")
    .join(" · ");

  return (
    <motion.section
      key={`reveal-${revealData.artifact_id}`}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.26, ease: "easeOut" }}
      className="screen-content reveal-grid"
      aria-labelledby="step-reveal-heading"
    >
      <div className="reveal-primary-col">
        <header className="headline-block">
          <motion.h1
            id="step-reveal-heading"
            className="headline num-tabular"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.28, ease: "easeOut" }}
          >
            {formattedDuration}
            <br />
            바라보셨어요
          </motion.h1>
          {includedScreenOff ? (
            <p className="caption-sub">
              화면이 꺼진 구간이 포함되어 다시 연 시각까지 이어 계산했습니다.
            </p>
          ) : null}
        </header>

        <article className="artifact-reveal-block">
          <div className="reveal-header-row">
            {revealData.image_url && revealData.free_use_verified ? (
              <div className="reveal-thumb-frame">
                <img
                  src={revealData.image_url}
                  alt={revealData.title}
                  width={68}
                  height={68}
                  className="reveal-thumb"
                />
              </div>
            ) : revealData.silhouette_url ? (
              <div className="reveal-thumb-frame">
                <img
                  src={revealData.silhouette_url}
                  alt={`${revealData.title} 실루엣`}
                  width={68}
                  height={68}
                  className="reveal-thumb reveal-thumb-silhouette"
                />
              </div>
            ) : null}

            <div className="reveal-meta">
              <h2 className="artifact-title">{revealData.title}</h2>
              <p className="artifact-submeta">{metaLine || revealData.era}</p>
              <p className="artifact-room">
                {revealData.museum_name} · {revealData.room_label}
              </p>
            </div>
          </div>

          <div className="reveal-description">
            {revealData.description_available ? (
              <p>{revealData.description}</p>
            ) : (
              <p className="description-notice">{revealData.description_notice}</p>
            )}
            {revealData.image_license_note ? (
              <p className="license-note">{revealData.image_license_note}</p>
            ) : null}
            <div className="reveal-links-row">
              <a
                href={revealData.official_page_url}
                target="_blank"
                rel="noopener noreferrer"
                className="official-link"
              >
                박물관 소장품 원문 페이지 보기
              </a>
              <Link
                href={`/artifact/${encodeURIComponent(revealData.artifact_id)}`}
                className="official-link official-link-secondary"
              >
                유물 고유 상세 페이지 보기
              </Link>
            </div>
          </div>
        </article>
      </div>

      <div className="reveal-secondary-col">
        <form className="reflection-form" onSubmit={handleSaveNote}>
          <label htmlFor="reflection-input" className="reflection-label">
            가장 오래 본 곳은 어디였나요?
          </label>
          <div className="reflection-row">
            <input
              id="reflection-input"
              type="text"
              maxLength={120}
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="한 줄로 남기기 (이 기기에만 저장)"
              className="reflection-input"
            />
            <button type="submit" className="btn-inline" disabled={!noteInput.trim()}>
              저장
            </button>
          </div>
          {noteSavedToast ? (
            <p className="inline-notice" role="status" aria-live="polite">
              {noteSavedToast}
            </p>
          ) : null}
        </form>

        <div className="action-stack">
          <button type="button" className="btn-primary" onClick={onOpenShareSheet}>
            다음 사람에게 건네기
          </button>
          <button type="button" className="btn-secondary" onClick={onDrawNext}>
            다른 한 점 찾아보기
          </button>
        </div>

        <LocalCollectionSummary
          weekStart={weekStart}
          totalEligibleCount={totalEligibleCount}
          nextRefreshDate={nextRefreshDate}
          daysUntilNextRefresh={daysUntilNextRefresh}
          refreshKey={savedNotes.length}
          hideNotesToggle
        />

        {savedNotes.length > 0 ? (
          <section className="saved-notes-section" aria-label="이 기기에 모인 한 줄 기록">
            <h3 className="saved-notes-heading num-tabular">
              모이는 한 줄 기록 ({savedNotes.length})
            </h3>
            <ul className="saved-notes-list">
              {savedNotes.slice(0, 5).map((item) => (
                <li key={`${item.artifact_id}-${item.saved_at}`} className="saved-note-item">
                  <p className="saved-note-text">{item.note}</p>
                  <p className="saved-note-meta num-tabular">
                    {item.title} · {item.duration_label} · {item.saved_at}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </motion.section>
  );
}
