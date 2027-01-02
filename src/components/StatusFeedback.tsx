"use client";

import type { DrawRelaxationOption } from "@/lib/server/snapshot-store";
import { DataStateNotice, type DataSkeletonVariant } from "./DataStateNotice";

interface SlowLoadingNoticeProps {
  label?: string;
  isSlow: boolean;
  skeletonVariant?: DataSkeletonVariant;
  lastSyncedAt?: string | null;
  measuredWeek?: string | null;
  onCancelRetry?: () => void;
  onAlternateRoom?: () => void;
  onFallbackTrial?: () => void;
}

export function SlowLoadingNotice({
  label = "오늘의 한 점을 고르고 있습니다",
  isSlow,
  skeletonVariant = "discover",
  lastSyncedAt,
  measuredWeek,
  onCancelRetry,
  onAlternateRoom,
  onFallbackTrial,
}: SlowLoadingNoticeProps) {
  return (
    <DataStateNotice
      state="loading"
      skeletonVariant={skeletonVariant}
      title={label}
      isSlow={isSlow}
      lastSyncedAt={lastSyncedAt}
      measuredWeek={measuredWeek}
      onRetry={onCancelRetry}
      retryLabel="다시 불러오기"
      onSwitchRoom={onAlternateRoom}
      switchRoomLabel="다른 전시실 보기"
      secondaryAction={
        onFallbackTrial
          ? { label: "지금 여기서 1분 해 보기", onClick: onFallbackTrial }
          : undefined
      }
    />
  );
}

interface StatusBannerProps {
  tone: "slow" | "error";
  message: string;
  lastSyncedAt?: string | null;
  measuredWeek?: string | null;
  onRetry?: () => void;
  retryLabel?: string;
  alternateAction?: {
    label: string;
    onClick: () => void;
  };
  onFallback?: () => void;
  fallbackLabel?: string;
}

export function StatusBanner({
  tone,
  message,
  lastSyncedAt,
  measuredWeek,
  onRetry,
  retryLabel = "다시 불러오기",
  alternateAction,
  onFallback,
  fallbackLabel = "1분 체험",
}: StatusBannerProps) {
  return (
    <DataStateNotice
      state={tone}
      layout="banner"
      message={message}
      lastSyncedAt={lastSyncedAt}
      measuredWeek={measuredWeek}
      onRetry={onRetry}
      retryLabel={retryLabel}
      onSwitchRoom={alternateAction?.onClick}
      switchRoomLabel={alternateAction?.label ?? "다른 전시실 보기"}
      secondaryAction={
        onFallback ? { label: fallbackLabel, onClick: onFallback } : undefined
      }
    />
  );
}

interface ApiErrorNoticeProps {
  title?: string;
  message: string;
  lastSyncedAt?: string | null;
  measuredWeek?: string | null;
  onRetry?: () => void;
  retryLabel?: string;
  alternateRoomAction?: {
    label: string;
    onClick: () => void;
  };
  secondaryAction?: {
    label: string;
    onClick: () => void;
  };
  gapReportHref?: string;
}

export function ApiErrorNotice({
  title = "잠시 불러오지 못했습니다",
  message,
  lastSyncedAt,
  measuredWeek,
  onRetry,
  retryLabel = "다시 불러오기",
  alternateRoomAction,
  secondaryAction,
  gapReportHref = "/gap/nmk/latest",
}: ApiErrorNoticeProps) {
  return (
    <DataStateNotice
      state="error"
      title={title}
      message={message}
      lastSyncedAt={lastSyncedAt}
      measuredWeek={measuredWeek}
      onRetry={onRetry}
      retryLabel={retryLabel}
      onSwitchRoom={alternateRoomAction?.onClick}
      switchRoomLabel={alternateRoomAction?.label ?? "다른 전시실 보기"}
      secondaryAction={secondaryAction}
      gapReportHref={gapReportHref}
    />
  );
}

interface EmptyCandidateNoticeProps {
  message: string;
  lastSyncedAt?: string | null;
  measuredWeek?: string | null;
  relaxationOptions: DrawRelaxationOption[];
  onSelectRelaxation: (mode: DrawRelaxationOption["mode"]) => void;
  onSwitchRoom?: () => void;
  onRetry?: () => void;
  gapReportHref?: string;
}

export function EmptyCandidateNotice({
  message,
  lastSyncedAt,
  measuredWeek,
  relaxationOptions,
  onSelectRelaxation,
  onSwitchRoom,
  onRetry,
  gapReportHref = "/gap/nmk/latest",
}: EmptyCandidateNoticeProps) {
  return (
    <DataStateNotice
      state="empty"
      title="지금 조건에 맞는 새 후보가 없습니다"
      message={message}
      lastSyncedAt={lastSyncedAt}
      measuredWeek={measuredWeek}
      relaxationOptions={relaxationOptions}
      onSelectRelaxation={onSelectRelaxation}
      onSwitchRoom={onSwitchRoom}
      switchRoomLabel="다른 전시실 보기"
      onRetry={onRetry}
      retryLabel="다시 불러오기"
      gapReportHref={gapReportHref}
      gapReportLabel="이번 주 빈틈 리포트에서 근거 보기"
    />
  );
}
