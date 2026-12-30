"use client";

/**
 * ① 오늘의 한 점 화면 (Apple HIG Progressive Disclosure 준수)
 * - Compact(<768px): 단일 컬럼 세로 스택 (탭/제목 -> 그림자 -> 액션/힌트) — 한 화면 밀도 유지
 * - Compact Height(<=740px, iPhone SE 등): clamp() 기반 밀도 축소로 모든 CTA가 끼지 않게 배치
 * - Regular(>=768px, 태블릿·데스크톱): 2단(좌: 그림자·위치 정보, 우: 탭·제목·액션·힌트) 적응형 그리드
 * - 데이터 교차 분석 근거는 /gap/[museum]/[week] 및 /gaps/[week]로,
 *   로컬 컬렉션·다음 갱신 예고는 ③ 열리는 이야기로 이관해 홈을 가볍게 유지한다.
 * - 유물명·공식 설명·원본 사진은 절대 노출하지 않는다(스포일러 방지).
 */

import { motion } from "motion/react";
import type { DrawSuccessPayload } from "@/lib/server/snapshot-store";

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
  const { evidence } = artifact;
  const openGalleryNames = evidence.open_galleries
    .map((g) => g.gallery_name)
    .join("·");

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
      <p className="sr-only">
        설치와 로그인 없이 GenRank AI 추천 답변에서 빠진 국립중앙박물관 열린 전시실(
        {openGalleryNames}) 유물 한 점을 그림자로 찾아 휴대폰을 엎어 둔 채 바라보는 모바일
        웹앱입니다. 측정 주 {evidence.week_start} 기준 닫힌 전시실{" "}
        {evidence.closed_galleries_excluded_count}곳을 제외하고 AI 미언급 후보{" "}
        {evidence.ai_unmentioned_candidates_count}점 중 한 점을 안내합니다.
      </p>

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
          <p className="caption-main">이 그림자를 찾아보세요</p>
          <p className="caption-sub">{artifact.room_label}</p>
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
            찾았어요
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={onOpenOneMinuteTrial}
          >
            지금 여기서 1분 해 보기
          </button>
        </div>

        <div className="discovery-utility-row">
          <button type="button" className="text-btn" onClick={onOpenHintDialog}>
            {hintLevel === 0 ? "힌트 보기 (시대 · 위치)" : `힌트 다시 보기 (${hintLevel}단계)`}
          </button>
          <button
            type="button"
            className="text-btn text-btn-muted"
            onClick={onOpenMissingDialog}
          >
            전시실에 없어요
          </button>
        </div>
      </div>
    </motion.section>
  );
}
