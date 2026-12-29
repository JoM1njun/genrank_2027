"use client";

/**
 * ② 엎어 두기 화면
 * - 다크 전시실 배경 + 최소 안내("화면을 아래로", "충분히 봤다 싶을 때 뒤집으세요")
 * - 진동/알림음 절대 미사용
 * - 진열장/난간 거치 금지 관람 예절 안내
 * - 데스크톱·심사위원 체험용 스페이스바 및 버튼 폴백 제공
 */

import { motion } from "motion/react";
import {
  FACE_DOWN_CONFIRM_MS,
  type FaceDownPhase,
  type SensorPermissionState,
} from "@/hooks/useFaceDownTimer";

interface StepFaceDownProps {
  phase: FaceDownPhase;
  permission: SensorPermissionState;
  sensorAvailable: boolean;
  confirmProgressMs: number;
  accumulatedMs: number;
  formattedDuration: string;
  onToggleManual: () => void;
  onBackToSilhouette: () => void;
}

export function StepFaceDown({
  phase,
  permission,
  sensorAvailable,
  confirmProgressMs,
  accumulatedMs,
  formattedDuration,
  onToggleManual,
  onBackToSilhouette,
}: StepFaceDownProps) {
  const isFaceDown = phase === "face_down";
  const isPending = phase === "pending_2s";
  const progressPercent = Math.min(100, Math.round((confirmProgressMs / FACE_DOWN_CONFIRM_MS) * 100));

  let statusCopy = "화면을 바닥으로 2초간 엎어 두면 조용히 시간이 흐릅니다.";
  if (isPending) {
    statusCopy = `엎은 자세 확인 중 (${Math.max(1, Math.ceil((FACE_DOWN_CONFIRM_MS - confirmProgressMs) / 1000))}초)`;
  } else if (isFaceDown) {
    statusCopy = "시간이 흐르고 있습니다. 충분히 바라본 뒤 뒤집으세요.";
  } else if (permission === "denied") {
    statusCopy = "센서 권한이 허용되지 않아 아래 버튼 또는 스페이스바로 엎기·뒤집기를 진행할 수 있습니다.";
  } else if (!sensorAvailable) {
    statusCopy = "휴대폰을 엎거나, PC에서는 스페이스바·아래 버튼으로 엎어 둘 수 있습니다.";
  }

  return (
    <motion.section
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      className={isFaceDown ? "screen-content facedown-active" : "screen-content"}
      aria-labelledby="step-facedown-heading"
    >
      <div className="top-bar">
        <span className="step-label">엎어 두기</span>
        <button type="button" className="subtle-link" onClick={onBackToSilhouette}>
          그림자 다시 보기
        </button>
      </div>

      <div className="facedown-stage">
        <svg
          width="88"
          height="132"
          viewBox="0 0 88 132"
          fill="none"
          aria-hidden="true"
          className="phone-outline"
        >
          <rect
            x="10"
            y="8"
            width="68"
            height="116"
            rx="12"
            stroke="currentColor"
            strokeWidth="1.5"
            opacity={isFaceDown ? 0.35 : 0.72}
          />
          <rect
            x="33"
            y="18"
            width="22"
            height="4"
            rx="2"
            fill="currentColor"
            opacity={isFaceDown ? 0.25 : 0.55}
          />
          <circle
            cx="44"
            cy="38"
            r="5"
            stroke="currentColor"
            strokeWidth="1.4"
            opacity={isFaceDown ? 0.25 : 0.55}
          />
        </svg>

        <div className="facedown-copy">
          <h1 id="step-facedown-heading" className="headline-center">
            {isFaceDown ? "바라보는 중입니다" : "화면을 아래로"}
          </h1>
          <p className="caption-sub-center">
            충분히 봤다 싶을 때 뒤집으세요
          </p>
        </div>

        {isPending ? (
          <div className="confirm-track" role="progressbar" aria-valuenow={progressPercent} aria-valuemin={0} aria-valuemax={100}>
            <div className="confirm-fill" style={{ width: `${progressPercent}%` }} />
          </div>
        ) : null}

        <p className="sensor-status" role="status" aria-live="polite">
          {statusCopy}
        </p>

        {accumulatedMs > 0 && !isFaceDown ? (
          <p className="resume-note">
            지금까지 {formattedDuration} 바라보셨습니다. 다시 엎으면 이어서 셉니다.
          </p>
        ) : null}
      </div>

      <div className="facedown-footer-actions">
        <p className="etiquette-note">
          진열장이나 난간에 휴대폰을 올리지 말고 손에 엎어 들거나 의자에 두세요. 알림음과 진동은 울리지 않습니다.
        </p>

        <div className="action-stack">
          <button
            type="button"
            className={isFaceDown ? "btn-primary" : "btn-secondary"}
            onClick={onToggleManual}
          >
            {isFaceDown ? "뒤집어서 이야기 열기 (Space)" : "여기서 엎어 두기 시작 (Space)"}
          </button>
        </div>
      </div>
    </motion.section>
  );
}
