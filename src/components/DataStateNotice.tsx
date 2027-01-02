"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import type { DrawRelaxationOption } from "@/lib/server/snapshot-store";
import { IconChevronDown } from "./MuseumIcons";

export type DataStateKind = "loading" | "empty" | "error" | "slow";
export type DataStateLayout = "section" | "banner";
export type DataSkeletonVariant = "discover" | "detail" | "report";

export interface DataStateAction {
  label: string;
  onClick?: () => void;
  href?: string;
}

export interface DataStateNoticeProps {
  state: DataStateKind;
  layout?: DataStateLayout;
  skeletonVariant?: DataSkeletonVariant;
  title?: string;
  message?: string;
  /** 응답 지연 동반 로딩 여부 (state="loading"일 때 추가 복구 안내 표시) */
  isSlow?: boolean;
  /** 마지막 정상 스냅샷 시각 (ISO-8601) */
  lastSyncedAt?: string | null;
  /** 기준 측정 주 (YYYY-MM-DD) */
  measuredWeek?: string | null;
  /** 캐시/폴백 출처 라벨 (예: 주간 스냅샷 폴백, 1시간 API 캐시 적중) */
  cacheSourceLabel?: string | null;
  /** [다시 불러오기] 핸들러 (미지정 시 router.refresh() 실행) */
  onRetry?: () => void;
  retryLabel?: string;
  /** [다른 전시실 보기] 콜백 또는 이동 경로 */
  onSwitchRoom?: () => void;
  switchRoomHref?: string;
  switchRoomLabel?: string;
  /** 추가 단계별 완화 옵션(빈 결과용) */
  relaxationOptions?: DrawRelaxationOption[];
  onSelectRelaxation?: (mode: DrawRelaxationOption["mode"]) => void;
  /** 보조 액션 (예: 1분 체험) */
  secondaryAction?: DataStateAction;
  /** 주간 빈틈 리포트 링크 */
  gapReportHref?: string;
  gapReportLabel?: string;
}

/**
 * ISO 타임스탬프를 KST 기준 YYYY-MM-DD HH:mm KST로 결정론적 포맷한다.
 * (서버/클라이언트 로케일 차이로 인한 hydration mismatch 방지)
 */
export function formatSnapshotTimestampKst(iso: string | null | undefined): string | null {
  if (!iso || typeof iso !== "string") return null;
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) {
    return iso.slice(0, 16).replace("T", " ");
  }
  const kst = new Date(parsed + 9 * 60 * 60 * 1000);
  const yyyy = kst.getUTCFullYear();
  const mm = String(kst.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(kst.getUTCDate()).padStart(2, "0");
  const hh = String(kst.getUTCHours()).padStart(2, "0");
  const mi = String(kst.getUTCMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${mi} KST`;
}

function SnapshotTimestampMeta({
  lastSyncedAt,
  measuredWeek,
}: {
  lastSyncedAt?: string | null;
  measuredWeek?: string | null;
}) {
  const formatted = formatSnapshotTimestampKst(lastSyncedAt);
  if (!formatted && !measuredWeek) return null;

  return (
    <p className="data-state-meta num-tabular">
      {formatted ? <span>마지막 정상 스냅샷: {formatted}</span> : null}
      {formatted && measuredWeek ? <span aria-hidden="true"> · </span> : null}
      {measuredWeek ? <span>측정 주 {measuredWeek}</span> : null}
    </p>
  );
}

function SkeletonBlock({ variant }: { variant: DataSkeletonVariant }) {
  if (variant === "discover") {
    return (
      <div className="skeleton-stack" aria-hidden="true">
        <div className="skeleton-tabs-row">
          <span className="skeleton-pill skeleton-w-sm" />
          <span className="skeleton-pill skeleton-w-xs" />
          <span className="skeleton-pill skeleton-w-sm" />
        </div>
        <div className="skeleton-line skeleton-line-lg skeleton-w-md" />
        <div className="skeleton-line skeleton-line-sm skeleton-w-lg" />
        <div className="skeleton-stage" />
        <div className="skeleton-btn" />
      </div>
    );
  }

  if (variant === "detail") {
    return (
      <div className="skeleton-stack" aria-hidden="true">
        <div className="skeleton-line skeleton-line-xs skeleton-w-md" />
        <div className="skeleton-line skeleton-line-lg skeleton-w-lg" />
        <div className="skeleton-kpi-row">
          <div className="skeleton-kpi-cell" />
          <div className="skeleton-kpi-cell" />
          <div className="skeleton-kpi-cell" />
        </div>
        <div className="skeleton-stage skeleton-stage-compact" />
        <div className="skeleton-line skeleton-line-sm skeleton-w-full" />
        <div className="skeleton-line skeleton-line-sm skeleton-w-md" />
      </div>
    );
  }

  return (
    <div className="skeleton-stack" aria-hidden="true">
      <div className="skeleton-line skeleton-line-xs skeleton-w-sm" />
      <div className="skeleton-line skeleton-line-lg skeleton-w-lg" />
      <div className="skeleton-kpi-row">
        <div className="skeleton-kpi-cell" />
        <div className="skeleton-kpi-cell" />
        <div className="skeleton-kpi-cell" />
      </div>
      <div className="skeleton-row-list">
        <div className="skeleton-line skeleton-line-sm skeleton-w-full" />
        <div className="skeleton-line skeleton-line-sm skeleton-w-lg" />
        <div className="skeleton-line skeleton-line-sm skeleton-w-md" />
      </div>
    </div>
  );
}

/**
 * 재사용 가능한 데이터 상태 안내 컴포넌트 (DESIGN.md 3.2절 시맨틱 토큰 전용)
 * - loading: 스켈레톤 상태 (+ 지연 시 마지막 정상 스냅샷 시각·다시 불러오기·전시실 전환)
 * - empty: 빈 결과 안내 + [다른 전시실 보기] CTA
 * - error / slow: 오류·지연 안내 + [다시 불러오기] 버튼 + 마지막 정상 스냅샷 시각
 */
export function DataStateNotice({
  state,
  layout = "section",
  skeletonVariant = "discover",
  title,
  message,
  isSlow = false,
  lastSyncedAt,
  measuredWeek,
  cacheSourceLabel,
  onRetry,
  retryLabel = "다시 불러오기",
  onSwitchRoom,
  switchRoomHref,
  switchRoomLabel = "다른 전시실 보기",
  relaxationOptions = [],
  onSelectRelaxation,
  secondaryAction,
  gapReportHref,
  gapReportLabel = "이번 주 빈틈 리포트 보기",
}: DataStateNoticeProps) {
  const router = useRouter();
  const [isRefreshing, startRefresh] = useTransition();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const detailsPanelId = useId();

  const formattedSnapshotTime = formatSnapshotTimestampKst(lastSyncedAt);
  const hasSnapshotDetails = Boolean(
    formattedSnapshotTime || measuredWeek || cacheSourceLabel
  );

  const handleRetry = () => {
    if (onRetry) {
      onRetry();
      return;
    }
    startRefresh(() => {
      router.refresh();
    });
  };

  const hasRetryAction = Boolean(onRetry) || state === "error" || state === "slow";
  const hasSwitchRoom = Boolean(onSwitchRoom || switchRoomHref);

  // 1) 스켈레톤 로딩 상태
  if (state === "loading") {
    const headingText = title ?? "데이터를 불러오고 있습니다";
    return (
      <section
        className="data-state-panel data-state-loading"
        role="status"
        aria-live="polite"
        aria-busy="true"
        aria-label={headingText}
      >
        <p className="data-state-loading-label">{headingText}</p>
        <SkeletonBlock variant={skeletonVariant} />

        {isSlow ? (
          <div className="data-state-slow-footer">
            <p className="state-desc">
              {message ??
                "응답이 평소보다 조금 늦어지고 있습니다. 다시 불러오거나 다른 열린 전시실로 바로 이동할 수 있습니다."}
            </p>
            <SnapshotTimestampMeta
              lastSyncedAt={lastSyncedAt}
              measuredWeek={measuredWeek}
            />
            <div className="action-stack">
              <button
                type="button"
                className="btn-primary"
                onClick={handleRetry}
                disabled={isRefreshing}
              >
                {isRefreshing ? "불러오는 중..." : retryLabel}
              </button>
              {onSwitchRoom ? (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={onSwitchRoom}
                >
                  {switchRoomLabel}
                </button>
              ) : switchRoomHref ? (
                <Link href={switchRoomHref} className="btn-secondary btn-link">
                  {switchRoomLabel}
                </Link>
              ) : null}
              {secondaryAction?.onClick ? (
                <button
                  type="button"
                  className="text-btn"
                  onClick={secondaryAction.onClick}
                >
                  {secondaryAction.label}
                </button>
              ) : secondaryAction?.href ? (
                <Link href={secondaryAction.href} className="text-btn">
                  {secondaryAction.label}
                </Link>
              ) : null}
            </div>
          </div>
        ) : null}
      </section>
    );
  }

  // 2) 비차단 상단 텍스트 스트립 모드 (한 줄 안내 기본 표시 + 부가 메타는 기본 접힘 토글)
  if (layout === "banner") {
    const isError = state === "error";
    const isEmpty = state === "empty";
    const bannerClass = isError
      ? "status-banner status-banner-error"
      : isEmpty
        ? "status-banner status-banner-empty"
        : "status-banner status-banner-slow";

    return (
      <div
        className={bannerClass}
        role={isError ? "alert" : "status"}
        aria-live={isError ? "assertive" : "polite"}
      >
        <div className="status-banner-lead">
          <span
            className={
              isError || isEmpty
                ? "status-dot status-dot-warn"
                : "status-dot status-dot-open"
            }
            aria-hidden="true"
          />
          <p className="status-banner-text">
            {message ??
              (isError
                ? "요청 오류로 최근 정상 스냅샷을 표시 중입니다."
                : isEmpty
                  ? "조건에 맞는 결과가 없어 다른 전시실로 이동할 수 있습니다."
                  : "실시간 응답 지연으로 최근 정상 스냅샷을 표시 중입니다.")}
          </p>
        </div>

        <div className="status-banner-subrow">
          <div className="status-banner-actions">
            {hasRetryAction ? (
              <button
                type="button"
                className="status-banner-action status-banner-action-primary"
                onClick={handleRetry}
                disabled={isRefreshing}
              >
                {isRefreshing ? "불러오는 중..." : retryLabel}
              </button>
            ) : null}
            {onSwitchRoom ? (
              <button
                type="button"
                className="status-banner-action"
                onClick={onSwitchRoom}
              >
                {switchRoomLabel}
              </button>
            ) : switchRoomHref ? (
              <Link href={switchRoomHref} className="status-banner-action">
                {switchRoomLabel}
              </Link>
            ) : null}
            {secondaryAction?.onClick ? (
              <button
                type="button"
                className="status-banner-action status-banner-action-muted"
                onClick={secondaryAction.onClick}
              >
                {secondaryAction.label}
              </button>
            ) : secondaryAction?.href ? (
              <Link
                href={secondaryAction.href}
                className="status-banner-action status-banner-action-muted"
              >
                {secondaryAction.label}
              </Link>
            ) : null}
          </div>

          {hasSnapshotDetails ? (
            <button
              type="button"
              className="status-banner-toggle"
              aria-expanded={detailsOpen}
              aria-controls={detailsPanelId}
              onClick={() => setDetailsOpen((prev) => !prev)}
            >
              <span>{detailsOpen ? "스냅샷 정보 닫기" : "스냅샷 정보"}</span>
              <IconChevronDown
                size={14}
                className={
                  detailsOpen
                    ? "disclosure-chevron disclosure-chevron-open"
                    : "disclosure-chevron"
                }
              />
            </button>
          ) : null}
        </div>

        {hasSnapshotDetails && detailsOpen ? (
          <dl id={detailsPanelId} className="status-banner-details num-tabular">
            {formattedSnapshotTime ? (
              <div className="status-banner-detail-item">
                <dt className="status-banner-detail-label">마지막 정상 스냅샷</dt>
                <dd className="status-banner-detail-value">{formattedSnapshotTime}</dd>
              </div>
            ) : null}
            {measuredWeek ? (
              <div className="status-banner-detail-item">
                <dt className="status-banner-detail-label">측정 주</dt>
                <dd className="status-banner-detail-value">{measuredWeek}</dd>
              </div>
            ) : null}
            {cacheSourceLabel ? (
              <div className="status-banner-detail-item">
                <dt className="status-banner-detail-label">캐시·폴백 출처</dt>
                <dd className="status-banner-detail-value">{cacheSourceLabel}</dd>
              </div>
            ) : null}
          </dl>
        ) : null}
      </div>
    );
  }

  // 3) 섹션형 전체 안내 (빈 결과 / 오류 / 지연)
  const isError = state === "error";
  const isEmpty = state === "empty";
  const badgeText = isError
    ? "요청 오류 · 복구 안내"
    : isEmpty
      ? "조건 일치 결과 없음"
      : "응답 지연 · 복구 안내";
  const defaultTitle = isError
    ? "데이터를 불러오지 못했습니다"
    : isEmpty
      ? "지금 조건에 맞는 결과가 없습니다"
      : "응답이 평소보다 지연되고 있습니다";
  const defaultMessage = isError
    ? "네트워크 또는 서버 응답을 확인하지 못했습니다. 다시 불러오거나 다른 열린 전시실로 이동해 보세요."
    : isEmpty
      ? "현재 선택한 전시실이나 조건에 해당하는 항목이 없습니다. 다른 열린 전시실을 살펴보세요."
      : "일시적인 지연이 발생했습니다. 다시 불러오거나 마지막 정상 스냅샷 기준의 다른 전시실을 확인할 수 있습니다.";

  return (
    <section
      className="data-state-panel state-box"
      role={isError ? "alert" : "status"}
      aria-live={isError ? "assertive" : "polite"}
    >
      <span
        className={
          isError || isEmpty
            ? "status-pill status-pill-warn state-status-pill"
            : "status-pill status-pill-neutral state-status-pill"
        }
      >
        <span
          className={
            isError || isEmpty
              ? "status-dot status-dot-warn"
              : "status-dot status-dot-open"
          }
          aria-hidden="true"
        />
        {badgeText}
      </span>

      <h2 className="state-title">{title ?? defaultTitle}</h2>
      <p className="state-desc">{message ?? defaultMessage}</p>
      <SnapshotTimestampMeta
        lastSyncedAt={lastSyncedAt}
        measuredWeek={measuredWeek}
      />

      <div className="action-stack">
        {isEmpty && relaxationOptions.length > 0 && onSelectRelaxation
          ? relaxationOptions.map((option) => (
              <button
                key={`${option.step}-${option.mode}`}
                type="button"
                className={option.step === 1 ? "btn-primary" : "btn-secondary"}
                onClick={() => onSelectRelaxation(option.mode)}
              >
                {option.label}
              </button>
            ))
          : null}

        {isEmpty && hasSwitchRoom && relaxationOptions.length === 0 ? (
          onSwitchRoom ? (
            <button
              type="button"
              className="btn-primary"
              onClick={onSwitchRoom}
            >
              {switchRoomLabel}
            </button>
          ) : (
            <Link href={switchRoomHref!} className="btn-primary btn-link">
              {switchRoomLabel}
            </Link>
          )
        ) : null}

        {hasRetryAction ? (
          <button
            type="button"
            className={isEmpty ? "btn-secondary" : "btn-primary"}
            onClick={handleRetry}
            disabled={isRefreshing}
          >
            {isRefreshing ? "불러오는 중..." : retryLabel}
          </button>
        ) : null}

        {!isEmpty && hasSwitchRoom ? (
          onSwitchRoom ? (
            <button
              type="button"
              className="btn-secondary"
              onClick={onSwitchRoom}
            >
              {switchRoomLabel}
            </button>
          ) : (
            <Link href={switchRoomHref!} className="btn-secondary btn-link">
              {switchRoomLabel}
            </Link>
          )
        ) : null}

        {isEmpty && hasSwitchRoom && relaxationOptions.length > 0 ? (
          onSwitchRoom ? (
            <button
              type="button"
              className="text-btn"
              onClick={onSwitchRoom}
            >
              {switchRoomLabel}
            </button>
          ) : (
            <Link href={switchRoomHref!} className="text-btn">
              {switchRoomLabel}
            </Link>
          )
        ) : null}

        {secondaryAction?.onClick ? (
          <button
            type="button"
            className="btn-secondary"
            onClick={secondaryAction.onClick}
          >
            {secondaryAction.label}
          </button>
        ) : secondaryAction?.href ? (
          <Link href={secondaryAction.href} className="btn-secondary btn-link">
            {secondaryAction.label}
          </Link>
        ) : null}

        {gapReportHref ? (
          <Link href={gapReportHref} className="text-btn text-btn-muted">
            {gapReportLabel}
          </Link>
        ) : null}
      </div>
    </section>
  );
}
