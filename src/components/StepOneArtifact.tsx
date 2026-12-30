"use client";

/**
 * ① 오늘의 한 점 화면
 * - Compact(<768px): 단일 컬럼 세로 스택 (탭/제목 -> 그림자 -> 액션/힌트 -> 데이터 근거·교차 분석 -> 컬렉션)
 * - Compact Height(<=740px, iPhone SE 등): clamp() 기반 밀도 축소로 모든 CTA가 끼지 않게 배치
 * - Regular(>=768px, 태블릿·데스크톱): 2단(좌: 그림자·위치 정보, 우: 탭·제목·액션·힌트) + 하단 전체 폭 근거·컬렉션
 * - 유물명·공식 설명·원본 사진은 절대 노출하지 않는다(스포일러 방지).
 */

import { motion } from "motion/react";
import Link from "next/link";
import { GENRANK_ATTRIBUTION } from "@/lib/attribution";
import type { DrawSuccessPayload } from "@/lib/server/snapshot-store";
import { DataEvidenceBadge } from "./DataEvidenceBadge";
import { LocalCollectionSummary } from "./LocalCollectionSummary";

export type RoomFilterValue = "all" | "청자실" | "분청사기·백자실";

interface StepOneArtifactProps {
  artifact: DrawSuccessPayload;
  selectedRoom: RoomFilterValue;
  hintLevel: 0 | 1 | 2;
  noticeMessage: string | null;
  onChangeRoom: (room: RoomFilterValue) => void;
  onOpenHintDialog: () => void;
  onFound: () => void;
  onOpenMissingDialog: () => void;
  onOpenOneMinuteTrial: () => void;
}

const ROOM_OPTIONS: Array<{ value: RoomFilterValue; label: string }> = [
  { value: "all", label: "열린 전시실 전체" },
  { value: "청자실", label: "청자실" },
  { value: "분청사기·백자실", label: "분청사기·백자실" },
];

export function StepOneArtifact({
  artifact,
  selectedRoom,
  hintLevel,
  noticeMessage,
  onChangeRoom,
  onOpenHintDialog,
  onFound,
  onOpenMissingDialog,
  onOpenOneMinuteTrial,
}: StepOneArtifactProps) {
  const { evidence } = artifact;
  const { cross_analysis: cross, genrank_meta: meta } = evidence;
  const openGallerySummary = evidence.open_galleries
    .map((g) => `${g.gallery_name} ${g.eligible_count}점`)
    .join(" · ");

  return (
    <motion.section
      key={artifact.artifact_id}
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22, ease: "easeOut" }}
      className="screen-content discover-grid"
      aria-labelledby="step-one-heading"
    >
      <div className="discover-header">
        <nav className="room-tabs" aria-label="열린 전시실 선택">
          {ROOM_OPTIONS.map((opt) => {
            const isActive = selectedRoom === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                className={isActive ? "room-tab room-tab-active" : "room-tab"}
                aria-pressed={isActive}
                onClick={() => onChangeRoom(opt.value)}
              >
                {opt.label}
              </button>
            );
          })}
        </nav>

        <header className="headline-block">
          <h1 id="step-one-heading" className="headline">
            AI가 말하지 않은
            <br />
            한 점입니다
          </h1>
        </header>
      </div>

      <div className="silhouette-stage discover-stage">
        <img
          src={artifact.silhouette_url}
          alt="오늘 찾아볼 유물의 실루엣"
          width={184}
          height={184}
          className="silhouette-img"
        />
        <div className="stage-caption">
          <p className="caption-main">이 그림자를 찾아보세요</p>
          <p className="caption-sub">{artifact.room_label}</p>
        </div>
      </div>

      <div className="discover-actions">
        {noticeMessage ? (
          <p className="inline-notice" role="status" aria-live="polite">
            {noticeMessage}
          </p>
        ) : null}

        <div className="action-stack">
          <button type="button" className="btn-primary" onClick={onFound}>
            찾았어요
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={onOpenOneMinuteTrial}
          >
            지금 여기서 1분 해 보기
          </button>
        </div>

        <div className="discovery-utility-row">
          <button type="button" className="text-btn" onClick={onOpenHintDialog}>
            {hintLevel === 0 ? "힌트 보기 (시대 · 위치)" : `힌트 다시 보기 (${hintLevel}단계)`}
          </button>
          <button
            type="button"
            className="text-btn text-btn-muted"
            onClick={onOpenMissingDialog}
          >
            전시실에 없어요
          </button>
        </div>
      </div>

      <aside className="evidence-block" aria-labelledby="evidence-summary-heading">
        <div className="evidence-header">
          <h2 id="evidence-summary-heading" className="evidence-heading">
            데이터 교차 분석 근거 · 국립중앙박물관
          </h2>
          <p className="evidence-lead">
            설치와 로그인 없이 GenRank AI 추천 답변에서 빠진 열린 전시실 유물 한 점을 그림자로
            찾아, 휴대폰을 엎어 둔 채 바라보는 모바일 웹앱입니다.
          </p>
        </div>

        <DataEvidenceBadge meta={meta} />

        <dl className="evidence-grid evidence-grid-quad">
          <div className="evidence-metric">
            <dt className="evidence-metric-label">AI 언급 유물 중 열린 전시실 비율</dt>
            <dd className="evidence-metric-value num-tabular">
              {cross.ai_mentioned_in_open_rate_percent}%
            </dd>
            <dd className="evidence-metric-note num-tabular">
              AI 언급 {cross.ai_mentioned_total}종 중 도자 열린실{" "}
              {cross.ai_mentioned_in_target_open_galleries}종({cross.ai_mentioned_in_target_rate_percent}
              %) · 대표 구역 편중 {cross.ai_mentioned_outside_target_rate_percent}%
            </dd>
          </div>

          <div className="evidence-metric">
            <dt className="evidence-metric-label">AI 미언급 비율 · 열린 후보</dt>
            <dd className="evidence-metric-value num-tabular">
              {cross.unmentioned_share_percent}% ({cross.unmentioned_open_verified_count}점)
            </dd>
            <dd className="evidence-metric-note num-tabular">
              이번 주 AI가 한 번도 말하지 않은 14일 현장 확인 유물
            </dd>
          </div>

          <div className="evidence-metric">
            <dt className="evidence-metric-label">닫힌 전시실 제외 · 안내 누락</dt>
            <dd className="evidence-metric-value num-tabular">
              {cross.closed_galleries_active_count}곳 · {cross.closed_gallery_omission_rate_percent}%
            </dd>
            <dd className="evidence-metric-note num-tabular">
              AI 답변 {cross.total_ai_answers_checked}편 중 휴실 안내{" "}
              {cross.answers_mentioning_closed_count}편
            </dd>
          </div>

          <div className="evidence-metric">
            <dt className="evidence-metric-label">현재 조건 후보</dt>
            <dd className="evidence-metric-value num-tabular">
              {evidence.active_eligible_count}점
            </dd>
            <dd className="evidence-metric-note num-tabular">
              {evidence.active_filter_label} · 미감상 {evidence.active_unseen_count}점
            </dd>
          </div>
        </dl>

        <div className="evidence-footer">
          <p className="evidence-meta-line num-tabular">
            열린 전시실: {openGallerySummary}
            {cross.top_concentrated_gallery
              ? ` · AI 최다 편중 구역: ${cross.top_concentrated_gallery} (${cross.top_concentrated_share_percent}%)`
              : ""}
            {" · "}측정 주 {evidence.week_start} (누적 {evidence.measured_week_count}주) ·{" "}
            {evidence.refresh_schedule_label}
          </p>
          <div className="evidence-links">
            <Link
              href={`/gap/nmk/${encodeURIComponent(evidence.week_start)}`}
              className="evidence-link"
            >
              주별 교차 분석 · 선정 예시 보기
            </Link>
            {evidence.verified_source_url ? (
              <a
                href={evidence.verified_source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="evidence-link"
              >
                {GENRANK_ATTRIBUTION.sourceLinkLabel}
              </a>
            ) : (
              <span className="evidence-fallback-note">{evidence.source_fallback_note}</span>
            )}
          </div>
        </div>
      </aside>

      <LocalCollectionSummary
        weekStart={evidence.week_start}
        totalEligibleCount={evidence.ai_unmentioned_candidates_count}
        nextRefreshDate={meta.next_refresh_date}
        daysUntilNextRefresh={meta.days_until_next_refresh}
      />
    </motion.section>
  );
}
