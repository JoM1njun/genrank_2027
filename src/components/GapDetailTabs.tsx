"use client";

import Link from "next/link";
import { useId, useRef, useState } from "react";
import { GENRANK_ATTRIBUTION } from "@/lib/attribution";
import { resolveSafeSourceQuestionUrl } from "@/lib/genrankLinks";
import { DataStateNotice } from "./DataStateNotice";

export interface GapMentionedItem {
  name: string;
  mention_count: number;
  source_question_urls?: string[];
}

export interface GapClosedGalleryItem {
  gallery_name: string;
  closed_until: string;
  mentioned_in_ai_answers: boolean;
  reason?: string;
}

export interface GapSampleOpenArtifact {
  id: string;
  title: string;
  gallery_name: string;
  era: string;
}

interface GapDetailTabsProps {
  measuredWeekLabel: string;
  lastSyncedAt?: string | null;
  aiMentionedArtifacts: GapMentionedItem[];
  closedGalleries: GapClosedGalleryItem[];
  openTargetGalleries: string[];
  eligibleUnmentionedCount: number;
  sampleArtifacts?: GapSampleOpenArtifact[];
}

type TabKey = "mentioned" | "closed" | "open";

const TAB_ORDER: TabKey[] = ["mentioned", "closed", "open"];

/**
 * 이번 주 빈틈 하단 3개 상세 목록용 Apple HIG Segmented Control 탭
 * - 기본은 첫 번째 탭('AI 언급 유물')만 펼쳐 모바일 스크롤 피로도를 줄인다.
 * - 모든 탭 버튼은 최소 44px 터치 타깃 + 좌우 방향키/Home/End 키보드 내비게이션을 지원한다.
 * - 각 행은 '제목(강조) / 상태 배지(점+짧은 라벨) / 메타(측정 주·출처)' 2줄 이내로 정리한다.
 */
export function GapDetailTabs({
  measuredWeekLabel,
  lastSyncedAt,
  aiMentionedArtifacts,
  closedGalleries,
  openTargetGalleries,
  eligibleUnmentionedCount,
  sampleArtifacts = [],
}: GapDetailTabsProps) {
  const [activeTab, setActiveTab] = useState<TabKey>("mentioned");
  const baseId = useId();
  const tabRefs = useRef<Record<TabKey, HTMLButtonElement | null>>({
    mentioned: null,
    closed: null,
    open: null,
  });

  const tabs: Array<{
    key: TabKey;
    label: string;
    count: number;
    tone: "neutral" | "warn" | "open";
  }> = [
    {
      key: "mentioned",
      label: "AI 언급",
      count: aiMentionedArtifacts.length,
      tone: "neutral",
    },
    {
      key: "closed",
      label: "닫힌 전시실",
      count: closedGalleries.length,
      tone: "warn",
    },
    {
      key: "open",
      label: "열린 전시실",
      count: eligibleUnmentionedCount,
      tone: "open",
    },
  ];

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, key: TabKey) => {
    const currentIndex = TAB_ORDER.indexOf(key);
    let nextIndex = -1;
    if (event.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % TAB_ORDER.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (currentIndex - 1 + TAB_ORDER.length) % TAB_ORDER.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = TAB_ORDER.length - 1;
    }
    if (nextIndex >= 0) {
      event.preventDefault();
      const nextKey = TAB_ORDER[nextIndex];
      setActiveTab(nextKey);
      tabRefs.current[nextKey]?.focus();
    }
  };

  return (
    <section className="gap-tabs-section" aria-label="세부 목록 전환">
      <div className="segmented-control" role="tablist" aria-label="빈틈 상세 목록">
        {tabs.map((tab) => {
          const isSelected = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              ref={(el) => {
                tabRefs.current[tab.key] = el;
              }}
              id={`${baseId}-tab-${tab.key}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={`${baseId}-panel-${tab.key}`}
              tabIndex={isSelected ? 0 : -1}
              className={
                isSelected ? "segmented-tab segmented-tab-active" : "segmented-tab"
              }
              onClick={() => setActiveTab(tab.key)}
              onKeyDown={(e) => handleKeyDown(e, tab.key)}
            >
              <span className="segmented-tab-label">{tab.label}</span>
              <span
                className={
                  tab.tone === "warn" && tab.count > 0
                    ? "segmented-tab-count segmented-tab-count-warn num-tabular"
                    : tab.tone === "open"
                      ? "segmented-tab-count segmented-tab-count-open num-tabular"
                      : "segmented-tab-count num-tabular"
                }
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: AI 답변에 나온 유물 */}
      <div
        id={`${baseId}-panel-mentioned`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-mentioned`}
        hidden={activeTab !== "mentioned"}
        className="gap-tabpanel"
      >
        <p className="gap-panel-lead">
          AI 추천 답변에 이미 등장해 이번 주 후보에서 제외한 유물입니다.
        </p>
        {aiMentionedArtifacts.length === 0 ? (
          <DataStateNotice
            state="empty"
            layout="banner"
            message="이번 측정 주에 집계된 AI 언급 유물 목록이 비어 있습니다."
            lastSyncedAt={lastSyncedAt}
            switchRoomHref="/"
            switchRoomLabel="다른 전시실 보기"
          />
        ) : (
          <ul className="gap-compact-list">
            {aiMentionedArtifacts.map((artifact) => {
              const verifiedUrl = resolveSafeSourceQuestionUrl(
                artifact.source_question_urls?.[0]
              );
              return (
                <li key={artifact.name} className="gap-compact-row">
                  <div className="gap-compact-top">
                    <span className="gap-row-title">{artifact.name}</span>
                    <span className="status-pill status-pill-neutral">
                      <span className="status-dot status-dot-neutral" aria-hidden="true" />
                      후보 제외
                    </span>
                  </div>
                  <div className="gap-compact-meta num-tabular">
                    <span>
                      {artifact.mention_count}회 언급 · {measuredWeekLabel} ·{" "}
                      {GENRANK_ATTRIBUTION.footerLabel}
                    </span>
                    {verifiedUrl ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <a
                          href={verifiedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="gap-row-link"
                        >
                          {GENRANK_ATTRIBUTION.sourceLinkLabel}
                        </a>
                      </>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Tab 2: 현재 닫힌 전시실 */}
      <div
        id={`${baseId}-panel-closed`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-closed`}
        hidden={activeTab !== "closed"}
        className="gap-tabpanel"
      >
        <p className="gap-panel-lead">
          휴실 기간 중 헛걸음을 막기 위해 자동으로 제외한 전시실입니다.
        </p>
        {closedGalleries.length === 0 ? (
          <DataStateNotice
            state="empty"
            layout="banner"
            message="현재 휴실로 제외된 전시실이 없습니다."
            lastSyncedAt={lastSyncedAt}
            switchRoomHref="/"
            switchRoomLabel="다른 전시실 보기"
          />
        ) : (
          <ul className="gap-compact-list">
            {closedGalleries.map((gallery) => (
              <li key={gallery.gallery_name} className="gap-compact-row">
                <div className="gap-compact-top">
                  <span className="gap-row-title">{gallery.gallery_name}</span>
                  <span
                    className={
                      gallery.mentioned_in_ai_answers
                        ? "status-pill status-pill-neutral"
                        : "status-pill status-pill-warn"
                    }
                  >
                    <span
                      className={
                        gallery.mentioned_in_ai_answers
                          ? "status-dot status-dot-neutral"
                          : "status-dot status-dot-warn"
                      }
                      aria-hidden="true"
                    />
                    {gallery.mentioned_in_ai_answers ? "휴실 · AI 안내" : "AI 안내 누락"}
                  </span>
                </div>
                <p className="gap-compact-meta num-tabular">
                  {gallery.closed_until}까지 휴실
                  {gallery.reason ? ` · ${gallery.reason}` : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Tab 3: 지금 열려 있는 1차 대상 전시실 */}
      <div
        id={`${baseId}-panel-open`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-open`}
        hidden={activeTab !== "open"}
        className="gap-tabpanel"
      >
        <p className="gap-panel-lead num-tabular">
          {openTargetGalleries.join(" · ")}에서 AI가 말하지 않은 현장 확인 유물{" "}
          <strong className="accent-strong">{eligibleUnmentionedCount}점</strong>을 바로 찾을 수
          있습니다.
        </p>
        {sampleArtifacts.length > 0 ? (
          <ul
            className="gap-compact-list"
            aria-label="열린 전시실 주요 미언급 소장품 상세 링크"
          >
            {sampleArtifacts.map((sample) => (
              <li key={sample.id} className="gap-compact-row-link-wrap">
                <Link
                  href={`/artifact/${encodeURIComponent(sample.id)}`}
                  className="gap-compact-row-link"
                >
                  <div className="gap-compact-top">
                    <span className="gap-row-title">{sample.title}</span>
                    <span className="status-pill status-pill-open">
                      <span className="status-dot status-dot-open" aria-hidden="true" />
                      지금 열림
                    </span>
                  </div>
                  <span className="gap-compact-meta">
                    {sample.gallery_name} · {sample.era} · 소장품 상세
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="gap-compact-list">
            {openTargetGalleries.map((galleryName) => (
              <li key={galleryName} className="gap-compact-row">
                <div className="gap-compact-top">
                  <span className="gap-row-title">{galleryName}</span>
                  <span className="status-pill status-pill-open">
                    <span className="status-dot status-dot-open" aria-hidden="true" />
                    지금 열림
                  </span>
                </div>
                <p className="gap-compact-meta">
                  1차 열린 대상 전시실 · {measuredWeekLabel}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
