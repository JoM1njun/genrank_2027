"use client";

/**
 * 하나만 보고 나오기 — 모바일 3단계 통합 오케스트레이터
 * ① 오늘의 한 점 -> ② 엎어 두기 -> ③ 열리는 이야기
 */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  formatGazingDuration,
  useFaceDownTimer,
} from "@/hooks/useFaceDownTimer";
import { GENRANK_ATTRIBUTION } from "@/lib/attribution";
import type {
  ArtifactRevealPayload,
  DrawRelaxationMode,
  DrawRelaxationOption,
  DrawShortagePayload,
  DrawSuccessPayload,
  MissingReportResult,
} from "@/lib/server/snapshot-store";
import { AttributionFooter } from "./AttributionFooter";
import { OneMinuteTrialDialog } from "./OneMinuteTrialDialog";
import {
  ApiErrorNotice,
  EmptyCandidateNotice,
  SlowLoadingNotice,
} from "./StatusFeedback";
import { StepFaceDown } from "./StepFaceDown";
import { type RoomFilterValue, StepOneArtifact } from "./StepOneArtifact";
import { StepRevealStory } from "./StepRevealStory";

type ExperienceStep = "discover" | "facedown" | "reveal";

const SEEN_STORAGE_KEY = "one-artifact:seen:v1";
const SLOW_THRESHOLD_MS = 1400;

function readSeenIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SEEN_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === "string")
      : [];
  } catch {
    return [];
  }
}

function addSeenId(id: string): string[] {
  const next = Array.from(new Set([...readSeenIds(), id]));
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  return next;
}

interface OneArtifactExperienceProps {
  initialDraw: DrawSuccessPayload | DrawShortagePayload;
  initialInviteId?: string | null;
}

export function OneArtifactExperience({
  initialDraw,
  initialInviteId = null,
}: OneArtifactExperienceProps) {
  const [step, setStep] = useState<ExperienceStep>("discover");
  const [selectedRoom, setSelectedRoom] = useState<RoomFilterValue>("all");
  const [hintLevel, setHintLevel] = useState<0 | 1 | 2>(0);

  const [drawData, setDrawData] = useState<DrawSuccessPayload | null>(
    initialDraw.ok ? initialDraw : null
  );
  const [shortageData, setShortageData] = useState<DrawShortagePayload | null>(
    initialDraw.ok ? null : initialDraw
  );
  const [drawLoading, setDrawLoading] = useState(false);
  const [drawSlow, setDrawSlow] = useState(false);
  const [drawError, setDrawError] = useState<string | null>(null);
  const [missingSubmitting, setMissingSubmitting] = useState(false);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(
    initialInviteId && initialDraw.ok ? "친구가 건넨 그림자입니다. 전시실에서 찾아보세요." : null
  );

  const [revealData, setRevealData] = useState<ArtifactRevealPayload | null>(null);
  const [revealLoading, setRevealLoading] = useState(false);
  const [revealSlow, setRevealSlow] = useState(false);
  const [revealError, setRevealError] = useState<string | null>(null);

  const [trialOpen, setTrialOpen] = useState(false);
  const [overrideDuration, setOverrideDuration] = useState<{
    totalMs: number;
    includedScreenOff: boolean;
  } | null>(null);

  const slowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearSlowTimer = () => {
    if (slowTimerRef.current !== null) {
      clearTimeout(slowTimerRef.current);
      slowTimerRef.current = null;
    }
  };

  const fetchReveal = useCallback(async (artifactId: string) => {
    setRevealLoading(true);
    setRevealSlow(false);
    setRevealError(null);
    clearSlowTimer();
    slowTimerRef.current = setTimeout(() => setRevealSlow(true), SLOW_THRESHOLD_MS);

    try {
      const res = await fetch(`/api/artifacts/${encodeURIComponent(artifactId)}/reveal`, {
        cache: "no-store",
      });
      const json = (await res.json()) as ArtifactRevealPayload | { ok: false; message?: string };
      if (!res.ok || !("ok" in json) || !json.ok) {
        const msg =
          "message" in json && typeof json.message === "string"
            ? json.message
            : "소장품 정보를 불러오지 못했습니다.";
        setRevealError(msg);
        setRevealData(null);
      } else {
        setRevealData(json);
        addSeenId(artifactId);
      }
    } catch {
      setRevealError("네트워크 연결이 원활하지 않아 소장품 정보를 열지 못했습니다.");
      setRevealData(null);
    } finally {
      clearSlowTimer();
      setRevealLoading(false);
      setRevealSlow(false);
    }
  }, []);

  const timer = useFaceDownTimer({
    artifactId: drawData?.artifact_id ?? null,
    active: step === "facedown" && Boolean(drawData),
    onFlipUpComplete: (res) => {
      setOverrideDuration({
        totalMs: res.totalMs,
        includedScreenOff: res.includedScreenOff,
      });
      setStep("reveal");
      if (drawData) {
        void fetchReveal(drawData.artifact_id);
      }
    },
  });

  const fetchDraw = useCallback(
    async (opts?: { room?: RoomFilterValue; relax?: DrawRelaxationMode; customSeen?: string[] }) => {
      const room = opts?.room ?? selectedRoom;
      const relax = opts?.relax ?? "none";
      const seen = opts?.customSeen ?? readSeenIds();

      setDrawLoading(true);
      setDrawSlow(false);
      setDrawError(null);
      setNoticeMessage(null);
      setHintLevel(0);
      setRevealData(null);
      setOverrideDuration(null);
      clearSlowTimer();
      slowTimerRef.current = setTimeout(() => setDrawSlow(true), SLOW_THRESHOLD_MS);

      try {
        const params = new URLSearchParams();
        if (room !== "all") params.set("room", room);
        if (relax !== "none") params.set("relax", relax);
        if (seen.length > 0 && relax !== "seen") {
          params.set("seen", seen.join(","));
        }

        const res = await fetch(`/api/draw?${params.toString()}`, {
          cache: "no-store",
        });
        const json = (await res.json()) as DrawSuccessPayload | DrawShortagePayload;

        if (json.ok) {
          setDrawData(json);
          setShortageData(null);
          setStep("discover");
        } else {
          setDrawData(null);
          setShortageData(json);
          setStep("discover");
        }
      } catch {
        setDrawError("전시실 후보를 불러오는 중 연결이 끊어졌습니다. 잠시 후 다시 시도해 주세요.");
      } finally {
        clearSlowTimer();
        setDrawLoading(false);
        setDrawSlow(false);
      }
    },
    [selectedRoom]
  );

  useEffect(() => {
    return () => clearSlowTimer();
  }, []);

  const handleChangeRoom = (room: RoomFilterValue) => {
    setSelectedRoom(room);
    void fetchDraw({ room, relax: "none" });
  };

  const handleFound = async () => {
    await timer.requestSensorPermission();
    timer.prepareResume();
    setStep("facedown");
  };

  const handleMissing = async () => {
    if (!drawData || missingSubmitting) return;
    setMissingSubmitting(true);
    setDrawError(null);

    try {
      const seen = readSeenIds();
      const res = await fetch(
        `/api/artifacts/${encodeURIComponent(drawData.artifact_id)}/missing`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            room: selectedRoom === "all" ? undefined : selectedRoom,
            seen,
          }),
        }
      );
      const json = (await res.json()) as MissingReportResult | { ok: false; message?: string };

      if (!res.ok || !json.ok) {
        setDrawError(
          "message" in json && typeof json.message === "string"
            ? json.message
            : "대체 유물을 가져오지 못했습니다."
        );
      } else if (json.replacement) {
        setDrawData(json.replacement);
        setShortageData(null);
        setHintLevel(0);
        setNoticeMessage("확인 대상으로 기록하고 다른 한 점을 새로 골랐습니다.");
      } else if (json.replacement_shortage) {
        setDrawData(null);
        setShortageData(json.replacement_shortage);
      }
    } catch {
      setDrawError("신고 처리 중 연결 오류가 발생했습니다. 다시 시도해 주세요.");
    } finally {
      setMissingSubmitting(false);
    }
  };

  const handleSelectRelaxation = (mode: DrawRelaxationOption["mode"]) => {
    if (mode === "one_minute_trial") {
      setTrialOpen(true);
      return;
    }
    if (mode === "all_open_rooms") {
      setSelectedRoom("all");
      void fetchDraw({ room: "all", relax: "all_open_rooms" });
      return;
    }
    if (mode === "seen") {
      void fetchDraw({ room: selectedRoom, relax: "seen", customSeen: [] });
    }
  };

  const handleCompleteTrial = (res: { totalMs: number; includedScreenOff: boolean }) => {
    setOverrideDuration(res);
    setStep("reveal");
    if (drawData) {
      void fetchReveal(drawData.artifact_id);
    }
  };

  const handleResumeFaceDown = async () => {
    await timer.requestSensorPermission();
    timer.prepareResume();
    setStep("facedown");
  };

  const handleDrawNext = () => {
    const nextSeen = drawData ? addSeenId(drawData.artifact_id) : readSeenIds();
    timer.resetForArtifact(false);
    void fetchDraw({ room: selectedRoom, relax: "none", customSeen: nextSeen });
  };

  const activeWeekStart =
    revealData?.week_start ??
    drawData?.week_start ??
    shortageData?.week_start ??
    GENRANK_ATTRIBUTION.baselineWeekStart;
  const activeSourceUrl =
    revealData?.source_question_url ??
    drawData?.source_question_url ??
    shortageData?.source_question_url;

  const displayDuration = overrideDuration
    ? formatGazingDuration(overrideDuration.totalMs, overrideDuration.includedScreenOff)
    : timer.formattedDuration;
  const displayScreenOff = overrideDuration
    ? overrideDuration.includedScreenOff
    : timer.includedScreenOff;

  return (
    <main className={step === "facedown" ? "shell shell-facedown" : "shell"}>
      <div className="shell-body">
        {drawLoading ? (
          <SlowLoadingNotice isSlow={drawSlow} />
        ) : drawError ? (
          <ApiErrorNotice
            message={drawError}
            onRetry={() => void fetchDraw()}
            secondaryAction={
              drawData
                ? {
                    label: "지금 여기서 1분 해 보기",
                    onClick: () => setTrialOpen(true),
                  }
                : undefined
            }
          />
        ) : step === "discover" ? (
          drawData ? (
            <StepOneArtifact
              artifact={drawData}
              selectedRoom={selectedRoom}
              hintLevel={hintLevel}
              missingSubmitting={missingSubmitting}
              noticeMessage={noticeMessage}
              onChangeRoom={handleChangeRoom}
              onAdvanceHint={() => setHintLevel((prev) => (prev < 2 ? ((prev + 1) as 1 | 2) : 2))}
              onFound={() => void handleFound()}
              onMissing={() => void handleMissing()}
              onOpenOneMinuteTrial={() => setTrialOpen(true)}
            />
          ) : shortageData ? (
            <EmptyCandidateNotice
              message={shortageData.message}
              relaxationOptions={shortageData.relaxation_options}
              onSelectRelaxation={handleSelectRelaxation}
            />
          ) : (
            <ApiErrorNotice
              message="전시실 후보를 찾을 수 없습니다."
              onRetry={() => void fetchDraw()}
            />
          )
        ) : step === "facedown" ? (
          <StepFaceDown
            phase={timer.phase}
            permission={timer.permission}
            sensorAvailable={timer.sensorAvailable}
            confirmProgressMs={timer.confirmProgressMs}
            accumulatedMs={timer.accumulatedMs}
            formattedDuration={timer.formattedDuration}
            onToggleManual={timer.toggleManualFaceDown}
            onBackToSilhouette={() => setStep("discover")}
          />
        ) : (
          <StepRevealStory
            artifactId={drawData?.artifact_id ?? ""}
            revealData={revealData}
            loading={revealLoading}
            isSlow={revealSlow}
            errorMessage={revealError}
            formattedDuration={displayDuration}
            includedScreenOff={displayScreenOff}
            onRetryReveal={() => {
              if (drawData) void fetchReveal(drawData.artifact_id);
            }}
            onResumeFaceDown={() => void handleResumeFaceDown()}
            onDrawNext={handleDrawNext}
          />
        )}
      </div>

      <AttributionFooter
        weekStart={activeWeekStart}
        sourceQuestionUrl={activeSourceUrl}
      />

      <OneMinuteTrialDialog
        open={trialOpen}
        artifact={drawData}
        onOpenChange={setTrialOpen}
        onCompleteTrial={handleCompleteTrial}
      />
    </main>
  );
}
