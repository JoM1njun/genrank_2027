"use client";

/**
 * ① 오늘의 한 점 화면
 * - 유물 실루엣(그림자)만 표시 (이름·설명·원본 사진 절대 비공개)
 * - 단계적 힌트 공개 (시대 -> 위치)
 * - '찾았어요', '없어요', '지금 여기서 1분 해 보기'
 */

import { motion } from "motion/react";
import Link from "next/link";
import type { DrawSuccessPayload } from "@/lib/server/snapshot-store";

export type RoomFilterValue = "all" | "청자실" | "분청사기·백자실";

interface StepOneArtifactProps {
  artifact: DrawSuccessPayload;
  selectedRoom: RoomFilterValue;
  hintLevel: 0 | 1 | 2;
  missingSubmitting: boolean;
  noticeMessage: string | null;
  onChangeRoom: (room: RoomFilterValue) => void;
  onAdvanceHint: () => void;
  onFound: () => void;
  onMissing: () => void;
  onOpenOneMinuteTrial: () => void;
}

const ROOM_OPTIONS: Array<{ value: RoomFilterValue; label: string }> = [
  { value: "all", label: "열린 전시실 전체" },
  { value: "청자실", label: "청자실" },
  { value: "분청사기·백자실", label: "분청사기·백자실" },
];

export function StepOneArtifact({
  artifact,
  selectedRoom,
  hintLevel,
  missingSubmitting,
  noticeMessage,
  onChangeRoom,
  onAdvanceHint,
  onFound,
  onMissing,
  onOpenOneMinuteTrial,
}: StepOneArtifactProps) {
  return (
    <motion.section
      key={artifact.artifact_id}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.28, ease: "easeOut" }}
      className="screen-content"
      aria-labelledby="step-one-heading"
    >
      <div className="top-bar">
        <span className="step-label">오늘의 한 점</span>
        <Link href={`/gap/nmk/${artifact.week_start}`} className="subtle-link">
          이번 주 빈틈
        </Link>
      </div>

      <nav className="room-tabs" aria-label="열린 전시실 선택">
        {ROOM_OPTIONS.map((opt) => {
          const isActive = selectedRoom === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              className={isActive ? "room-tab room-tab-active" : "room-tab"}
              aria-pressed={isActive}
              onClick={() => onChangeRoom(opt.value)}
            >
              {opt.label}
            </button>
          );
        })}
      </nav>

      <header className="headline-block">
        <h1 id="step-one-heading" className="headline">
          AI가 말하지 않은
          <br />
          한 점입니다
        </h1>
      </header>

      <div className="silhouette-stage">
        <img
          src={artifact.silhouette_url}
          alt="오늘 찾아볼 유물의 실루엣"
          width={240}
          height={240}
          className="silhouette-img"
        />
        <div className="stage-caption">
          <p className="caption-main">이 그림자를 찾아보세요</p>
          <p className="caption-sub">{artifact.room_label}</p>
        </div>
      </div>

      <div className="hint-area" aria-live="polite">
        {hintLevel >= 1 ? (
          <p className="hint-line">
            <span className="hint-key">시대</span>
            <span>{artifact.hints.era}</span>
          </p>
        ) : null}
        {hintLevel >= 2 && artifact.hints.location ? (
          <p className="hint-line">
            <span className="hint-key">위치</span>
            <span>{artifact.hints.location}</span>
          </p>
        ) : null}

        {hintLevel < 2 ? (
          <button
            type="button"
            className="text-btn"
            onClick={onAdvanceHint}
          >
            {hintLevel === 0 ? "막히면 힌트 보기 (시대)" : "위치 힌트 한 단계 더 보기"}
          </button>
        ) : null}
      </div>

      {noticeMessage ? (
        <p className="inline-notice" role="status" aria-live="polite">
          {noticeMessage}
        </p>
      ) : null}

      <div className="action-stack">
        <button type="button" className="btn-primary" onClick={onFound}>
          찾았어요
        </button>
        <button
          type="button"
          className="btn-secondary"
          onClick={onOpenOneMinuteTrial}
        >
          지금 여기서 1분 해 보기
        </button>
        <div className="quiet-row">
          <button
            type="button"
            className="text-btn text-btn-muted"
            disabled={missingSubmitting}
            onClick={onMissing}
          >
            {missingSubmitting ? "다른 한 점을 고르는 중..." : "전시실에 없어요 · 다른 유물 받기"}
          </button>
        </div>
      </div>
    </motion.section>
  );
}
