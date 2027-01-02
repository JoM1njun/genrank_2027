"use client";

/**
 * 힌트 단계 공개 Dialog (Radix UI Dialog 프리미티브)
 * - Progressive Disclosure: 1단계 '시대'를 먼저 보여주고, 사용자가 요청할 때만 2단계 '위치' 공개
 * - 유물명·공식 설명·원본 사진은 절대 노출하지 않는다.
 */

import * as Dialog from "@radix-ui/react-dialog";
import { motion } from "motion/react";
import { IconLightbulb } from "./MuseumIcons";

interface HintDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  era: string;
  location: string | null;
  hintLevel: 0 | 1 | 2;
  onRevealLocation: () => void;
}

export function HintDialog({
  open,
  onOpenChange,
  era,
  location,
  hintLevel,
  onRevealLocation,
}: HintDialogProps) {
  const showLocation = hintLevel >= 2 && Boolean(location);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="sheet-content" aria-describedby="hint-dialog-desc">
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="dialog-inner"
          >
            <div className="sheet-handle" aria-hidden="true" />
            <div className="top-bar">
              <Dialog.Title className="step-label">그림자 찾기 힌트</Dialog.Title>
              <Dialog.Close asChild>
                <button type="button" className="subtle-link">
                  닫기
                </button>
              </Dialog.Close>
            </div>

            <Dialog.Description id="hint-dialog-desc" className="state-desc">
              유물 이름과 설명은 뒤집은 뒤에 열립니다. 막히면 시대부터 위치 순서로 확인해 보세요.
            </Dialog.Description>

            <div className="hint-card" aria-live="polite">
              <div className="hint-step-row">
                <span className="hint-step-label">1단계 · 시대</span>
                <span className="hint-step-value">{era}</span>
              </div>

              {showLocation ? (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                  className="hint-step-row"
                >
                  <span className="hint-step-label">2단계 · 전시실 위치</span>
                  <span className="hint-step-value">{location}</span>
                </motion.div>
              ) : null}
            </div>

            <div className="action-stack">
              {!showLocation && location ? (
                <button type="button" className="btn-primary" onClick={onRevealLocation}>
                  <IconLightbulb size={16} />
                  <span>2단계 위치 힌트 더 보기</span>
                </button>
              ) : null}
              <Dialog.Close asChild>
                <button type="button" className="btn-secondary">
                  전시실로 돌아가기
                </button>
              </Dialog.Close>
            </div>
          </motion.div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
