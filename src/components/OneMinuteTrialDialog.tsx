"use client";

/**
 * 박물관 밖 1분 체험 모달 (Radix UI Dialog 프리미티브)
 * - 심사위원·박물관 밖 방문자도 즉시 엎어 두기(모바일 기울기 / PC Space 키·버튼)를 체험하고
 *   뒤집으면 바로 ③ 열리는 이야기로 이어지도록 연결한다.
 */

import * as Dialog from "@radix-ui/react-dialog";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import {
  formatGazingDuration,
  useFaceDownTimer,
} from "@/hooks/useFaceDownTimer";
import type { DrawSuccessPayload } from "@/lib/server/snapshot-store";

interface OneMinuteTrialDialogProps {
  open: boolean;
  artifact: DrawSuccessPayload | null;
  onOpenChange: (open: boolean) => void;
  onCompleteTrial: (result: { totalMs: number; includedScreenOff: boolean }) => void;
}

export function OneMinuteTrialDialog({
  open,
  artifact,
  onOpenChange,
  onCompleteTrial,
}: OneMinuteTrialDialogProps) {
  const [liveElapsedMs, setLiveElapsedMs] = useState(0);

  const trialTimer = useFaceDownTimer({
    artifactId: artifact ? `trial-${artifact.artifact_id}` : null,
    active: open && Boolean(artifact),
    onFlipUpComplete: (res) => {
      onOpenChange(false);
      onCompleteTrial({
        totalMs: res.totalMs,
        includedScreenOff: res.includedScreenOff,
      });
    },
  });

  useEffect(() => {
    if (!open) {
      setLiveElapsedMs(0);
      return;
    }
    if (trialTimer.faceDownStartedAt === null) {
      setLiveElapsedMs(trialTimer.accumulatedMs);
      return;
    }
    const tick = setInterval(() => {
      if (trialTimer.faceDownStartedAt !== null) {
        setLiveElapsedMs(
          trialTimer.accumulatedMs + Math.max(0, Date.now() - trialTimer.faceDownStartedAt)
        );
      }
    }, 250);
    return () => clearInterval(tick);
  }, [open, trialTimer.accumulatedMs, trialTimer.faceDownStartedAt]);

  const handleStartTrial = async () => {
    await trialTimer.requestSensorPermission();
    trialTimer.toggleManualFaceDown();
  };

  const isFaceDown = trialTimer.phase === "face_down";

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="sheet-content" aria-describedby="trial-dialog-desc">
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="dialog-inner"
          >
            <div className="top-bar">
              <Dialog.Title className="step-label">지금 여기서 1분 해 보기</Dialog.Title>
              <Dialog.Close asChild>
                <button type="button" className="subtle-link">
                  닫기
                </button>
              </Dialog.Close>
            </div>

            <Dialog.Description id="trial-dialog-desc" className="state-desc">
              박물관 밖에서도 이 유물의 윤곽을 바라보며 엎어 두기를 바로 체험할 수 있습니다.
              모바일에서는 휴대폰을 엎고, PC에서는 스페이스바 또는 아래 버튼을 누르세요.
            </Dialog.Description>

            {artifact ? (
              <div className="trial-stage">
                <img
                  src={artifact.silhouette_url}
                  alt="1분 체험용 유물 실루엣"
                  width={160}
                  height={160}
                  className={isFaceDown ? "silhouette-img silhouette-dim" : "silhouette-img"}
                />
                <p className="caption-sub num-tabular">
                  {isFaceDown
                    ? `1분 체험 진행 중 · ${formatGazingDuration(liveElapsedMs, false)}`
                    : `${artifact.room_label} · 권장 1분 (언제든 뒤집을 수 있음)`}
                </p>
              </div>
            ) : null}

            <div className="action-stack">
              <button
                type="button"
                className={isFaceDown ? "btn-primary" : "btn-secondary"}
                onClick={() => void handleStartTrial()}
              >
                {isFaceDown ? "뒤집고 이야기 열기 (Space)" : "엎어 두기 시작 (Space)"}
              </button>
            </div>
          </motion.div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
