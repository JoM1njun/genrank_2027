"use client";

/**
 * ③ 열리는 이야기 화면
 * - 누적 감상 시간 (화면 꺼짐 구간 포함 시 '약' 표기)
 * - 박물관 공식 유물 정보(이름·시대·크기·재질·공식 설명·원문 링크)
 * - 로컬 한 줄 감상 저장 (localStorage)
 * - 그림자 초대 링크 복사 ('다음 사람에게 건네기')
 */

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import type { ArtifactRevealPayload } from "@/lib/server/snapshot-store";
import { ApiErrorNotice, SlowLoadingNotice } from "./StatusFeedback";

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
  onRetryReveal: () => void;
  onResumeFaceDown: () => void;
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
  onRetryReveal,
  onResumeFaceDown,
  onDrawNext,
}: StepRevealStoryProps) {
  const [noteInput, setNoteInput] = useState("");
  const [savedNotes, setSavedNotes] = useState<LocalReflectionNote[]>([]);
  const [noteSavedToast, setNoteSavedToast] = useState<string | null>(null);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  useEffect(() => {
    const notes = loadSavedNotes();
    setSavedNotes(notes);
    const current = notes.find((n) => n.artifact_id === artifactId);
    setNoteInput(current?.note ?? "");
    setNoteSavedToast(null);
    setShareFeedback(null);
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

  const handleCopyInviteLink = async () => {
    if (typeof window === "undefined") return;
    const inviteUrl = `${window.location.origin}/?invite=${encodeURIComponent(artifactId)}`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(inviteUrl);
      } else {
        const temp = document.createElement("textarea");
        temp.value = inviteUrl;
        temp.setAttribute("readonly", "");
        temp.style.position = "fixed";
        temp.style.opacity = "0";
        document.body.appendChild(temp);
        temp.select();
        document.execCommand("copy");
        document.body.removeChild(temp);
      }
      setShareFeedback("그림자 초대 링크를 복사했습니다. 친구에게는 유물 이름 없이 그림자만 열립니다.");
    } catch {
      setShareFeedback(`복사에 실패했습니다. 아래 주소를 직접 복사해 주세요: ${inviteUrl}`);
    }
  };

  if (loading) {
    return (
      <section className="screen-content">
        <div className="top-bar">
          <span className="step-label">열리는 이야기</span>
        </div>
        <SlowLoadingNotice label="소장품 이야기를 열고 있습니다" isSlow={isSlow} />
      </section>
    );
  }

  if (errorMessage || !revealData) {
    return (
      <section className="screen-content">
        <div className="top-bar">
          <span className="step-label">열리는 이야기</span>
        </div>
        <ApiErrorNotice
          message={errorMessage ?? "소장품 정보를 불러오지 못했습니다."}
          onRetry={onRetryReveal}
          secondaryAction={{
            label: "다른 한 점 뽑기",
            onClick: onDrawNext,
          }}
        />
      </section>
    );
  }

  const metaLine = [revealData.era, revealData.dimensions, revealData.material]
    .filter((v) => v && v.trim().length > 0 && v !== "공식 API 동기화 대기")
    .join(" · ");

  return (
    <motion.section
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.32, ease: "easeOut" }}
      className="screen-content"
      aria-labelledby="step-reveal-heading"
    >
      <div className="top-bar">
        <span className="step-label">열리는 이야기</span>
        <button type="button" className="subtle-link" onClick={onResumeFaceDown}>
          다시 엎어 이어서 보기
        </button>
      </div>

      <header className="headline-block">
        <h1 id="step-reveal-heading" className="headline">
          {formattedDuration}
          <br />
          바라보셨어요
        </h1>
        {includedScreenOff ? (
          <p className="caption-sub">
            화면이 꺼진 구간이 포함되어 다시 연 시각까지 이어 계산했습니다.
          </p>
        ) : null}
      </header>

      <article className="artifact-reveal-block">
        <div className="reveal-header-row">
          {revealData.image_url && revealData.free_use_verified ? (
            <img
              src={revealData.image_url}
              alt={revealData.title}
              width={88}
              height={88}
              className="reveal-thumb"
            />
          ) : revealData.silhouette_url ? (
            <img
              src={revealData.silhouette_url}
              alt={`${revealData.title} 실루엣`}
              width={88}
              height={88}
              className="reveal-thumb reveal-thumb-silhouette"
            />
          ) : null}

          <div className="reveal-meta">
            <h2 className="artifact-title">{revealData.title}</h2>
            <p className="artifact-submeta">{metaLine || revealData.era}</p>
            <p className="artifact-room">{revealData.museum_name} · {revealData.room_label}</p>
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
          <a
            href={revealData.official_page_url}
            target="_blank"
            rel="noopener noreferrer"
            className="official-link"
          >
            박물관 소장품 원문 페이지 보기
          </a>
        </div>
      </article>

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
        <button type="button" className="btn-primary" onClick={handleCopyInviteLink}>
          다음 사람에게 건네기
        </button>
        {shareFeedback ? (
          <p className="inline-notice" role="status" aria-live="polite">
            {shareFeedback}
          </p>
        ) : null}
        <button type="button" className="btn-secondary" onClick={onDrawNext}>
          다른 한 점 찾아보기
        </button>
      </div>

      {savedNotes.length > 0 ? (
        <section className="saved-notes-section" aria-label="이 기기에 모인 한 줄 기록">
          <h3 className="saved-notes-heading">모이는 한 줄 기록 ({savedNotes.length})</h3>
          <ul className="saved-notes-list">
            {savedNotes.slice(0, 5).map((item) => (
              <li key={`${item.artifact_id}-${item.saved_at}`} className="saved-note-item">
                <p className="saved-note-text">{item.note}</p>
                <p className="saved-note-meta">
                  {item.title} · {item.duration_label} · {item.saved_at}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </motion.section>
  );
}
