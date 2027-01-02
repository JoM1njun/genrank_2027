"use client";

/**
 * 그림자 초대 공유 시트 (Radix UI Dialog 프리미티브)
 * - 친구에게는 유물 이름과 설명 없이 그림자(실루엣)만 열리는 초대 링크를 복사/공유한다.
 */

import * as Dialog from "@radix-ui/react-dialog";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { IconCopy, IconShare } from "./MuseumIcons";

interface ShareSheetDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  artifactId: string;
  roomLabel: string;
  silhouetteUrl: string | null;
}

export function ShareSheetDialog({
  open,
  onOpenChange,
  artifactId,
  roomLabel,
  silhouetteUrl,
}: ShareSheetDialogProps) {
  const [inviteUrl, setInviteUrl] = useState("");
  const [copyNotice, setCopyNotice] = useState<string | null>(null);
  const [canNativeShare, setCanNativeShare] = useState(false);

  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    setInviteUrl(`${window.location.origin}/?invite=${encodeURIComponent(artifactId)}`);
    setCopyNotice(null);
    setCanNativeShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
  }, [open, artifactId]);

  const handleCopy = async () => {
    if (!inviteUrl) return;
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
      setCopyNotice("그림자 초대 링크를 복사했습니다.");
    } catch {
      setCopyNotice("자동 복사에 실패했습니다. 위 링크를 길게 눌러 복사해 주세요.");
    }
  };

  const handleNativeShare = async () => {
    if (!inviteUrl || typeof navigator === "undefined" || !navigator.share) return;
    try {
      await navigator.share({
        title: "하나만 보고 나오기 — 그림자 초대",
        text: "AI가 말하지 않은 한 점의 그림자만 보냅니다. 전시실에서 직접 찾아보세요.",
        url: inviteUrl,
      });
      setCopyNotice("초대 링크를 공유했습니다.");
    } catch {
      // 사용자가 공유 시트를 닫은 경우 조용히 무시
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="sheet-content" aria-describedby="share-sheet-desc">
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="dialog-inner"
          >
            <div className="sheet-handle" aria-hidden="true" />
            <div className="top-bar">
              <Dialog.Title className="step-label">다음 사람에게 건네기</Dialog.Title>
              <Dialog.Close asChild>
                <button type="button" className="subtle-link">
                  닫기
                </button>
              </Dialog.Close>
            </div>

            <Dialog.Description id="share-sheet-desc" className="state-desc">
              받는 사람에게는 유물 이름과 설명이 숨겨진 그림자만 열립니다.
            </Dialog.Description>

            <div className="share-preview-box">
              {silhouetteUrl ? (
                <div className="reveal-thumb-frame">
                  <img
                    src={silhouetteUrl}
                    alt="공유될 유물 실루엣 미리보기"
                    width={64}
                    height={64}
                    className="reveal-thumb reveal-thumb-silhouette"
                  />
                </div>
              ) : null}
              <div className="reveal-meta">
                <p className="caption-main">이 그림자를 찾아보세요</p>
                <p className="artifact-submeta">{roomLabel} · 이름 비공개</p>
              </div>
            </div>

            {inviteUrl ? <p className="share-url-box">{inviteUrl}</p> : null}

            {copyNotice ? (
              <p className="inline-notice" role="status" aria-live="polite">
                {copyNotice}
              </p>
            ) : null}

            <div className="action-stack">
              <button type="button" className="btn-primary" onClick={() => void handleCopy()}>
                <IconCopy size={16} />
                <span>그림자 초대 링크 복사</span>
              </button>
              {canNativeShare ? (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => void handleNativeShare()}
                >
                  <IconShare size={16} />
                  <span>기기 공유 시트로 보내기</span>
                </button>
              ) : null}
            </div>
          </motion.div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
