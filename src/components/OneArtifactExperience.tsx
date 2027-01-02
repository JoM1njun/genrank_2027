"use client";

/**
 * 하나만 보고 나오기 — 모바일 3단계 통합 오케스트레이터 (DESIGN.md 준수)
 * - Controls vs Content 분리: 상단 스티키 블러 헤더 + 하단 블러 출처 바
 * - motion AnimatePresence로 3단계(오늘의 한 점 -> 엎어 두기 -> 열리는 이야기) 절제된 전환
 * - Radix UI Dialog 4종(힌트 단계, '없어요' 확인, 1분 체험, 공유 시트) 통합 제어
 * - 느린 응답·API 오류·타임아웃 시 비차단 상태 배너와 재시도/1분 체험 폴백 제공
 */

import { AnimatePresence } from "motion/react";
import Link from "next/link";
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
import { DataStateNotice } from "./DataStateNotice";
import { HintDialog } from "./HintDialog";
import { recordArtifactSeenForWeek } from "./LocalCollectionSummary";
import { MissingConfirmDialog } from "./MissingConfirmDialog";
import { OneMinuteTrialDialog } from "./OneMinuteTrialDialog";
import { ShareSheetDialog } from "./ShareSheetDialog";
import { StepFaceDown } from "./StepFaceDown";
import { type RoomFilterValue, StepOneArtifact } from "./StepOneArtifact";
import { StepRevealStory } from "./StepRevealStory";
import { ThemeToggle } from "./ThemeToggle";

type ExperienceStep = "discover" | "facedown" | "reveal";

const SEEN_STORAGE_KEY = "one-artifact:seen:v1";
const SLOW_THRESHOLD_MS = 1200;
const REQUEST_TIMEOUT_MS = 8000;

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
  initialRoom?: string | null;
}

function toValidRoomFilter(raw: string | null | undefined): RoomFilterValue {
  if (raw === "청자실" || raw === "분청사기·백자실") {
    return raw;
  }
  return "all";
}

export function OneArtifactExperience({
  initialDraw,
  initialInviteId = null,
  initialRoom = null,
}: OneArtifactExperienceProps) {
  const [step, setStep] = useState<ExperienceStep>("discover");
  const [selectedRoom, setSelectedRoom] = useState<RoomFilterValue>(() =>
    toValidRoomFilter(initialRoom)
  );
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

  // Radix UI Dialog / Sheet 상태
  const [hintOpen, setHintOpen] = useState(false);
  const [missingOpen, setMissingOpen] = useState(false);
  const [trialOpen, setTrialOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  const [overrideDuration, setOverrideDuration] = useState<{
    totalMs: number;
    includedScreenOff: boolean;
  } | null>(null);

  const slowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const clearSlowTimer = () => {
    if (slowTimerRef.current !== null) {
      clearTimeout(slowTimerRef.current);
      slowTimerRef.current = null;
    }
  };

  const abortPendingRequest = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  };

  const fetchReveal = useCallback(async (artifactId: string) => {
    abortPendingRequest();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    setRevealLoading(true);
    setRevealSlow(false);
    setRevealError(null);
    clearSlowTimer();
    slowTimerRef.current = setTimeout(() => setRevealSlow(true), SLOW_THRESHOLD_MS);

    try {
      const res = await fetch(`/api/artifacts/${encodeURIComponent(artifactId)}/reveal`, {
        cache: "no-store",
        signal: controller.signal,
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
        recordArtifactSeenForWeek(artifactId, json.week_start);
      }
    } catch (err) {
      const isAbort = err instanceof DOMException && err.name === "AbortError";
      setRevealError(
        isAbort
          ? "응답 시간이 초과되었습니다. 잠시 후 다시 열어 주세요."
          : "네트워크 연결이 원활하지 않아 소장품 정보를 열지 못했습니다."
      );
      setRevealData(null);
    } finally {
      clearTimeout(timeoutId);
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
      abortPendingRequest();
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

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
          signal: controller.signal,
        });

        let json: (DrawSuccessPayload | DrawShortagePayload) | null = null;
        try {
          json = (await res.json()) as DrawSuccessPayload | DrawShortagePayload;
        } catch {
          json = null;
        }

        if (json && typeof json.ok === "boolean") {
          if (json.ok) {
            setDrawData(json);
            setShortageData(null);
            setStep("discover");
            return;
          }
          // 404/503 구조화 부족 응답(휴실·전체 소진·스냅샷 불가)은 완화 옵션과 함께 안내한다
          if (Array.isArray(json.relaxation_options)) {
            setDrawData(null);
            setShortageData(json);
            setStep("discover");
            if (json.code === "SNAPSHOT_UNAVAILABLE") {
              setDrawError(json.message);
            }
            return;
          }
        }

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        throw new Error("INVALID_DRAW_RESPONSE");
      } catch (err) {
        const isAbort = err instanceof DOMException && err.name === "AbortError";
        setDrawError(
          isAbort
            ? "후보 조회 응답이 지연되고 있습니다. 다시 시도하거나 1분 체험으로 바로 진행할 수 있습니다."
            : "전시실 후보를 불러오는 중 연결이 끊어졌습니다. 다시 시도하거나 1분 체험을 이용해 주세요."
        );
      } finally {
        clearTimeout(timeoutId);
        clearSlowTimer();
        setDrawLoading(false);
        setDrawSlow(false);
      }
    },
    [selectedRoom]
  );

  useEffect(() => {
    return () => {
      clearSlowTimer();
      abortPendingRequest();
    };
  }, []);

  const handleChangeRoom = (room: RoomFilterValue) => {
    setSelectedRoom(room);
    void fetchDraw({ room, relax: "none" });
  };

  const handleOpenHintDialog = () => {
    if (hintLevel === 0) {
      setHintLevel(1);
    }
    setHintOpen(true);
  };

  const handleFound = async () => {
    await timer.requestSensorPermission();
    timer.prepareResume();
    setStep("facedown");
  };

  const handleConfirmMissing = async () => {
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

      setMissingOpen(false);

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
      setMissingOpen(false);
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
    const targetRoom: RoomFilterValue =
      drawData?.gallery_name === "청자실" || drawData?.gallery_name === "분청사기·백자실"
        ? drawData.gallery_name
        : selectedRoom;
    setSelectedRoom(targetRoom);
    timer.resetForArtifact(false);
    void fetchDraw({ room: targetRoom, relax: "none", customSeen: nextSeen });
  };

  const activeWeekStart =
    revealData?.week_start ??
    drawData?.week_start ??
    shortageData?.week_start ??
    GENRANK_ATTRIBUTION.baselineWeekStart;
  const activeDataMeta =
    revealData?.data_meta ??
    drawData?.data_meta ??
    shortageData?.data_meta ??
    initialDraw.data_meta;
  const lastSyncedAt = activeDataMeta?.last_synced_at ?? null;
  const isLiveApiDegraded =
    activeDataMeta?.fallback_reason === "network_or_timeout" ||
    activeDataMeta?.fallback_reason === "http_4xx" ||
    activeDataMeta?.fallback_reason === "http_5xx";
  const gapReportHref = `/gap/nmk/${encodeURIComponent(activeWeekStart)}`;

  const handleSwitchOtherRoom = () => {
    const nextRoom: RoomFilterValue =
      selectedRoom === "all"
        ? "청자실"
        : selectedRoom === "청자실"
          ? "분청사기·백자실"
          : "all";
    handleChangeRoom(nextRoom);
  };

  const displayDuration = overrideDuration
    ? formatGazingDuration(overrideDuration.totalMs, overrideDuration.includedScreenOff)
    : timer.formattedDuration;
  const displayScreenOff = overrideDuration
    ? overrideDuration.includedScreenOff
    : timer.includedScreenOff;

  const headerTitle =
    step === "discover"
      ? "오늘의 한 점"
      : step === "facedown"
        ? "엎어 두기"
        : "열리는 이야기";

  const showNonBlockingBanner =
    step === "discover" &&
    !drawLoading &&
    Boolean(drawData) &&
    (Boolean(drawError) || isLiveApiDegraded);

  return (
    <main
      className={step === "facedown" ? "shell shell-facedown" : "shell"}
      data-theme={step === "facedown" ? "dark" : undefined}
    >
      <header className="floating-header">
        <span className="step-label step-label-active">{headerTitle}</span>
        <div className="top-bar-actions">
          {step === "discover" ? (
            <Link href={gapReportHref} className="subtle-link subtle-link-accent">
              이번 주 빈틈
            </Link>
          ) : step === "facedown" ? (
            <button
              type="button"
              className="subtle-link"
              onClick={() => setStep("discover")}
            >
              그림자 다시 보기
            </button>
          ) : (
            <button
              type="button"
              className="subtle-link"
              onClick={() => void handleResumeFaceDown()}
            >
              다시 엎어 이어서 보기
            </button>
          )}
          {step !== "facedown" ? <ThemeToggle /> : null}
        </div>
      </header>

      <div className="shell-body">
        {showNonBlockingBanner ? (
          <DataStateNotice
            state={drawError ? "error" : "slow"}
            layout="banner"
            message={
              drawError ??
              "실시간 응답 지연으로 최근 정상 스냅샷을 표시 중입니다."
            }
            lastSyncedAt={lastSyncedAt}
            measuredWeek={activeWeekStart}
            cacheSourceLabel={activeDataMeta?.cache_source_label ?? null}
            onRetry={() => void fetchDraw()}
            retryLabel="다시 불러오기"
            onSwitchRoom={handleSwitchOtherRoom}
            switchRoomLabel="다른 전시실 보기"
            secondaryAction={{
              label: "1분 체험",
              onClick: () => setTrialOpen(true),
            }}
          />
        ) : null}

        {drawLoading && step === "discover" ? (
          <DataStateNotice
            state="loading"
            skeletonVariant="discover"
            title="오늘의 한 점을 고르고 있습니다"
            isSlow={drawSlow}
            lastSyncedAt={lastSyncedAt}
            measuredWeek={activeWeekStart}
            cacheSourceLabel={activeDataMeta?.cache_source_label ?? null}
            onRetry={() => void fetchDraw()}
            retryLabel="다시 불러오기"
            onSwitchRoom={handleSwitchOtherRoom}
            switchRoomLabel="다른 전시실 보기"
            secondaryAction={{
              label: "지금 여기서 1분 해 보기",
              onClick: () => setTrialOpen(true),
            }}
          />
        ) : drawError && !drawData && !shortageData ? (
          <DataStateNotice
            state="error"
            title="전시실 후보를 불러오지 못했습니다"
            message={drawError}
            lastSyncedAt={lastSyncedAt}
            measuredWeek={activeWeekStart}
            cacheSourceLabel={activeDataMeta?.cache_source_label ?? null}
            onRetry={() => void fetchDraw()}
            retryLabel="다시 불러오기"
            onSwitchRoom={handleSwitchOtherRoom}
            switchRoomLabel="다른 전시실 보기"
            secondaryAction={{
              label: "지금 여기서 1분 해 보기",
              onClick: () => setTrialOpen(true),
            }}
            gapReportHref={gapReportHref}
          />
        ) : (
          <AnimatePresence mode="wait">
            {step === "discover" ? (
              drawData ? (
                <StepOneArtifact
                  key={`discover-${drawData.artifact_id}`}
                  artifact={drawData}
                  selectedRoom={selectedRoom}
                  hintLevel={hintLevel}
                  noticeMessage={noticeMessage}
                  onChangeRoom={handleChangeRoom}
                  onOpenHintDialog={handleOpenHintDialog}
                  onFound={() => void handleFound()}
                  onOpenMissingDialog={() => setMissingOpen(true)}
                  onOpenOneMinuteTrial={() => setTrialOpen(true)}
                />
              ) : shortageData ? (
                <DataStateNotice
                  key="shortage"
                  state="empty"
                  title="지금 조건에 맞는 새 후보가 없습니다"
                  message={shortageData.message}
                  lastSyncedAt={lastSyncedAt}
                  measuredWeek={activeWeekStart}
                  relaxationOptions={shortageData.relaxation_options}
                  onSelectRelaxation={handleSelectRelaxation}
                  onSwitchRoom={handleSwitchOtherRoom}
                  switchRoomLabel="다른 전시실 보기"
                  onRetry={() => void fetchDraw()}
                  retryLabel="다시 불러오기"
                  gapReportHref={gapReportHref}
                  gapReportLabel="이번 주 빈틈 리포트에서 근거 보기"
                />
              ) : (
                <DataStateNotice
                  key="empty-error"
                  state="error"
                  title="전시실 후보를 불러오지 못했습니다"
                  message="전시실 후보를 찾을 수 없습니다. 다시 불러오거나 다른 전시실을 선택해 주세요."
                  lastSyncedAt={lastSyncedAt}
                  measuredWeek={activeWeekStart}
                  onRetry={() => void fetchDraw()}
                  retryLabel="다시 불러오기"
                  onSwitchRoom={handleSwitchOtherRoom}
                  switchRoomLabel="다른 전시실 보기"
                  secondaryAction={{
                    label: "지금 여기서 1분 해 보기",
                    onClick: () => setTrialOpen(true),
                  }}
                  gapReportHref={gapReportHref}
                />
              )
            ) : step === "facedown" ? (
              <StepFaceDown
                key="facedown"
                phase={timer.phase}
                permission={timer.permission}
                sensorAvailable={timer.sensorAvailable}
                confirmProgressMs={timer.confirmProgressMs}
                accumulatedMs={timer.accumulatedMs}
                formattedDuration={timer.formattedDuration}
                onToggleManual={timer.toggleManualFaceDown}
              />
            ) : (
              <StepRevealStory
                key={`reveal-${drawData?.artifact_id ?? "none"}`}
                artifactId={drawData?.artifact_id ?? ""}
                revealData={revealData}
                loading={revealLoading}
                isSlow={revealSlow}
                errorMessage={revealError}
                lastSyncedAt={lastSyncedAt}
                currentGalleryName={drawData?.gallery_name ?? null}
                gapReportHref={gapReportHref}
                formattedDuration={displayDuration}
                includedScreenOff={displayScreenOff}
                weekStart={activeWeekStart}
                totalEligibleCount={
                  drawData?.evidence.ai_unmentioned_candidates_count ??
                  shortageData?.evidence.ai_unmentioned_candidates_count ??
                  22
                }
                nextRefreshDate={
                  drawData?.evidence.genrank_meta.next_refresh_date ??
                  shortageData?.evidence.genrank_meta.next_refresh_date ??
                  activeWeekStart
                }
                daysUntilNextRefresh={
                  drawData?.evidence.genrank_meta.days_until_next_refresh ??
                  shortageData?.evidence.genrank_meta.days_until_next_refresh ??
                  7
                }
                onRetryReveal={() => {
                  if (drawData) void fetchReveal(drawData.artifact_id);
                }}
                onOpenShareSheet={() => setShareOpen(true)}
                onDrawNext={handleDrawNext}
              />
            )}
          </AnimatePresence>
        )}
      </div>

      <AttributionFooter
        weekStart={activeWeekStart}
        showCategoryLink={step === "discover"}
      />

      {drawData ? (
        <>
          <HintDialog
            open={hintOpen}
            onOpenChange={setHintOpen}
            era={drawData.hints.era}
            location={drawData.hints.location}
            hintLevel={hintLevel}
            onRevealLocation={() => setHintLevel(2)}
          />
          <MissingConfirmDialog
            open={missingOpen}
            onOpenChange={setMissingOpen}
            roomLabel={drawData.room_label}
            submitting={missingSubmitting}
            onConfirmMissing={() => void handleConfirmMissing()}
          />
          <ShareSheetDialog
            open={shareOpen}
            onOpenChange={setShareOpen}
            artifactId={drawData.artifact_id}
            roomLabel={drawData.room_label}
            silhouetteUrl={drawData.silhouette_url}
          />
        </>
      ) : null}

      <OneMinuteTrialDialog
        open={trialOpen}
        artifact={drawData}
        onOpenChange={setTrialOpen}
        onCompleteTrial={handleCompleteTrial}
      />
    </main>
  );
}
