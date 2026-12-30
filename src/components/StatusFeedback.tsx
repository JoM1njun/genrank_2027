"use client";

import Link from "next/link";
import type { DrawRelaxationOption } from "@/lib/server/snapshot-store";

interface SlowLoadingNoticeProps {
  label?: string;
  isSlow: boolean;
  onCancelRetry?: () => void;
}

export function SlowLoadingNotice({
  label = "오늘의 한 점을 고르고 있습니다",
  isSlow,
  onCancelRetry,
}: SlowLoadingNoticeProps) {
  return (
    <div className="state-box" role="status" aria-live="polite">
      <div className="loading-line" aria-hidden="true" />
      <p className="state-title">{label}</p>
      {isSlow ? (
        <>
          <p className="state-desc">
            응답이 평소보다 조금 늦어지고 있습니다. 잠시 기다리거나 요청을 다시 시도해 주세요.
          </p>
          {onCancelRetry ? (
            <div className="action-stack">
              <button type="button" className="btn-secondary" onClick={onCancelRetry}>
                다시 불러오기
              </button>
            </div>
          ) : null}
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
  onFallback?: () => void;
  fallbackLabel?: string;
}

export function StatusBanner({
  tone,
  message,
  onRetry,
  retryLabel = "다시 시도",
  onFallback,
  fallbackLabel = "1분 체험 폴백",
}: StatusBannerProps) {
  return (
    <div
      className={tone === "error" ? "status-banner status-banner-error" : "status-banner"}
      role={tone === "error" ? "alert" : "status"}
      aria-live={tone === "error" ? "assertive" : "polite"}
    >
      <p className="status-banner-text">{message}</p>
      {onRetry || onFallback ? (
        <div className="status-banner-actions">
          {onRetry ? (
            <button type="button" className="text-btn" onClick={onRetry}>
              {retryLabel}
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
  secondaryAction,
  gapReportHref = "/gap/nmk/latest",
}: ApiErrorNoticeProps) {
  return (
    <div className="state-box" role="alert">
      <p className="state-title">{title}</p>
      <p className="state-desc">{message}</p>
      <div className="action-stack">
        {onRetry ? (
          <button type="button" className="btn-primary" onClick={onRetry}>
            {retryLabel}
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
  gapReportHref?: string;
}

export function EmptyCandidateNotice({
  message,
  relaxationOptions,
  onSelectRelaxation,
  gapReportHref = "/gap/nmk/latest",
}: EmptyCandidateNoticeProps) {
  return (
    <div className="state-box" role="status" aria-live="polite">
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
        <Link href={gapReportHref} className="text-btn text-btn-muted">
          이번 주 빈틈 리포트에서 근거 보기
        </Link>
      </div>
    </div>
  );
}
