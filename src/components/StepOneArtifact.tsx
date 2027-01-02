"use client";

/**
 * ① 오늘의 한 점 화면 (Apple HIG Progressive Disclosure · 전시실 미니멀리즘)
 * - 캡슐형 가로 스크롤 전시실 필터 + 선형 SVG 아이콘
 * - 실루엣 스테이지: 단일 표면 카드(--bg-surface + 1px 헤어라인) + 미세 radial 명도 분리
 * - 버튼 3단계 위계: Primary(찾았어요) / Secondary(지금 여기서 1분 해 보기) / Text(힌트·없어요)
 * - 유물명·공식 설명·원본 사진은 절대 노출하지 않는다(스포일러 방지).
 */

import { motion } from "motion/react";
import type { DrawSuccessPayload } from "@/lib/server/snapshot-store";
import {
  IconCeladonVase,
  IconClock,
  IconHelpCircle,
  IconLightbulb,
  IconMapPin,
  IconMuseum,
  IconPorcelainJar,
  IconScanCheck,
  IconSearch,
} from "./MuseumIcons";

export type RoomFilterValue = "all" | "청자실" | "분청사기·백자실";

interface StepOneArtifactProps {
  artifact: DrawSuccessPayload;
  selectedRoom: RoomFilterValue;
  hintLevel: 0 | 1 | 2;
  noticeMessage: string | null;
  onChangeRoom: (room: RoomFilterValue) => void;
  onOpenHintDialog: () => void;
  onFound: () => void;
  onOpenMissingDialog: () => void;
  onOpenOneMinuteTrial: () => void;
}

const ROOM_OPTIONS: Array<{ value: RoomFilterValue; label: string }> = [
  { value: "all", label: "열린 전시실 전체" },
  { value: "청자실", label: "청자실" },
  { value: "분청사기·백자실", label: "분청사기·백자실" },
];

function RoomIcon({ room }: { room: RoomFilterValue }) {
  if (room === "청자실") return <IconCeladonVase size={15} />;
  if (room === "분청사기·백자실") return <IconPorcelainJar size={15} />;
  return <IconMuseum size={15} />;
}

export function StepOneArtifact({
  artifact,
  selectedRoom,
  hintLevel,
  noticeMessage,
  onChangeRoom,
  onOpenHintDialog,
  onFound,
  onOpenMissingDialog,
  onOpenOneMinuteTrial,
}: StepOneArtifactProps) {
  const roomLocationLabel = artifact.room_label
    .replace(/\s*·\s*지금 열림\s*$/, "")
    .trim();

  return (
    <motion.section
      key={artifact.artifact_id}
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22, ease: "easeOut" }}
      className="screen-content discover-grid"
      aria-labelledby="step-one-heading"
    >
      <div className="discover-header">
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
                <RoomIcon room={opt.value} />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </nav>

        <header className="headline-block discover-headline-block">
          <span className="mission-pill">오늘의 탐색 미션</span>
          <h1 id="step-one-heading" className="headline">
            AI가 말하지 않은
            <br />
            한 점입니다
          </h1>
          <p className="discover-subcopy">
            열린 전시실의 AI 미언급 유물을 그림자로 찾아, 휴대폰을 엎고 바라봅니다.
          </p>
        </header>
      </div>

      <div className="silhouette-stage discover-stage">
        <img
          src={artifact.silhouette_url}
          alt="오늘 찾아볼 유물의 실루엣"
          width={184}
          height={184}
          className="silhouette-img"
        />
        <div className="stage-caption">
          <p className="caption-main">
            <IconSearch size={16} className="stage-caption-icon" />
            <span>이 그림자를 찾아보세요</span>
          </p>
          <p className="stage-status-line">
            <IconMapPin size={14} className="stage-pin-icon" />
            <span className="status-label-open">지금 열림</span>
            <span className="status-sep" aria-hidden="true">
              ·
            </span>
            <span className="stage-room-text">{roomLocationLabel}</span>
          </p>
        </div>
      </div>

      <div className="discover-actions">
        {noticeMessage ? (
          <p className="inline-notice" role="status" aria-live="polite">
            {noticeMessage}
          </p>
        ) : null}

        <div className="action-stack">
          <button type="button" className="btn-primary" onClick={onFound}>
            <IconScanCheck size={18} />
            <span>찾았어요</span>
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={onOpenOneMinuteTrial}
          >
            <IconClock size={17} />
            <span>지금 여기서 1분 해 보기</span>
          </button>
        </div>

        <div className="discovery-utility-row">
          <button type="button" className="text-btn" onClick={onOpenHintDialog}>
            <IconLightbulb size={15} />
            <span>
              {hintLevel === 0 ? "힌트 보기 (시대 · 위치)" : `힌트 다시 보기 (${hintLevel}단계)`}
            </span>
          </button>
          <button
            type="button"
            className="text-btn text-btn-muted"
            onClick={onOpenMissingDialog}
          >
            <IconHelpCircle size={15} />
            <span>전시실에 없어요</span>
          </button>
        </div>
      </div>
    </motion.section>
  );
}
