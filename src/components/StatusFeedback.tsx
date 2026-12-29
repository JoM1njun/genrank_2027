"use client";

import type { DrawRelaxationOption } from "@/lib/server/snapshot-store";

interface SlowLoadingNoticeProps {
  label?: string;
  isSlow: boolean;
}

export function SlowLoadingNotice({
  label = "오늘의 한 점을 고르고 있습니다",
  isSlow,
}: SlowLoadingNoticeProps) {
  return (
    <div className="state-box" role="status" aria-live="polite">
      <div className="loading-line" aria-hidden="true" />
      <p className="state-title">{label}</p>
      {isSlow ? (
        <p className="state-desc">
          응답이 평소보다 조금 늦어지고 있습니다. 잠시만 기다려 주세요.
        </p>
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
}

export function ApiErrorNotice({
  title = "잠시 불러오지 못했습니다",
  message,
  onRetry,
  retryLabel = "다시 시도하기",
  secondaryAction,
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
      </div>
    </div>
  );
}

interface EmptyCandidateNoticeProps {
  message: string;
  relaxationOptions: DrawRelaxationOption[];
  onSelectRelaxation: (mode: DrawRelaxationOption["mode"]) => void;
}

export function EmptyCandidateNotice({
  message,
  relaxationOptions,
  onSelectRelaxation,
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
      </div>
    </div>
  );
}
