"use client";

/**
 * '없어요' 확인 및 즉시 교체 모달 (Radix UI Dialog 프리미티브)
 * - 오작동을 방지하고, 확인 시 서버 needs_check 큐에 기록한 뒤 대체 유물 1점을 즉시 추첨한다.
 */

import * as Dialog from "@radix-ui/react-dialog";
import { motion } from "motion/react";
import { IconArrowRight } from "./MuseumIcons";

interface MissingConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  roomLabel: string;
  submitting: boolean;
  onConfirmMissing: () => void;
}

export function MissingConfirmDialog({
  open,
  onOpenChange,
  roomLabel,
  submitting,
  onConfirmMissing,
}: MissingConfirmDialogProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-content" aria-describedby="missing-dialog-desc">
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="dialog-inner"
          >
            <div className="top-bar">
              <Dialog.Title className="step-label">전시실에 없나요?</Dialog.Title>
              <Dialog.Close asChild>
                <button type="button" className="subtle-link" disabled={submitting}>
                  닫기
                </button>
              </Dialog.Close>
            </div>

            <Dialog.Description id="missing-dialog-desc" className="state-desc">
              {roomLabel}에서 유물이 교체되었거나 보이지 않으면 확인 대상으로 기록하고, 지금
              열려 있는 전시실의 다른 한 점을 바로 골라 드립니다.
            </Dialog.Description>

            <div className="action-stack">
              <button
                type="button"
                className="btn-primary"
                disabled={submitting}
                onClick={onConfirmMissing}
              >
                <IconArrowRight size={16} />
                <span>
                  {submitting ? "다른 한 점을 고르는 중..." : "확인 대상으로 기록하고 교체하기"}
                </span>
              </button>
              <Dialog.Close asChild>
                <button type="button" className="btn-secondary" disabled={submitting}>
                  조금 더 찾아보기
                </button>
              </Dialog.Close>
            </div>
          </motion.div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
