/**
 * 단순 비율을 넘어 교차 비교 근거를 생성하는 서버 전용 비교 인사이트 헬퍼
 *
 * 원칙:
 * - 모든 수치와 문장은 실제 스냅샷·라이브 API·휴실표·14일 현장 확인표·needs_check 큐에서
 *   결정론적으로 계산하며, 유물 설명을 AI로 창작하지 않는다.
 * - 생성된 비교 문장은 /artifact/[id]와 주간 빈틈 리포트(/gap/[museum]/[week], /gaps/[week])에
 *   표시하며 홈(/) 본문에는 길게 늘어놓지 않는다(DESIGN.md 1.1절).
 */

import type { GalleryClosureRule } from "./gallery-closures.ts";
import { isGalleryClosed } from "./gallery-closures.ts";
import type { ArtifactSnapshotItem } from "./snapshot.ts";

export interface ComparativeInsightItem {
  id:
    | "open_vs_unmentioned"
    | "ai_unavailable_and_closure"
    | "concentration_contrast"
    | "gallery_context";
  label: string;
  headline_metric: string;
  comparison_sentence: string;
  basis_metrics: string;
  tone: "primary" | "status" | "neutral";
}

export interface ComparativeInsightsSummary {
  measured_week: string;
  /** 열린 1차 대상 전시실 전체 현장 확인 유물 수 */
  open_gallery_total_verified_count: number;
  /** 열린 1차 대상 전시실 내 AI 미언급 유물 수 */
  open_gallery_unmentioned_count: number;
  /** 열린 1차 대상 전시실 내 AI 미언급 비율(%) */
  open_gallery_unmentioned_ratio_percent: number;
  /** AI 언급 유물 전체 종수 */
  ai_mentioned_total_count: number;
  /** AI 언급 유물 중 현재 휴관 전시실 소속 종수 */
  ai_mentioned_closed_gallery_count: number;
  /** AI 언급 유물 중 현장 교체('없어요') 확인 대상 종수 */
  ai_mentioned_needs_check_count: number;
  /** AI 언급 유물 중 휴관·교체 대상 합계(중복 제거) */
  ai_mentioned_unavailable_count: number;
  /** AI 언급 유물 중 휴관·교체 대상 비율(%) */
  ai_mentioned_unavailable_rate_percent: number;
  /** 현재 열린 대상 전시실 내 현장 교체('없어요') 확인 대기 총 건수 */
  active_needs_check_count: number;
  /** 화면 표시용 비교 인사이트 목록 */
  items: ComparativeInsightItem[];
}

export interface BuildComparativeInsightsParams {
  measuredWeek: string;
  aiMentionedItems: Array<{
    name: string;
    mention_count: number;
    gallery_name: string;
    is_phase1_target: boolean;
  }>;
  /** 1차 열린 전시실 전체 소장품(AI 언급·needs_check 포함) */
  openGalleryAllArtifacts: ArtifactSnapshotItem[];
  /** 4중 필터 통과한 미언급 열린 후보 풀 */
  eligibleUnmentionedPool: ArtifactSnapshotItem[];
  /** 현재 활성 휴실 전시실 규칙 */
  closures: GalleryClosureRule[];
  /** 현재 현장 교체('없어요') 확인 큐에 등록된 유물 ID 집합 */
  needsCheckArtifactIds: ReadonlySet<string>;
  /** 현재 현장 교체('없어요') 확인 큐에 등록된 유물명 정규화 키 집합 */
  needsCheckNormalizedTitles: ReadonlySet<string>;
  /** 엔티티명 정규화 함수 */
  normalizeKey: (value: string) => string;
  referenceDate: Date | string;
  openTargetGalleries: readonly string[];
  totalAiAnswersChecked: number;
  answersMentioningClosed: number;
  /** /artifact/[id] 상세 페이지에서 특정 소장품·전시실 맥락 비교를 추가할 때 전달 */
  focusArtifact?: {
    title: string;
    gallery_name: string;
    verified_at: string;
    mentioned_by_ai: boolean;
  };
}

function normalizeGalleryKey(value: string): string {
  return value.replace(/\s+/g, "").replace(/[·・\-_/()]/g, "").toLowerCase();
}

function isSameGallery(a: string, b: string): boolean {
  const na = normalizeGalleryKey(a);
  const nb = normalizeGalleryKey(b);
  return na === nb || na.includes(nb) || nb.includes(na);
}

/**
 * 교차 비교 인사이트 생성 헬퍼
 * - "열린 전시실 내 미언급 유물 수 vs 전체 확인 유물 수"
 * - "AI 언급 유물 중 휴관·교체 확인 대상 비율"
 * - "대표 구역 언급 집중 횟수 vs 열린 전시실 미언급 후보 수"
 * - (선택) 특정 소장품 전시실 맥락 비교
 */
export function buildComparativeInsights(
  params: BuildComparativeInsightsParams
): ComparativeInsightsSummary {
  const aiTotal = params.aiMentionedItems.length;
  const openTotalVerified = params.openGalleryAllArtifacts.length;
  const openUnmentioned = params.eligibleUnmentionedPool.length;
  const openUnmentionedRatio =
    openTotalVerified > 0
      ? Math.round((openUnmentioned / openTotalVerified) * 100)
      : 0;

  let aiClosedCount = 0;
  let aiNeedsCheckCount = 0;
  let aiUnavailableCount = 0;
  let aiInTargetCount = 0;
  let totalMentionHits = 0;
  let outsideMentionHits = 0;

  const outsideGalleryNames = new Set<string>();

  for (const item of params.aiMentionedItems) {
    const hits = Math.max(1, item.mention_count);
    totalMentionHits += hits;

    const closed = isGalleryClosed(
      item.gallery_name,
      params.closures,
      params.referenceDate
    );
    const inNeedsCheck = params.needsCheckNormalizedTitles.has(
      params.normalizeKey(item.name)
    );

    if (closed) aiClosedCount += 1;
    if (inNeedsCheck) aiNeedsCheckCount += 1;
    if (closed || inNeedsCheck) aiUnavailableCount += 1;

    if (item.is_phase1_target) {
      aiInTargetCount += 1;
    } else {
      outsideMentionHits += hits;
      outsideGalleryNames.add(item.gallery_name);
    }
  }

  const aiUnavailableRate =
    aiTotal > 0 ? Math.round((aiUnavailableCount / aiTotal) * 100) : 0;

  const activeClosedGalleries = params.closures.filter((rule) =>
    isGalleryClosed(rule.gallery_name, params.closures, params.referenceDate)
  );
  const activeClosedCount = activeClosedGalleries.length;
  const openGalleryNamesLabel = params.openTargetGalleries.join("·");

  const openNeedsCheckCount = params.openGalleryAllArtifacts.filter((a) =>
    params.needsCheckArtifactIds.has(a.id)
  ).length;

  const outsideHitsRate =
    totalMentionHits > 0
      ? Math.round((outsideMentionHits / totalMentionHits) * 100)
      : 0;
  const outsideSummary =
    outsideGalleryNames.size > 0
      ? Array.from(outsideGalleryNames).slice(0, 3).join("·")
      : "대표 구역";

  const items: ComparativeInsightItem[] = [];

  // 1) 열린 전시실 내 미언급 유물 수 vs 전체 확인 유물 수 (+ AI 언급 종수 대비)
  const multipleLabel =
    aiInTargetCount > 0
      ? `${(openUnmentioned / aiInTargetCount).toFixed(openUnmentioned % aiInTargetCount === 0 ? 0 : 1)}배`
      : null;

  items.push({
    id: "open_vs_unmentioned",
    label: "열린 전시실 미언급 유물 vs 전체 확인 수",
    headline_metric: `${openUnmentioned} / ${openTotalVerified}점 (${openUnmentionedRatio}%)`,
    comparison_sentence:
      aiInTargetCount > 0
        ? `지금 열려 있는 ${openGalleryNamesLabel}에서 현장 확인된 전체 ${openTotalVerified}점 중 AI가 말하지 않은 유물은 ${openUnmentioned}점(${openUnmentionedRatio}%)으로, 같은 구역에서 AI가 언급한 ${aiInTargetCount}종보다 ${multipleLabel} 많습니다.`
        : `지금 열려 있는 ${openGalleryNamesLabel}에서 현장 확인된 전체 ${openTotalVerified}점 중 ${openUnmentioned}점(${openUnmentionedRatio}%)이 이번 주 AI 답변에 한 번도 등장하지 않았습니다.`,
    basis_metrics: `측정 주 ${params.measuredWeek} · 열린 확인 ${openTotalVerified}점 · 미언급 후보 ${openUnmentioned}점 · 구역 내 AI 언급 ${aiInTargetCount}종 · 현장 교체 대기 ${openNeedsCheckCount}건`,
    tone: "primary",
  });

  // 2) AI 언급 유물 중 휴관·교체 비율 vs 실제 휴실 전시실 안내 비교
  const aiUnavailableSentence =
    aiUnavailableCount > 0
      ? `AI가 추천한 유물 ${aiTotal}종 중 ${aiUnavailableCount}종(${aiUnavailableRate}%)이 현재 휴관 전시실(${aiClosedCount}종) 또는 현장 교체 확인 대상(${aiNeedsCheckCount}종)에 해당합니다.`
      : `AI가 언급한 ${aiTotal}종 가운데 직접 휴관·교체 확인 대상은 0종(0%)이지만, 실제 상설전시실 ${activeClosedCount}곳이 휴실 중인데도 AI 답변 ${params.totalAiAnswersChecked}편 중 ${params.answersMentioningClosed}편만 휴실을 안내했습니다.`;

  items.push({
    id: "ai_unavailable_and_closure",
    label: "AI 언급 유물 휴관·교체 비율과 휴실 안내 대조",
    headline_metric:
      aiUnavailableCount > 0
        ? `${aiUnavailableCount} / ${aiTotal}종 (${aiUnavailableRate}%)`
        : `${aiUnavailableCount} / ${aiTotal}종 · 휴실 안내 ${params.answersMentioningClosed}/${params.totalAiAnswersChecked}편`,
    comparison_sentence: aiUnavailableSentence,
    basis_metrics: `측정 주 ${params.measuredWeek} · AI 언급 ${aiTotal}종(휴관 ${aiClosedCount}·교체 ${aiNeedsCheckCount}) · 활성 휴실 ${activeClosedCount}곳 · AI 휴실 안내 ${params.answersMentioningClosed}/${params.totalAiAnswersChecked}편`,
    tone:
      aiUnavailableCount > 0 ||
      (activeClosedCount > 0 &&
        params.answersMentioningClosed < params.totalAiAnswersChecked)
        ? "status"
        : "neutral",
  });

  // 3) 대표 구역 언급 횟수 집중 vs 열린 전시실 미언급 후보 대비
  items.push({
    id: "concentration_contrast",
    label: "대표 구역 언급 집중 vs 열린 후보 분포",
    headline_metric: `대표 구역 ${outsideMentionHits}/${totalMentionHits}회 (${outsideHitsRate}%)`,
    comparison_sentence: `AI 답변의 전체 언급 ${totalMentionHits}회 중 ${outsideMentionHits}회(${outsideHitsRate}%)가 ${outsideSummary}에 집중된 사이, 열려 있는 ${openGalleryNamesLabel}에는 AI 미언급 후보 ${openUnmentioned}점이 고르게 남아 있습니다.`,
    basis_metrics: `측정 주 ${params.measuredWeek} · 전체 언급 ${totalMentionHits}회 · 대표 구역 ${outsideMentionHits}회 · 1차 열린 구역 언급 ${totalMentionHits - outsideMentionHits}회`,
    tone: outsideHitsRate >= 50 ? "status" : "neutral",
  });

  // 4) /artifact/[id] 전용: 해당 유물이 놓인 전시실 맥락 비교
  if (params.focusArtifact) {
    const focusGallery = params.focusArtifact.gallery_name;
    const galleryAllCount = params.openGalleryAllArtifacts.filter((a) =>
      isSameGallery(a.gallery_name, focusGallery)
    ).length;
    const galleryUnmentionedCount = params.eligibleUnmentionedPool.filter((a) =>
      isSameGallery(a.gallery_name, focusGallery)
    ).length;
    const galleryAiCount = params.aiMentionedItems.filter((item) =>
      isSameGallery(item.gallery_name, focusGallery)
    ).length;
    const galleryNeedsCheck = params.openGalleryAllArtifacts.filter(
      (a) =>
        isSameGallery(a.gallery_name, focusGallery) &&
        params.needsCheckArtifactIds.has(a.id)
    ).length;
    const galleryShareOfOpen =
      openUnmentioned > 0
        ? Math.round((galleryUnmentionedCount / openUnmentioned) * 100)
        : 0;

    items.unshift({
      id: "gallery_context",
      label: `${focusGallery} 내 미언급 유물 vs 전체 비교`,
      headline_metric: `${galleryUnmentionedCount} / ${galleryAllCount}점 (전체 후보의 ${galleryShareOfOpen}%)`,
      comparison_sentence: `${focusGallery}의 현장 확인 유물 ${galleryAllCount}점 중 ${galleryUnmentionedCount}점이 AI 미언급 후보(같은 실 AI 언급 ${galleryAiCount}종)이며, 열린 전체 미언급 후보 ${openUnmentioned}점 가운데 ${galleryShareOfOpen}%를 차지합니다.`,
      basis_metrics: `측정 주 ${params.measuredWeek} · ${focusGallery} 확인 ${galleryAllCount}점 · 미언급 ${galleryUnmentionedCount}점 · AI 언급 ${galleryAiCount}종 · 교체 대기 ${galleryNeedsCheck}건 · 확인일 ${params.focusArtifact.verified_at}`,
      tone: "primary",
    });
  }

  return {
    measured_week: params.measuredWeek,
    open_gallery_total_verified_count: openTotalVerified,
    open_gallery_unmentioned_count: openUnmentioned,
    open_gallery_unmentioned_ratio_percent: openUnmentionedRatio,
    ai_mentioned_total_count: aiTotal,
    ai_mentioned_closed_gallery_count: aiClosedCount,
    ai_mentioned_needs_check_count: aiNeedsCheckCount,
    ai_mentioned_unavailable_count: aiUnavailableCount,
    ai_mentioned_unavailable_rate_percent: aiUnavailableRate,
    active_needs_check_count: openNeedsCheckCount,
    items,
  };
}
