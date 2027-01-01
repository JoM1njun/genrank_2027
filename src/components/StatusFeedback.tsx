"use client";

import Link from "next/link";
import type { DrawRelaxationOption } from "@/lib/server/snapshot-store";

interface SlowLoadingNoticeProps {
  label?: string;
  isSlow: boolean;
  onCancelRetry?: () => void;
  onAlternateRoom?: () => void;
  onFallbackTrial?: () => void;
}

export function SlowLoadingNotice({
  label = "오늘의 한 점을 고르고 있습니다",
  isSlow,
  onCancelRetry,
  onAlternateRoom,
  onFallbackTrial,
}: SlowLoadingNoticeProps) {
  return (
    <div className="state-box" role="status" aria-live="polite">
      <div className="loading-line" aria-hidden="true" />
      <p className="state-title">{label}</p>
      {isSlow ? (
        <>
          <p className="state-desc">
            응답이 평소보다 조금 늦어지고 있습니다. 다시 불러오거나 다른 열린 전시실·1분 체험으로
            바로 이어갈 수 있습니다.
          </p>
          <div className="action-stack">
            {onCancelRetry ? (
              <button type="button" className="btn-primary" onClick={onCancelRetry}>
                다시 불러오기
              </button>
            ) : null}
            {onAlternateRoom ? (
              <button type="button" className="btn-secondary" onClick={onAlternateRoom}>
                열린 전시실 전체에서 고르기
              </button>
            ) : null}
            {onFallbackTrial ? (
              <button type="button" className="text-btn" onClick={onFallbackTrial}>
                지금 여기서 1분 해 보기
              </button>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}

interface StatusBannerProps {
  tone: "slow" | "error";
  message: string;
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
  onRetry,
  retryLabel = "다시 시도",
  alternateAction,
  onFallback,
  fallbackLabel = "1분 체험",
}: StatusBannerProps) {
  const isError = tone === "error";
  return (
    <div
      className={isError ? "status-banner status-banner-error" : "status-banner status-banner-slow"}
      role={isError ? "alert" : "status"}
      aria-live={isError ? "assertive" : "polite"}
    >
      <div className="status-banner-lead">
        <span
          className={isError ? "status-dot status-dot-warn" : "status-dot status-dot-open"}
          aria-hidden="true"
        />
        <p className="status-banner-text">{message}</p>
      </div>
      {onRetry || alternateAction || onFallback ? (
        <div className="status-banner-actions">
          {onRetry ? (
            <button type="button" className="text-btn status-banner-action-primary" onClick={onRetry}>
              {retryLabel}
            </button>
          ) : null}
          {alternateAction ? (
            <button type="button" className="text-btn" onClick={alternateAction.onClick}>
              {alternateAction.label}
            </button>
          ) : null}
          {onFallback ? (
            <button type="button" className="text-btn text-btn-muted" onClick={onFallback}>
              {fallbackLabel}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

interface ApiErrorNoticeProps {
  title?: string;
  message: string;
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
  onRetry,
  retryLabel = "다시 시도하기",
  alternateRoomAction,
  secondaryAction,
  gapReportHref = "/gap/nmk/latest",
}: ApiErrorNoticeProps) {
  return (
    <div className="state-box" role="alert">
      <span className="status-pill status-pill-warn state-status-pill">
        <span className="status-dot status-dot-warn" aria-hidden="true" />
        일시적 오류 · 대체 안내
      </span>
      <p className="state-title">{title}</p>
      <p className="state-desc">{message}</p>
      <div className="action-stack">
        {onRetry ? (
          <button type="button" className="btn-primary" onClick={onRetry}>
            {retryLabel}
          </button>
        ) : null}
        {alternateRoomAction ? (
          <button
            type="button"
            className="btn-secondary"
            onClick={alternateRoomAction.onClick}
          >
            {alternateRoomAction.label}
          </button>
        ) : null}
        {secondaryAction ? (
          <button
            type="button"
            className="btn-secondary"
            onClick={secondaryAction.onClick}
          >
            {secondaryAction.label}
          </button>
        ) : null}
        <Link href={gapReportHref} className="text-btn text-btn-muted">
          이번 주 빈틈 리포트 보기
        </Link>
      </div>
    </div>
  );
}

interface EmptyCandidateNoticeProps {
  message: string;
  relaxationOptions: DrawRelaxationOption[];
  onSelectRelaxation: (mode: DrawRelaxationOption["mode"]) => void;
  onRetry?: () => void;
  gapReportHref?: string;
}

export function EmptyCandidateNotice({
  message,
  relaxationOptions,
  onSelectRelaxation,
  onRetry,
  gapReportHref = "/gap/nmk/latest",
}: EmptyCandidateNoticeProps) {
  return (
    <div className="state-box" role="status" aria-live="polite">
      <span className="status-pill status-pill-warn state-status-pill">
        <span className="status-dot status-dot-warn" aria-hidden="true" />
        조건 일치 후보 없음
      </span>
      <p className="state-title">지금 조건에 맞는 새 후보가 없습니다</p>
      <p className="state-desc">{message}</p>
      <div className="action-stack">
        {relaxationOptions.map((option) => (
          <button
            key={`${option.step}-${option.mode}`}
            type="button"
            className={option.step === 1 ? "btn-primary" : "btn-secondary"}
            onClick={() => onSelectRelaxation(option.mode)}
          >
            <span>{option.label}</span>
          </button>
        ))}
        {onRetry ? (
          <button type="button" className="text-btn" onClick={onRetry}>
            현재 조건으로 다시 확인
          </button>
        ) : null}
        <Link href={gapReportHref} className="text-btn text-btn-muted">
          이번 주 빈틈 리포트에서 근거 보기
        </Link>
      </div>
    </div>
  );
}
