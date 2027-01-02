"use client";

/**
 * 박물관 밖 1분 체험 모달 (Radix UI Dialog 프리미티브)
 * - 심사위원·박물관 밖 방문자도 즉시 엎어 두기(모바일 기울기 / PC Space 키·버튼)를 체험하고
 *   뒤집으면 바로 ③ 열리는 이야기로 이어지도록 연결한다.
 * - 심사·데모 가시성을 위해 명시적 버튼 클릭 시에만 현재 유물의 '분석 완료 예시(4중 교차 검증 결과)'를
 *   온디맨드(/api/artifacts/[id]/reveal)로 조회해 스포일러 원칙(첫 HTML 미노출)과 즉시 검증을 모두 만족한다.
 */

import * as Dialog from "@radix-ui/react-dialog";
import { motion } from "motion/react";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  formatGazingDuration,
  useFaceDownTimer,
} from "@/hooks/useFaceDownTimer";
import type {
  ArtifactRevealPayload,
  DrawSuccessPayload,
} from "@/lib/server/snapshot-store";
import { IconClock, IconScanCheck, IconSearch } from "./MuseumIcons";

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
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewData, setPreviewData] = useState<ArtifactRevealPayload | null>(null);

  const trialTimer = useFaceDownTimer({
    artifactId: artifact ? `trial-${artifact.artifact_id}` : null,
    active: open && Boolean(artifact) && !previewOpen,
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
      setPreviewOpen(false);
      setPreviewError(null);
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

  useEffect(() => {
    setPreviewData(null);
    setPreviewOpen(false);
    setPreviewError(null);
  }, [artifact?.artifact_id]);

  const handleStartTrial = async () => {
    await trialTimer.requestSensorPermission();
    trialTimer.toggleManualFaceDown();
  };

  const handleToggleAnalysisPreview = async () => {
    if (!artifact) return;
    if (previewOpen) {
      setPreviewOpen(false);
      return;
    }
    setPreviewOpen(true);
    if (previewData && previewData.artifact_id === artifact.artifact_id) {
      return;
    }
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      const res = await fetch(
        `/api/artifacts/${encodeURIComponent(artifact.artifact_id)}/reveal`,
        { cache: "no-store" }
      );
      const json = (await res.json()) as ArtifactRevealPayload | { ok: false; message?: string };
      if (!res.ok || !("ok" in json) || !json.ok) {
        setPreviewError("예시 소장품 정보를 불러오지 못했습니다.");
      } else {
        setPreviewData(json);
      }
    } catch {
      setPreviewError("네트워크 연결을 확인한 뒤 다시 시도해 주세요.");
    } finally {
      setPreviewLoading(false);
    }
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
            <div className="sheet-handle" aria-hidden="true" />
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
                {isFaceDown ? <IconScanCheck size={17} /> : <IconClock size={17} />}
                <span>
                  {isFaceDown ? "뒤집고 이야기 열기 (Space)" : "엎어 두기 시작 (Space)"}
                </span>
              </button>

              {artifact ? (
                <button
                  type="button"
                  className="text-btn"
                  aria-expanded={previewOpen}
                  onClick={() => void handleToggleAnalysisPreview()}
                >
                  <IconSearch size={15} />
                  <span>
                    {previewOpen
                      ? "분석 완료 예시 닫기"
                      : "심사·데모용 분석 완료 예시 바로 보기"}
                  </span>
                </button>
              ) : null}
            </div>

            {previewOpen && artifact ? (
              <div className="trial-preview-card" role="region" aria-label="분석 완료 예시">
                {previewLoading ? (
                  <p className="gap-item-note">교차 검증 완료 예시를 불러오는 중입니다...</p>
                ) : previewError ? (
                  <p className="gap-item-note">{previewError}</p>
                ) : previewData ? (
                  <>
                    <div className="gap-list-row">
                      <span className="gap-item-name">{previewData.title}</span>
                      <span className="meta-badge-pill">4중 검증 통과</span>
                    </div>
                    <p className="gap-item-note num-tabular">
                      {previewData.museum_name} · {previewData.room_label} · {previewData.era}
                    </p>
                    <ul className="trial-preview-checks num-tabular">
                      <li>
                        GenRank 측정 주 {artifact.evidence.week_start} AI 언급{" "}
                        {artifact.evidence.cross_analysis.ai_mentioned_total}종 미포함 확인
                      </li>
                      <li>
                        닫힌 전시실 {artifact.evidence.cross_analysis.closed_galleries_active_count}곳
                        제외 · 열린 전시실({artifact.gallery_name}) 확인
                      </li>
                      <li>14일 이내 현장 전시 확인 및 박물관 공식 원문 연결 완료</li>
                    </ul>
                    <div className="reveal-links-row">
                      <Link
                        href={`/artifact/${encodeURIComponent(previewData.artifact_id)}`}
                        className="official-link"
                        onClick={() => onOpenChange(false)}
                      >
                        유물 고유 상세 보기
                      </Link>
                      <a
                        href={previewData.official_page_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="official-link official-link-secondary"
                      >
                        공식 소장품 원문
                      </a>
                    </div>
                  </>
                ) : null}
              </div>
            ) : null}
          </motion.div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
