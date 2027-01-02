/**
 * 서버 스냅샷·현장 확인표·needs_check 큐 통합 읽기/쓰기 및 도메인 서비스
 *
 * 원칙:
 * - 모든 Route Handler와 SSR 페이지는 실시간 외부 API를 절대 호출하지 않고
 *   본 모듈을 통해 로컬 스냅샷(data/snapshots/)과 현장 확인표(data/seed/)만 읽는다.
 * - API 키는 본 모듈에서 읽지도, 반환하지도 않는다.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  GENRANK_ATTRIBUTION,
  calculateMeasuredWeekCount,
  createFooterAttributionSlot,
  createMetricAttribution,
  resolveSafeSourceQuestionUrl,
  type FooterAttributionSlot,
  type MetricAttribution,
} from "../attribution.ts";
import {
  buildGenRankSyncMetadata,
  buildResponseDataMeta,
  probeGenRankLiveCached,
  type GenRankSyncMetadata,
  type LiveGenRankProbeResult,
  type ResponseDataMeta,
} from "./genrank-live.ts";
import {
  buildComparativeInsights,
  type ComparativeInsightsSummary,
} from "./comparative-insights.ts";
import { detectBrokenGenRankUrls } from "./genrank-links.ts";
import { isArtifactExcludedByAi, normalizeEntityKey } from "./entity-normalizer.ts";
import {
  FIELD_VERIFICATION_MAX_AGE_DAYS,
  type FieldVerificationRecord,
  type FieldVerificationTable,
  isFieldVerificationValid,
} from "./field-verification.ts";
import {
  DEFAULT_GALLERY_CLOSURES,
  type GalleryClosureRule,
  type GalleryClosuresConfig,
  PHASE1_OPEN_GALLERIES,
  findMatchingClosure,
  isGalleryClosed,
} from "./gallery-closures.ts";
import type {
  ArtifactSnapshotItem,
  ExcludedEntitiesSnapshot,
  GenRankWeeklyGapsSnapshot,
  MuseumArtifactsSnapshot,
} from "./snapshot.ts";

export interface NeedsCheckQueueEntry {
  artifact_id: string;
  museum_id: string;
  title: string;
  gallery_name: string;
  status: "not_found";
  needs_check: true;
  reported_at: string;
  last_reported_at: string;
  report_count: number;
  reason: string;
}

export interface NeedsCheckQueueFile {
  schema_version: string;
  updated_at: string;
  entries: NeedsCheckQueueEntry[];
}

export type DrawRelaxationMode = "none" | "all_open_rooms" | "seen";

export interface DrawRelaxationOption {
  step: number;
  mode: DrawRelaxationMode | "one_minute_trial";
  label: string;
  description: string;
  query_hint: string | null;
  available_count: number;
}

export interface GalleryConcentrationRow {
  gallery_name: string;
  is_open: boolean;
  is_phase1_target: boolean;
  ai_mentioned_count: number;
  ai_mention_total_hits: number;
  ai_mention_share_percent: number;
  unmentioned_open_count: number;
}

export interface CrossAnalysisInsights {
  ai_mentioned_total: number;
  ai_mentioned_in_open_galleries: number;
  ai_mentioned_in_open_rate_percent: number;
  ai_mentioned_in_target_open_galleries: number;
  ai_mentioned_in_target_rate_percent: number;
  ai_mentioned_outside_target_count: number;
  ai_mentioned_outside_target_rate_percent: number;
  unmentioned_open_verified_count: number;
  unmentioned_share_percent: number;
  closed_galleries_active_count: number;
  total_ai_answers_checked: number;
  answers_mentioning_closed_count: number;
  closed_gallery_omission_rate_percent: number;
  gallery_concentration: GalleryConcentrationRow[];
  top_concentrated_gallery: string | null;
  top_concentrated_share_percent: number;
}

export interface FeaturedAnalysisSample {
  artifact_id: string;
  title: string;
  era: string;
  dimensions: string;
  material: string;
  gallery_name: string;
  floor: string;
  room_label: string;
  verified_at: string;
  silhouette_url: string;
  official_page_url: string;
  selection_reasons: Array<{
    step: string;
    status: string;
    detail: string;
  }>;
}

export interface DrawEvidenceSummary {
  week_start: string;
  measured_week_count: number;
  snapshot_mode: "live" | "seed-fallback";
  refresh_schedule_label: string;
  ai_mentioned_artifacts_count: number;
  ai_unmentioned_candidates_count: number;
  ai_unmentioned_rate_percent: number;
  closed_galleries_excluded_count: number;
  total_ai_answers_checked: number;
  answers_mentioning_closed_galleries: number;
  open_galleries: Array<{
    gallery_name: string;
    eligible_count: number;
    unseen_count: number;
  }>;
  active_filter_label: string;
  active_eligible_count: number;
  active_unseen_count: number;
  verified_source_url: string | null;
  source_fallback_note: string;
  genrank_meta: GenRankSyncMetadata;
  cross_analysis: CrossAnalysisInsights;
}

/**
 * GET /api/draw 성공 페이로드 (이름·설명·원본 사진 철저히 비공개)
 */
export interface DrawSuccessPayload {
  ok: true;
  artifact_id: string;
  silhouette_url: string;
  silhouette_png_url: string | null;
  room_label: string;
  gallery_name: string;
  floor: string;
  hints: {
    era: string;
    location: string | null;
  };
  remaining_count: number;
  relaxed_mode: DrawRelaxationMode;
  week_start: string;
  source_question_url: string;
  attribution: FooterAttributionSlot;
  data_meta: ResponseDataMeta;
  evidence: DrawEvidenceSummary;
}

export interface DrawShortagePayload {
  ok: false;
  code:
    | "ROOM_CLOSED"
    | "ALL_SEEN_IN_ROOM"
    | "ALL_SEEN_GLOBAL"
    | "NO_FRESH_VERIFIED_CANDIDATES"
    | "SNAPSHOT_UNAVAILABLE";
  message: string;
  requested_room: string | null;
  open_galleries: string[];
  relaxation_options: DrawRelaxationOption[];
  week_start: string;
  source_question_url: string;
  attribution: FooterAttributionSlot;
  data_meta: ResponseDataMeta;
  evidence: DrawEvidenceSummary;
}

export type DrawResult = DrawSuccessPayload | DrawShortagePayload;

export interface ArtifactRevealPayload {
  ok: true;
  artifact_id: string;
  museum_id: string;
  museum_name: string;
  room_label: string;
  title: string;
  era: string;
  dimensions: string;
  material: string;
  description: string;
  description_available: boolean;
  description_notice: string | null;
  official_page_url: string;
  image_url: string | null;
  free_use_verified: boolean;
  image_license_note: string | null;
  silhouette_url: string | null;
  week_start: string;
  source_question_url: string;
  attribution: FooterAttributionSlot;
  data_meta: ResponseDataMeta;
}

export interface ArtifactDetailPageData {
  artifact_id: string;
  museum_id: string;
  museum_name: string;
  gallery_name: string;
  floor: string;
  room_label: string;
  is_gallery_open: boolean;
  mentioned_by_ai: boolean;
  verified_at: string;
  verification_valid: boolean;
  title: string;
  era: string;
  dimensions: string;
  material: string;
  location_hint: string | null;
  description: string;
  description_available: boolean;
  description_notice: string | null;
  official_page_url: string;
  image_url: string | null;
  free_use_verified: boolean;
  image_license_note: string | null;
  silhouette_url: string;
  week_start: string;
  first_measured_week: string;
  measured_week_count: number;
  refresh_schedule_label: string;
  closed_galleries_excluded_count: number;
  ai_mentioned_artifacts_count: number;
  unmentioned_open_verified_count: number;
  unmentioned_share_percent: number;
  ai_mentioned_outside_target_rate_percent: number;
  closed_gallery_omission_rate_percent: number;
  gallery_ai_mentioned_count: number;
  gallery_unmentioned_count: number;
  closed_galleries_summary: Array<{
    gallery_name: string;
    closed_until: string;
    reason: string;
  }>;
  ai_mention_reason: string;
  genrank_meta: GenRankSyncMetadata;
  data_meta: ResponseDataMeta;
  comparative_insights: ComparativeInsightsSummary;
  adjacent_artifacts: Array<{ id: string; title: string; gallery_name: string }>;
  metric_attribution: MetricAttribution;
  attribution: FooterAttributionSlot;
}

export interface MissingReportResult {
  ok: true;
  reported_artifact_id: string;
  needs_check_recorded: true;
  queue_entry: NeedsCheckQueueEntry;
  replacement: DrawSuccessPayload | null;
  replacement_shortage: DrawShortagePayload | null;
  data_meta: ResponseDataMeta;
  message: string;
}

export interface WeeklyGapMuseumDetail {
  museum_id: string;
  museum_name: string;
  ai_mentioned_artifacts: Array<{
    name: string;
    mention_count: number;
    aliases: string[];
    source_question_urls: string[];
  }>;
  closed_galleries: Array<{
    gallery_name: string;
    closed_until: string;
    partial: boolean;
    reason: string;
    mentioned_in_ai_answers: boolean;
  }>;
  open_target_galleries: string[];
  eligible_unmentioned_count: number;
  total_ai_answers_checked: number;
  answers_mentioning_closed_galleries: number;
  closed_gallery_coverage_percent: number;
  genrank_meta: GenRankSyncMetadata;
  cross_analysis: CrossAnalysisInsights;
  comparative_insights: ComparativeInsightsSummary;
  featured_analysis_sample: FeaturedAnalysisSample | null;
  metric_attribution: MetricAttribution;
}

export interface WeeklyGapResponsePayload {
  ok: true;
  week_start: string;
  first_measured_week: string;
  measured_week_count: number;
  generated_at: string;
  available_weeks: string[];
  museums: WeeklyGapMuseumDetail[];
  data_meta: ResponseDataMeta;
  attribution: FooterAttributionSlot;
}

function getWorkspaceRoot(cwd?: string): string {
  return cwd ?? process.cwd();
}

function readJsonFile<T>(filePath: string): T | null {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  const raw = fs.readFileSync(filePath, "utf8");
  return JSON.parse(raw) as T;
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tempPath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  fs.renameSync(tempPath, filePath);
}

export function loadMuseumArtifactsSnapshot(cwd?: string): MuseumArtifactsSnapshot | null {
  const filePath = path.join(getWorkspaceRoot(cwd), "data", "snapshots", "nmk-artifacts.json");
  return readJsonFile<MuseumArtifactsSnapshot>(filePath);
}

export function loadExcludedEntitiesSnapshot(cwd?: string): ExcludedEntitiesSnapshot | null {
  const filePath = path.join(getWorkspaceRoot(cwd), "data", "snapshots", "excluded_entities.json");
  return readJsonFile<ExcludedEntitiesSnapshot>(filePath);
}

export function loadGalleryClosures(cwd?: string): GalleryClosureRule[] {
  const filePath = path.join(getWorkspaceRoot(cwd), "data", "seed", "gallery-closures.json");
  const config = readJsonFile<GalleryClosuresConfig>(filePath);
  return config?.closures ?? DEFAULT_GALLERY_CLOSURES;
}

export function loadFieldVerificationMap(cwd?: string): Map<string, FieldVerificationRecord> {
  const filePath = path.join(getWorkspaceRoot(cwd), "data", "seed", "field-verification.seed.json");
  const table = readJsonFile<FieldVerificationTable>(filePath);
  const map = new Map<string, FieldVerificationRecord>();
  for (const record of table?.records ?? []) {
    map.set(record.artifact_id, record);
  }
  return map;
}

export function getNeedsCheckQueuePath(cwd?: string): string {
  // Vercel Serverless 런타임은 프로젝트 디렉터리가 읽기 전용이므로 /tmp 사용
  if (process.env.VERCEL === "1" && !cwd) {
    return path.join("/tmp", "needs-check-queue.local.json");
  }
  return path.join(getWorkspaceRoot(cwd), "data", "snapshots", "needs-check-queue.local.json");
}

export function loadNeedsCheckQueue(cwd?: string): NeedsCheckQueueFile {
  const filePath = getNeedsCheckQueuePath(cwd);
  return (
    readJsonFile<NeedsCheckQueueFile>(filePath) ?? {
      schema_version: "1.0.0",
      updated_at: new Date().toISOString(),
      entries: [],
    }
  );
}

function getPrimarySourceQuestionUrl(excludedSnap: ExcludedEntitiesSnapshot | null): string {
  const isLiveVerified = excludedSnap?.mode === "live";
  for (const item of excludedSnap?.excluded_entities ?? []) {
    for (const candidate of item.source_question_urls ?? []) {
      const safe = resolveSafeSourceQuestionUrl(candidate, { isLiveVerified });
      if (safe) {
        return safe;
      }
    }
  }
  return GENRANK_ATTRIBUTION.siteUrl;
}

function normalizeGalleryMatch(value: string): string {
  return value.replace(/\s+/g, "").replace(/[·・\-_/()]/g, "").toLowerCase();
}

function matchesRequestedRoom(artifactGallery: string, requestedRoom: string | null): boolean {
  if (!requestedRoom || requestedRoom === "all") {
    return true;
  }
  const a = normalizeGalleryMatch(artifactGallery);
  const b = normalizeGalleryMatch(requestedRoom);
  return a === b || a.includes(b) || b.includes(a);
}

function formatRoomLabel(artifact: ArtifactSnapshotItem): string {
  const floorPrefix = artifact.floor ? `${artifact.floor} ` : "";
  return `${floorPrefix}${artifact.gallery_name} 어딘가 · 지금 열림`;
}

function pickFromCandidates(
  candidates: ArtifactSnapshotItem[],
  deterministicSeed?: string | null
): ArtifactSnapshotItem {
  if (candidates.length === 1) {
    return candidates[0];
  }
  if (deterministicSeed && deterministicSeed.trim().length > 0) {
    const hash = crypto.createHash("sha256").update(deterministicSeed.trim()).digest();
    const index = hash.readUInt32BE(0) % candidates.length;
    return candidates[index];
  }
  return candidates[crypto.randomInt(0, candidates.length)];
}

/**
 * 4대 기준(열린 전시실 + 14일 현장 확인 + GenRank 제외 목록 미포함 + needs_check 미포함)을
 * 적용한 기본 적격 유물 풀을 계산한다.
 */
function evaluateBaseEligiblePool(params: {
  artifacts: ArtifactSnapshotItem[];
  closures: GalleryClosureRule[];
  fieldMap: Map<string, FieldVerificationRecord>;
  needsCheckIds: Set<string>;
  excludedKeys: Set<string>;
  referenceDate: Date | string;
}): ArtifactSnapshotItem[] {
  const result: ArtifactSnapshotItem[] = [];

  for (const artifact of params.artifacts) {
    // 1) 열린 전시실 검사
    if (!artifact.is_gallery_open || isGalleryClosed(artifact.gallery_name, params.closures, params.referenceDate)) {
      continue;
    }

    // 2) needs_check 실시간 큐 검사 ("없어요" 신고 항목 즉시 제외)
    if (params.needsCheckIds.has(artifact.id)) {
      continue;
    }

    // 3) 14일 이내 현장 확인표 검사
    const fieldRecord = params.fieldMap.get(artifact.id);
    if (fieldRecord) {
      const check = isFieldVerificationValid(
        fieldRecord,
        params.referenceDate,
        FIELD_VERIFICATION_MAX_AGE_DAYS
      );
      if (!check.valid) {
        continue;
      }
    } else {
      const fallbackRecord: FieldVerificationRecord = {
        artifact_id: artifact.id,
        museum_id: artifact.museum_id,
        title: artifact.title,
        gallery_name: artifact.gallery_name,
        floor: artifact.floor,
        verified_at: artifact.verification.verified_at,
        status: artifact.verification.status,
        needs_check: artifact.verification.needs_check,
      };
      if (!isFieldVerificationValid(fallbackRecord, params.referenceDate, FIELD_VERIFICATION_MAX_AGE_DAYS).valid) {
        continue;
      }
    }

    // 4) GenRank excluded_entities 미포함 검사
    if (artifact.mentioned_by_ai || isArtifactExcludedByAi(artifact.title, params.excludedKeys)) {
      continue;
    }

    result.push(artifact);
  }

  return result;
}

function loadLatestWeeklyGapSnapshot(cwd?: string): GenRankWeeklyGapsSnapshot | null {
  const filePath = path.join(
    getWorkspaceRoot(cwd),
    "data",
    "snapshots",
    "genrank-weekly-gaps.json"
  );
  return readJsonFile<GenRankWeeklyGapsSnapshot>(filePath);
}

/**
 * 국립중앙박물관 대표 AI 언급 유물의 공식 상설전시실 매핑 (교차 분석용)
 * - 실제 스냅샷/API에서 수집된 AI 언급 엔티티명과 휴실 전시실 목록·열린 전시실 후보를
 *   동적으로 대조하기 위한 기준 테이블이다.
 */
const NMK_ENTITY_GALLERY_MAP: Array<{ match: RegExp; gallery_name: string }> = [
  { match: /반가사유상|금동미륵/i, gallery_name: "사유의 방" },
  { match: /경천사지|십층석탑|10층석탑/i, gallery_name: "역사의 길" },
  { match: /신라금관|황남대총|천마총/i, gallery_name: "선사·고대관 신라실" },
  { match: /청자/i, gallery_name: "청자실" },
  { match: /백자|달항아리|분청사기/i, gallery_name: "분청사기·백자실" },
  { match: /금동대향로|백제/i, gallery_name: "선사·고대관 백제실" },
  { match: /감산사|불교조각|철조여래|약사여래/i, gallery_name: "불교조각실" },
  { match: /금속공예|범종|은입사/i, gallery_name: "금속공예실" },
  { match: /불교회화|괘불/i, gallery_name: "불교회화실" },
  { match: /목칠|나전/i, gallery_name: "목칠공예실" },
  { match: /서화|김홍도|신윤복|정선/i, gallery_name: "서화실 일부" },
];

function resolveGalleryForAiEntity(entityName: string): string {
  const compact = entityName.replace(/\s+/g, "");
  for (const rule of NMK_ENTITY_GALLERY_MAP) {
    if (rule.match.test(compact) || rule.match.test(entityName)) {
      return rule.gallery_name;
    }
  }
  return "기타 상설전시실";
}

function buildCrossAnalysisInsights(params: {
  aiMentionedItems: Array<{ name: string; mention_count: number }>;
  basePool: ArtifactSnapshotItem[];
  closures: GalleryClosureRule[];
  referenceDate: Date | string;
  totalAiAnswersChecked: number;
  answersMentioningClosed: number;
}): CrossAnalysisInsights {
  const aiMentionedTotal = params.aiMentionedItems.length;
  const totalMentionHits = params.aiMentionedItems.reduce(
    (sum, item) => sum + Math.max(1, item.mention_count),
    0
  );

  let aiMentionedInOpen = 0;
  let aiMentionedInTarget = 0;

  const galleryAgg = new Map<
    string,
    {
      gallery_name: string;
      is_open: boolean;
      is_phase1_target: boolean;
      ai_mentioned_count: number;
      ai_mention_total_hits: number;
      unmentioned_open_count: number;
    }
  >();

  // 1차 대상 열린 전시실 기본 등록
  for (const targetGallery of PHASE1_OPEN_GALLERIES) {
    const unmentionedCount = params.basePool.filter((a) =>
      matchesRequestedRoom(a.gallery_name, targetGallery)
    ).length;
    galleryAgg.set(targetGallery, {
      gallery_name: targetGallery,
      is_open: !isGalleryClosed(targetGallery, params.closures, params.referenceDate),
      is_phase1_target: true,
      ai_mentioned_count: 0,
      ai_mention_total_hits: 0,
      unmentioned_open_count: unmentionedCount,
    });
  }

  for (const item of params.aiMentionedItems) {
    const galleryName = resolveGalleryForAiEntity(item.name);
    const isOpen = !isGalleryClosed(galleryName, params.closures, params.referenceDate);
    const isTarget = PHASE1_OPEN_GALLERIES.some((g) => matchesRequestedRoom(galleryName, g));

    if (isOpen) aiMentionedInOpen += 1;
    if (isOpen && isTarget) aiMentionedInTarget += 1;

    const existing = galleryAgg.get(galleryName);
    if (existing) {
      existing.ai_mentioned_count += 1;
      existing.ai_mention_total_hits += Math.max(1, item.mention_count);
    } else {
      galleryAgg.set(galleryName, {
        gallery_name: galleryName,
        is_open: isOpen,
        is_phase1_target: isTarget,
        ai_mentioned_count: 1,
        ai_mention_total_hits: Math.max(1, item.mention_count),
        unmentioned_open_count: 0,
      });
    }
  }

  const galleryConcentration: GalleryConcentrationRow[] = Array.from(galleryAgg.values())
    .map((row) => ({
      ...row,
      ai_mention_share_percent:
        totalMentionHits > 0
          ? Math.round((row.ai_mention_total_hits / totalMentionHits) * 100)
          : 0,
    }))
    .sort((a, b) => {
      if (b.ai_mention_share_percent !== a.ai_mention_share_percent) {
        return b.ai_mention_share_percent - a.ai_mention_share_percent;
      }
      return b.unmentioned_open_count - a.unmentioned_open_count;
    });

  const topRow = galleryConcentration.find((r) => r.ai_mentioned_count > 0) ?? null;

  const activeClosedCount = params.closures.filter((rule) =>
    isGalleryClosed(rule.gallery_name, params.closures, params.referenceDate)
  ).length;

  const unmentionedCount = params.basePool.length;
  const denom = unmentionedCount + aiMentionedTotal;
  const outsideTargetCount = Math.max(0, aiMentionedTotal - aiMentionedInTarget);
  const aiInTargetRate =
    aiMentionedTotal > 0 ? Math.round((aiMentionedInTarget / aiMentionedTotal) * 100) : 0;

  return {
    ai_mentioned_total: aiMentionedTotal,
    ai_mentioned_in_open_galleries: aiMentionedInOpen,
    ai_mentioned_in_open_rate_percent:
      aiMentionedTotal > 0 ? Math.round((aiMentionedInOpen / aiMentionedTotal) * 100) : 0,
    ai_mentioned_in_target_open_galleries: aiMentionedInTarget,
    ai_mentioned_in_target_rate_percent: aiInTargetRate,
    ai_mentioned_outside_target_count: outsideTargetCount,
    ai_mentioned_outside_target_rate_percent:
      aiMentionedTotal > 0 ? 100 - aiInTargetRate : 0,
    unmentioned_open_verified_count: unmentionedCount,
    unmentioned_share_percent: denom > 0 ? Math.round((unmentionedCount / denom) * 100) : 0,
    closed_galleries_active_count: activeClosedCount,
    total_ai_answers_checked: params.totalAiAnswersChecked,
    answers_mentioning_closed_count: params.answersMentioningClosed,
    closed_gallery_omission_rate_percent:
      params.totalAiAnswersChecked > 0
        ? Math.round(
            ((params.totalAiAnswersChecked - params.answersMentioningClosed) /
              params.totalAiAnswersChecked) *
              100
          )
        : 0,
    gallery_concentration: galleryConcentration,
    top_concentrated_gallery: topRow?.gallery_name ?? null,
    top_concentrated_share_percent: topRow?.ai_mention_share_percent ?? 0,
  };
}

function buildFeaturedAnalysisSample(params: {
  basePool: ArtifactSnapshotItem[];
  fieldMap: Map<string, FieldVerificationRecord>;
  crossAnalysis: CrossAnalysisInsights;
  weekStart: string;
}): FeaturedAnalysisSample | null {
  const sample = params.basePool[0];
  if (!sample) return null;

  const verifiedAt =
    params.fieldMap.get(sample.id)?.verified_at ?? sample.verification.verified_at;
  const silhouetteUrl =
    sample.silhouette_svg_url ?? sample.silhouette_png_url ?? `/silhouettes/${sample.id}.svg`;

  return {
    artifact_id: sample.id,
    title: sample.title,
    era: sample.era,
    dimensions: sample.dimensions,
    material: sample.material,
    gallery_name: sample.gallery_name,
    floor: sample.floor,
    room_label: `${sample.floor} ${sample.gallery_name}`,
    verified_at: verifiedAt,
    silhouette_url: silhouetteUrl,
    official_page_url: sample.official_page_url,
    selection_reasons: [
      {
        step: "1. GenRank AI 언급 제외 대조",
        status: "미언급 통과",
        detail: `측정 주 ${params.weekStart} 기준 AI 답변 언급 유물 ${params.crossAnalysis.ai_mentioned_total}종과 정규화 키가 겹치지 않습니다.`,
      },
      {
        step: "2. 휴실 전시실 자동 제외 대조",
        status: "열린 전시실",
        detail: `현재 닫힌 전시실 ${params.crossAnalysis.closed_galleries_active_count}곳에 해당하지 않는 ${sample.floor} ${sample.gallery_name} 소장품입니다.`,
      },
      {
        step: "3. 14일 현장 전시 확인",
        status: "유효 통과",
        detail: `최근 현장 확인일 ${verifiedAt} 기준 상설 전시 중이며 '없어요' 미확인 큐에 등록되지 않았습니다.`,
      },
      {
        step: "4. 박물관 공식 메타데이터 검증",
        status: "원문 연결",
        detail: `${sample.museum_name} 공식 소장품 정보(${sample.era})와 원문 페이지가 연결되어 AI 생성 설명 없이 제공합니다.`,
      },
    ],
  };
}

function buildDrawEvidenceSummary(params: {
  basePool: ArtifactSnapshotItem[];
  requestedRoom: string | null;
  seenSet: Set<string>;
  excludedSnap: ExcludedEntitiesSnapshot | null;
  gapSnap: GenRankWeeklyGapsSnapshot | null;
  closures: GalleryClosureRule[];
  referenceDate: Date | string;
  weekStart: string;
  sourceQuestionUrl: string;
  liveProbe?: LiveGenRankProbeResult | null;
}): DrawEvidenceSummary {
  const isLiveVerified = Boolean(params.liveProbe?.ok) || params.excludedSnap?.mode === "live";
  const firstMeasuredWeek =
    params.gapSnap?.first_measured_week ??
    params.excludedSnap?.first_measured_week ??
    GENRANK_ATTRIBUTION.baselineWeekStart;
  const measuredWeekCount = calculateMeasuredWeekCount(firstMeasuredWeek, params.weekStart);

  const nmkGap =
    params.gapSnap?.museums.find((m) => m.museum_id === "nmk") ?? params.gapSnap?.museums[0];

  const entityMap = new Map<string, { name: string; mention_count: number }>();
  for (const item of params.excludedSnap?.excluded_entities ?? []) {
    if (item.category === "museum") continue;
    entityMap.set(item.normalized_key, {
      name: item.canonical,
      mention_count: item.mention_count,
    });
  }
  for (const canonical of params.liveProbe?.mentioned_canonicals ?? []) {
    const key = normalizeEntityKey(canonical);
    if (key && !entityMap.has(key)) {
      entityMap.set(key, { name: canonical, mention_count: 1 });
    }
  }
  const aiMentionedItems = Array.from(entityMap.values());

  const totalAiAnswersChecked =
    params.liveProbe?.ok && params.liveProbe.total_questions_count > 0
      ? Math.max(params.liveProbe.total_questions_count, nmkGap?.total_ai_answers_checked ?? 0)
      : (nmkGap?.total_ai_answers_checked ?? 0);
  const answersMentioningClosed = nmkGap?.answers_mentioning_closed_galleries ?? 0;

  const crossAnalysis = buildCrossAnalysisInsights({
    aiMentionedItems,
    basePool: params.basePool,
    closures: params.closures,
    referenceDate: params.referenceDate,
    totalAiAnswersChecked,
    answersMentioningClosed,
  });

  const openGalleries = PHASE1_OPEN_GALLERIES.map((galleryName) => {
    const galleryItems = params.basePool.filter((a) =>
      matchesRequestedRoom(a.gallery_name, galleryName)
    );
    const unseenItems = galleryItems.filter((a) => !params.seenSet.has(a.id));
    return {
      gallery_name: galleryName,
      eligible_count: galleryItems.length,
      unseen_count: unseenItems.length,
    };
  });

  const activePool = params.basePool.filter((a) =>
    matchesRequestedRoom(a.gallery_name, params.requestedRoom)
  );
  const activeUnseen = activePool.filter((a) => !params.seenSet.has(a.id));

  const genrankMeta = buildGenRankSyncMetadata({
    liveProbe: params.liveProbe ?? null,
    snapshotWeekStart: params.weekStart,
    snapshotGeneratedAt:
      params.excludedSnap?.generated_at ??
      params.gapSnap?.generated_at ??
      new Date().toISOString(),
    snapshotQuestionsCount: nmkGap?.total_ai_answers_checked ?? 0,
    snapshotMentionedCount: aiMentionedItems.length,
    referenceDate:
      params.referenceDate instanceof Date
        ? params.referenceDate
        : new Date(params.referenceDate),
  });

  const effectiveSourceUrl =
    genrankMeta.live_verified_urls[0] ?? params.sourceQuestionUrl;

  return {
    week_start: genrankMeta.week_start,
    measured_week_count: measuredWeekCount,
    snapshot_mode: isLiveVerified ? "live" : "seed-fallback",
    refresh_schedule_label: GENRANK_ATTRIBUTION.refreshScheduleLabel,
    ai_mentioned_artifacts_count: crossAnalysis.ai_mentioned_total,
    ai_unmentioned_candidates_count: crossAnalysis.unmentioned_open_verified_count,
    ai_unmentioned_rate_percent: crossAnalysis.unmentioned_share_percent,
    closed_galleries_excluded_count: crossAnalysis.closed_galleries_active_count,
    total_ai_answers_checked: crossAnalysis.total_ai_answers_checked,
    answers_mentioning_closed_galleries: crossAnalysis.answers_mentioning_closed_count,
    open_galleries: openGalleries,
    active_filter_label:
      params.requestedRoom && params.requestedRoom !== "all"
        ? params.requestedRoom
        : "열린 전시실 전체",
    active_eligible_count: activePool.length,
    active_unseen_count: activeUnseen.length,
    verified_source_url: resolveSafeSourceQuestionUrl(effectiveSourceUrl, {
      isLiveVerified,
    }),
    source_fallback_note: GENRANK_ATTRIBUTION.sourceFallbackNote,
    genrank_meta: genrankMeta,
    cross_analysis: crossAnalysis,
  };
}

/**
 * 1. GET /api/draw 핵심 서비스
 */
export function drawOneArtifact(params: {
  room?: string | null;
  inviteId?: string | null;
  seenIds?: Iterable<string>;
  relax?: DrawRelaxationMode;
  seed?: string | null;
  referenceDate?: Date | string;
  cwd?: string;
  liveProbe?: LiveGenRankProbeResult | null;
}): DrawResult {
  const cwd = getWorkspaceRoot(params.cwd);
  const referenceDate = params.referenceDate ?? new Date();
  const requestedRoom = params.room && params.room.trim().length > 0 ? params.room.trim() : null;
  const inviteId = params.inviteId && params.inviteId.trim().length > 0 ? params.inviteId.trim() : null;
  const relax: DrawRelaxationMode = params.relax ?? "none";
  const seenSet = new Set(Array.from(params.seenIds ?? []).map((id) => id.trim()).filter(Boolean));

  const museumSnap = loadMuseumArtifactsSnapshot(cwd);
  const excludedSnap = loadExcludedEntitiesSnapshot(cwd);
  const gapSnap = loadLatestWeeklyGapSnapshot(cwd);
  const closures = loadGalleryClosures(cwd);
  const fieldMap = loadFieldVerificationMap(cwd);
  const needsCheckQueue = loadNeedsCheckQueue(cwd);
  const needsCheckIds = new Set(
    needsCheckQueue.entries.filter((e) => e.needs_check).map((e) => e.artifact_id)
  );

  const weekStart =
    (params.liveProbe?.ok && params.liveProbe.week_start) ||
    excludedSnap?.week_start ||
    museumSnap?.week_start ||
    GENRANK_ATTRIBUTION.baselineWeekStart;
  const sourceQuestionUrl =
    (params.liveProbe?.ok && params.liveProbe.verified_question_urls[0]) ||
    getPrimarySourceQuestionUrl(excludedSnap);
  const attribution = createFooterAttributionSlot(weekStart);

  const excludedKeys = new Set(
    (excludedSnap?.excluded_entities ?? [])
      .filter((e) => e.category !== "museum")
      .map((e) => e.normalized_key)
  );
  for (const canonical of params.liveProbe?.mentioned_canonicals ?? []) {
    const key = normalizeEntityKey(canonical);
    if (key) excludedKeys.add(key);
  }

  const basePool = museumSnap
    ? evaluateBaseEligiblePool({
        artifacts: museumSnap.artifacts,
        closures,
        fieldMap,
        needsCheckIds,
        excludedKeys,
        referenceDate,
      })
    : [];

  const evidence = buildDrawEvidenceSummary({
    basePool,
    requestedRoom,
    seenSet,
    excludedSnap,
    gapSnap,
    closures,
    referenceDate,
    weekStart,
    sourceQuestionUrl,
    liveProbe: params.liveProbe ?? null,
  });

  const dataMeta = buildResponseDataMeta({
    syncMeta: evidence.genrank_meta,
    measuredWeekCount: evidence.measured_week_count,
    generationPipeline:
      "GenRank AI 언급 제외 교차 + 열린 전시실·14일 현장 확인·needs_check 필터로 후보 산정",
  });

  // 그림자 초대 링크(?invite=...) 진입 시 이름·설명은 여전히 숨기고 해당 유물 실루엣만 반환
  if (inviteId && museumSnap) {
    const invited = museumSnap.artifacts.find((a) => a.id === inviteId);
    if (invited && invited.is_gallery_open && !isGalleryClosed(invited.gallery_name, closures, referenceDate)) {
      const silhouetteUrl =
        invited.silhouette_svg_url ??
        invited.silhouette_png_url ??
        `/silhouettes/${invited.id}.svg`;
      return {
        ok: true,
        artifact_id: invited.id,
        silhouette_url: silhouetteUrl,
        silhouette_png_url: invited.silhouette_png_url,
        room_label: formatRoomLabel(invited),
        gallery_name: invited.gallery_name,
        floor: invited.floor,
        hints: {
          era: invited.era,
          location: invited.location_hint,
        },
        remaining_count: Math.max(0, basePool.length - 1),
        relaxed_mode: "none",
        week_start: weekStart,
        source_question_url: sourceQuestionUrl,
        attribution,
        data_meta: dataMeta,
        evidence,
      };
    }
  }

  if (!museumSnap || museumSnap.artifacts.length === 0) {
    return {
      ok: false,
      code: "SNAPSHOT_UNAVAILABLE",
      message: "아직 전시 유물 스냅샷이 준비되지 않았습니다. 잠시 후 다시 시도해 주세요.",
      requested_room: requestedRoom,
      open_galleries: [...PHASE1_OPEN_GALLERIES],
      relaxation_options: [
        {
          step: 1,
          mode: "one_minute_trial",
          label: "지금 여기서 1분 체험하기",
          description: "박물관 밖에서도 대표 그림자로 1분 바라보기를 체험할 수 있습니다.",
          query_hint: null,
          available_count: 0,
        },
      ],
      week_start: weekStart,
      source_question_url: sourceQuestionUrl,
      attribution,
      data_meta: dataMeta,
      evidence,
    };
  }

  // 요청 전시실 자체가 휴실 대상인 경우 명확히 안내
  if (requestedRoom && requestedRoom !== "all") {
    const matchedClosure = findMatchingClosure(requestedRoom, closures, referenceDate);
    if (matchedClosure) {
      const openUnseenCount = basePool.filter((a) => !seenSet.has(a.id)).length;

      return {
        ok: false,
        code: "ROOM_CLOSED",
        message: `${matchedClosure.gallery_name}은(는) ${matchedClosure.closed_until}까지 휴실 중입니다. 지금 열려 있는 ${PHASE1_OPEN_GALLERIES.join("·")}에서 한 점을 골라 보세요.`,
        requested_room: requestedRoom,
        open_galleries: [...PHASE1_OPEN_GALLERIES],
        relaxation_options: [
          {
            step: 1,
            mode: "all_open_rooms",
            label: "지금 열린 전시실에서 고르기",
            description: `${PHASE1_OPEN_GALLERIES.join("·")}의 전시 중 유물 중에서 한 점을 추천합니다.`,
            query_hint: "/api/draw?relax=all_open_rooms",
            available_count: openUnseenCount,
          },
          {
            step: 2,
            mode: "one_minute_trial",
            label: "지금 여기서 1분 체험하기",
            description: "이동 없이 현재 자리에서 1분 바라보기를 먼저 체험해 보세요.",
            query_hint: null,
            available_count: basePool.length,
          },
        ],
        week_start: weekStart,
        source_question_url: sourceQuestionUrl,
        attribution,
        data_meta: dataMeta,
        evidence,
      };
    }
  }

  const roomPool = basePool.filter((a) => matchesRequestedRoom(a.gallery_name, requestedRoom));
  const strictCandidates = roomPool.filter((a) => !seenSet.has(a.id));
  const allOpenUnseenCandidates = basePool.filter((a) => !seenSet.has(a.id));

  let activePool: ArtifactSnapshotItem[] = strictCandidates;
  let appliedRelax: DrawRelaxationMode = "none";

  if (activePool.length === 0 && relax === "all_open_rooms") {
    activePool = allOpenUnseenCandidates;
    appliedRelax = "all_open_rooms";
  } else if (activePool.length === 0 && relax === "seen") {
    activePool = roomPool.length > 0 ? roomPool : basePool;
    appliedRelax = "seen";
  }

  if (activePool.length > 0) {
    const selected = pickFromCandidates(activePool, params.seed);
    const silhouetteUrl =
      selected.silhouette_svg_url ??
      selected.silhouette_png_url ??
      `/silhouettes/${selected.id}.svg`;

    return {
      ok: true,
      artifact_id: selected.id,
      silhouette_url: silhouetteUrl,
      silhouette_png_url: selected.silhouette_png_url,
      room_label: formatRoomLabel(selected),
      gallery_name: selected.gallery_name,
      floor: selected.floor,
      hints: {
        era: selected.era,
        location: selected.location_hint,
      },
      remaining_count: Math.max(0, activePool.length - 1),
      relaxed_mode: appliedRelax,
      week_start: weekStart,
      source_question_url: sourceQuestionUrl,
      attribution,
      data_meta: dataMeta,
      evidence,
    };
  }

  // 후보 부족 시 단계적 완화 옵션 및 친절한 오류 안내 생성
  const relaxationOptions: DrawRelaxationOption[] = [];
  let stepNo = 1;

  if (requestedRoom && requestedRoom !== "all" && allOpenUnseenCandidates.length > 0) {
    relaxationOptions.push({
      step: stepNo++,
      mode: "all_open_rooms",
      label: "다른 열린 전시실까지 넓혀서 뽑기",
      description: `선택하신 전시실의 새 후보를 모두 보셨습니다. 열려 있는 ${PHASE1_OPEN_GALLERIES.join("·")} 전체에서 아직 안 본 한 점을 골라 드립니다.`,
      query_hint: `/api/draw?relax=all_open_rooms${seenSet.size > 0 ? `&seen=${encodeURIComponent(Array.from(seenSet).join(","))}` : ""}`,
      available_count: allOpenUnseenCandidates.length,
    });
  }

  const reseePoolCount = roomPool.length > 0 ? roomPool.length : basePool.length;
  if (reseePoolCount > 0) {
    relaxationOptions.push({
      step: stepNo++,
      mode: "seen",
      label: "이미 본 유물도 포함해 다시 뽑기",
      description: "오늘 보신 유물을 포함해 지금 열린 전시실의 검증된 후보 중에서 다시 한 점을 고릅니다.",
      query_hint: `/api/draw?relax=seen${requestedRoom ? `&room=${encodeURIComponent(requestedRoom)}` : ""}`,
      available_count: reseePoolCount,
    });
  }

  relaxationOptions.push({
    step: stepNo,
    mode: "one_minute_trial",
    label: "지금 여기서 1분 체험하기",
    description: "전시실 이동이 어렵거나 현장 확인이 갱신되는 동안 1분 체험 모드로 바라보기를 경험할 수 있습니다.",
    query_hint: null,
    available_count: museumSnap.artifacts.length,
  });

  if (basePool.length === 0) {
    return {
      ok: false,
      code: "NO_FRESH_VERIFIED_CANDIDATES",
      message:
        "현재 14일 이내 현장 전시가 확인된 열린 전시실 후보가 부족합니다. 현장 확인표가 갱신되기 전까지 1분 체험을 이용하실 수 있습니다.",
      requested_room: requestedRoom,
      open_galleries: [...PHASE1_OPEN_GALLERIES],
      relaxation_options: relaxationOptions,
      week_start: weekStart,
      source_question_url: sourceQuestionUrl,
      attribution,
      data_meta: dataMeta,
      evidence,
    };
  }

  if (requestedRoom && requestedRoom !== "all" && allOpenUnseenCandidates.length > 0) {
    return {
      ok: false,
      code: "ALL_SEEN_IN_ROOM",
      message: `${requestedRoom}에서 AI가 말하지 않은 유물을 모두 만나보셨습니다. 다른 열린 전시실로 넓혀서 한 점을 더 찾아보실 수 있습니다.`,
      requested_room: requestedRoom,
      open_galleries: [...PHASE1_OPEN_GALLERIES],
      relaxation_options: relaxationOptions,
      week_start: weekStart,
      source_question_url: sourceQuestionUrl,
      attribution,
      data_meta: dataMeta,
      evidence,
    };
  }

  return {
    ok: false,
    code: "ALL_SEEN_GLOBAL",
    message:
      "이번 주 열린 전시실의 모든 후보를 이미 만나보셨습니다. 다시 보고 싶은 유물을 포함해 새로 뽑거나, 새 주 갱신 뒤 다시 방문해 주세요.",
    requested_room: requestedRoom,
    open_galleries: [...PHASE1_OPEN_GALLERIES],
    relaxation_options: relaxationOptions,
    week_start: weekStart,
    source_question_url: sourceQuestionUrl,
    attribution,
    data_meta: dataMeta,
    evidence,
  };
}

/**
 * 유물 ID 목록 (sitemap.xml 및 고유 상세 페이지 생성용)
 */
export function listArtifactIds(cwd?: string): string[] {
  const museumSnap = loadMuseumArtifactsSnapshot(getWorkspaceRoot(cwd));
  if (!museumSnap) {
    return [];
  }
  return museumSnap.artifacts.map((a) => a.id);
}

/**
 * 주별 빈틈 리포트(/gap/[museum]/[week]) 하단 내부 링크용 열린 전시실 대표 소장품 목록
 */
export function listSampleOpenArtifacts(
  limit = 4,
  cwd?: string
): Array<{ id: string; title: string; gallery_name: string; era: string }> {
  const museumSnap = loadMuseumArtifactsSnapshot(getWorkspaceRoot(cwd));
  if (!museumSnap) {
    return [];
  }
  const openItems = museumSnap.artifacts.filter(
    (a) => a.is_gallery_open && !a.mentioned_by_ai
  );
  const byGallery = new Map<string, ArtifactSnapshotItem[]>();
  for (const item of openItems) {
    const bucket = byGallery.get(item.gallery_name) ?? [];
    bucket.push(item);
    byGallery.set(item.gallery_name, bucket);
  }
  const result: Array<{ id: string; title: string; gallery_name: string; era: string }> = [];
  const buckets = Array.from(byGallery.values());
  let round = 0;
  while (result.length < limit && buckets.some((b) => round < b.length)) {
    for (const bucket of buckets) {
      if (round < bucket.length && result.length < limit) {
        const a = bucket[round];
        result.push({
          id: a.id,
          title: a.title,
          gallery_name: a.gallery_name,
          era: a.era,
        });
      }
    }
    round += 1;
  }
  return result;
}

/**
 * 유물별 고유 상세/공유 SSR 페이지 (/artifact/[id]) 데이터 조회
 * - 박물관 공식 소장품 정보, 현장 확인 상태, GenRank 측정 주 및 출처 폴백을 함께 반환한다.
 * - AI로 생성한 설명은 절대 포함하지 않는다.
 */
export function getArtifactDetailPageData(
  artifactId: string,
  cwd?: string,
  liveProbe?: LiveGenRankProbeResult | null,
  invalidUrls?: ReadonlySet<string>
): ArtifactDetailPageData | null {
  const root = getWorkspaceRoot(cwd);
  const museumSnap = loadMuseumArtifactsSnapshot(root);
  if (!museumSnap) {
    return null;
  }

  const targetIndex = museumSnap.artifacts.findIndex((item) => item.id === artifactId);
  if (targetIndex < 0) {
    return null;
  }
  const target = museumSnap.artifacts[targetIndex];

  const excludedSnap = loadExcludedEntitiesSnapshot(root);
  const gapSnap = loadLatestWeeklyGapSnapshot(root);
  const closures = loadGalleryClosures(root);
  const fieldMap = loadFieldVerificationMap(root);

  const weekStart =
    (liveProbe?.ok && liveProbe.week_start) ||
    excludedSnap?.week_start ||
    museumSnap.week_start ||
    GENRANK_ATTRIBUTION.baselineWeekStart;
  const firstMeasuredWeek =
    gapSnap?.first_measured_week ??
    excludedSnap?.first_measured_week ??
    GENRANK_ATTRIBUTION.baselineWeekStart;
  const measuredWeekCount = calculateMeasuredWeekCount(firstMeasuredWeek, weekStart);
  const isLiveVerified = Boolean(liveProbe?.ok) || excludedSnap?.mode === "live";
  const rawSourceUrl =
    (liveProbe?.ok && liveProbe.verified_question_urls[0]) ||
    getPrimarySourceQuestionUrl(excludedSnap);
  const verifiedSourceUrl = resolveSafeSourceQuestionUrl(rawSourceUrl, { isLiveVerified });

  const referenceDate = new Date();
  const activeClosedRules = closures.filter((rule) =>
    isGalleryClosed(rule.gallery_name, closures, referenceDate)
  );
  const closedCount = activeClosedRules.length;
  const excludedKeys = new Set(
    (excludedSnap?.excluded_entities ?? [])
      .filter((e) => e.category !== "museum")
      .map((e) => e.normalized_key)
  );
  for (const canonical of liveProbe?.mentioned_canonicals ?? []) {
    const key = normalizeEntityKey(canonical);
    if (key) excludedKeys.add(key);
  }
  const aiMentionedCount = excludedKeys.size;
  const mentionedByAi =
    target.mentioned_by_ai || isArtifactExcludedByAi(target.title, excludedKeys);

  const nmkGap =
    gapSnap?.museums.find((m) => m.museum_id === target.museum_id) ?? gapSnap?.museums[0];

  const needsCheckQueue = loadNeedsCheckQueue(root);
  const needsCheckIds = new Set(
    needsCheckQueue.entries.filter((e) => e.needs_check).map((e) => e.artifact_id)
  );
  const eligiblePool = evaluateBaseEligiblePool({
    artifacts: museumSnap.artifacts,
    closures,
    fieldMap,
    needsCheckIds,
    excludedKeys,
    referenceDate,
  });
  const aiMentionedForCrossMap = new Map<string, { name: string; mention_count: number }>();
  for (const e of excludedSnap?.excluded_entities ?? []) {
    if (e.category === "museum") continue;
    aiMentionedForCrossMap.set(e.normalized_key, {
      name: e.canonical,
      mention_count: e.mention_count,
    });
  }
  for (const canonical of liveProbe?.mentioned_canonicals ?? []) {
    const key = normalizeEntityKey(canonical);
    if (key && !aiMentionedForCrossMap.has(key)) {
      aiMentionedForCrossMap.set(key, { name: canonical, mention_count: 1 });
    }
  }
  const aiMentionedForCross = Array.from(aiMentionedForCrossMap.values());
  const crossInsights = buildCrossAnalysisInsights({
    aiMentionedItems: aiMentionedForCross,
    basePool: eligiblePool,
    closures,
    referenceDate,
    totalAiAnswersChecked: nmkGap?.total_ai_answers_checked ?? 0,
    answersMentioningClosed: nmkGap?.answers_mentioning_closed_galleries ?? 0,
  });
  const needsCheckNormalizedTitles = new Set(
    needsCheckQueue.entries
      .filter((e) => e.needs_check)
      .map((e) => normalizeEntityKey(e.title))
  );
  const openGalleryAllArtifacts = museumSnap.artifacts.filter(
    (a) =>
      a.is_gallery_open &&
      !isGalleryClosed(a.gallery_name, closures, referenceDate) &&
      PHASE1_OPEN_GALLERIES.some((g) => matchesRequestedRoom(a.gallery_name, g))
  );
  const thisGalleryRow = crossInsights.gallery_concentration.find((row) =>
    matchesRequestedRoom(target.gallery_name, row.gallery_name)
  );
  const galleryAiMentionedCount = thisGalleryRow?.ai_mentioned_count ?? 0;
  const galleryUnmentionedCount =
    thisGalleryRow?.unmentioned_open_count ??
    eligiblePool.filter((a) => matchesRequestedRoom(a.gallery_name, target.gallery_name)).length;

  const genrankMeta = buildGenRankSyncMetadata({
    liveProbe: liveProbe ?? null,
    snapshotWeekStart: weekStart,
    snapshotGeneratedAt:
      excludedSnap?.generated_at ?? gapSnap?.generated_at ?? museumSnap.generated_at,
    snapshotQuestionsCount: nmkGap?.total_ai_answers_checked ?? 0,
    snapshotMentionedCount: aiMentionedCount,
    referenceDate,
  });

  const dataMeta = buildResponseDataMeta({
    syncMeta: genrankMeta,
    measuredWeekCount,
    generationPipeline:
      "GenRank AI 언급 목록 + 박물관 공식 소장품 스냅샷 + 휴실·14일 현장 확인 교차 비교",
  });

  const fieldRecord = fieldMap.get(target.id);
  const effectiveRecord: FieldVerificationRecord = fieldRecord ?? {
    artifact_id: target.id,
    museum_id: target.museum_id,
    title: target.title,
    gallery_name: target.gallery_name,
    floor: target.floor,
    verified_at: target.verification.verified_at,
    status: target.verification.status,
    needs_check: target.verification.needs_check,
  };
  const verificationCheck = isFieldVerificationValid(
    effectiveRecord,
    referenceDate,
    FIELD_VERIFICATION_MAX_AGE_DAYS
  );

  const officialDescription = target.official_description.trim();
  const descriptionAvailable = officialDescription.length > 0;
  const silhouetteUrl =
    target.silhouette_svg_url ?? target.silhouette_png_url ?? `/silhouettes/${target.id}.svg`;

  const totalCount = museumSnap.artifacts.length;
  const adjacentIndices = Array.from(
    new Set([
      (targetIndex - 1 + totalCount) % totalCount,
      (targetIndex + 1) % totalCount,
      (targetIndex + 2) % totalCount,
    ])
  ).filter((idx) => idx !== targetIndex);

  const adjacentArtifacts = adjacentIndices.slice(0, 3).map((idx) => {
    const neighbor = museumSnap.artifacts[idx];
    return {
      id: neighbor.id,
      title: neighbor.title,
      gallery_name: neighbor.gallery_name,
    };
  });

  const comparativeInsights = buildComparativeInsights({
    measuredWeek: weekStart,
    aiMentionedItems: aiMentionedForCross.map((item) => {
      const galleryName = resolveGalleryForAiEntity(item.name);
      return {
        name: item.name,
        mention_count: item.mention_count,
        gallery_name: galleryName,
        is_phase1_target: PHASE1_OPEN_GALLERIES.some((g) =>
          matchesRequestedRoom(galleryName, g)
        ),
      };
    }),
    openGalleryAllArtifacts,
    eligibleUnmentionedPool: eligiblePool,
    closures,
    needsCheckArtifactIds: needsCheckIds,
    needsCheckNormalizedTitles,
    normalizeKey: normalizeEntityKey,
    referenceDate,
    openTargetGalleries: PHASE1_OPEN_GALLERIES,
    totalAiAnswersChecked: nmkGap?.total_ai_answers_checked ?? 0,
    answersMentioningClosed: nmkGap?.answers_mentioning_closed_galleries ?? 0,
    focusArtifact: {
      title: target.title,
      gallery_name: target.gallery_name,
      verified_at: effectiveRecord.verified_at,
      mentioned_by_ai: mentionedByAi,
    },
  });

  const aiMentionReason = mentionedByAi
    ? `측정 주 ${weekStart} GenRank AI 답변에서 언급된 대표 유물로 분류되어 '오늘의 한 점' 추천 후보에서는 제외됩니다.`
    : `측정 주 ${weekStart} GenRank AI 답변에서 언급된 ${aiMentionedCount}종과 겹치지 않으며, 현재 열린 ${target.floor} ${target.gallery_name}에서 14일 이내 전시가 확인되어 '오늘의 한 점' 후보로 선정되었습니다.`;

  return {
    artifact_id: target.id,
    museum_id: target.museum_id,
    museum_name: target.museum_name,
    gallery_name: target.gallery_name,
    floor: target.floor,
    room_label: `${target.floor} ${target.gallery_name}`,
    is_gallery_open:
      target.is_gallery_open && !isGalleryClosed(target.gallery_name, closures, referenceDate),
    mentioned_by_ai: mentionedByAi,
    verified_at: effectiveRecord.verified_at,
    verification_valid: verificationCheck.valid,
    title: target.title,
    era: target.era,
    dimensions: target.dimensions,
    material: target.material,
    location_hint: target.location_hint,
    description: officialDescription,
    description_available: descriptionAvailable,
    description_notice: descriptionAvailable
      ? null
      : "박물관 공식 소장품 설명은 아래 소장품 원문 페이지에서 확인하실 수 있습니다.",
    official_page_url: target.official_page_url,
    image_url: target.free_use_verified ? target.image_url : null,
    free_use_verified: target.free_use_verified,
    image_license_note: target.image_license_note,
    silhouette_url: silhouetteUrl,
    week_start: weekStart,
    first_measured_week: firstMeasuredWeek,
    measured_week_count: measuredWeekCount,
    refresh_schedule_label: GENRANK_ATTRIBUTION.refreshScheduleLabel,
    closed_galleries_excluded_count: closedCount,
    ai_mentioned_artifacts_count: aiMentionedCount,
    unmentioned_open_verified_count: crossInsights.unmentioned_open_verified_count,
    unmentioned_share_percent: crossInsights.unmentioned_share_percent,
    ai_mentioned_outside_target_rate_percent:
      crossInsights.ai_mentioned_outside_target_rate_percent,
    closed_gallery_omission_rate_percent: crossInsights.closed_gallery_omission_rate_percent,
    gallery_ai_mentioned_count: galleryAiMentionedCount,
    gallery_unmentioned_count: galleryUnmentionedCount,
    closed_galleries_summary: activeClosedRules.map((rule) => ({
      gallery_name: rule.gallery_name,
      closed_until: rule.closed_until,
      reason: rule.reason,
    })),
    ai_mention_reason: aiMentionReason,
    genrank_meta: genrankMeta,
    data_meta: dataMeta,
    comparative_insights: comparativeInsights,
    adjacent_artifacts: adjacentArtifacts,
    metric_attribution: createMetricAttribution({
      measuredWeek: weekStart,
      sourceQuestionUrl: verifiedSourceUrl,
      categoryUrl: liveProbe?.ok ? liveProbe.verified_category_urls[0] : null,
      brandUrl: liveProbe?.ok ? liveProbe.verified_brand_urls[0] : null,
      brandLabel: target.museum_name,
      isLiveVerified,
      invalidUrls,
    }),
    attribution: createFooterAttributionSlot(weekStart),
  };
}

export async function getArtifactDetailPageDataHybrid(
  artifactId: string,
  cwd?: string
): Promise<ArtifactDetailPageData | null> {
  const liveProbe = await probeGenRankLiveCached();
  const excludedSnap = loadExcludedEntitiesSnapshot(getWorkspaceRoot(cwd));
  const snapshotSourceUrl =
    excludedSnap?.mode === "live" ? getPrimarySourceQuestionUrl(excludedSnap) : null;
  const candidateUrls = [
    liveProbe.ok ? liveProbe.verified_question_urls[0] : null,
    liveProbe.ok ? liveProbe.verified_category_urls[0] : null,
    liveProbe.ok ? liveProbe.verified_brand_urls[0] : null,
    snapshotSourceUrl,
  ];
  const brokenUrls = await detectBrokenGenRankUrls(candidateUrls);
  return getArtifactDetailPageData(
    artifactId,
    cwd,
    liveProbe,
    brokenUrls.size > 0 ? brokenUrls : undefined
  );
}

/**
 * 2. GET /api/artifacts/[id]/reveal 핵심 서비스
 */
export function getArtifactReveal(
  artifactId: string,
  cwd?: string,
  liveProbe?: LiveGenRankProbeResult | null
): ArtifactRevealPayload | null {
  const root = getWorkspaceRoot(cwd);
  const museumSnap = loadMuseumArtifactsSnapshot(root);
  if (!museumSnap) {
    return null;
  }

  const target = museumSnap.artifacts.find((item) => item.id === artifactId);
  if (!target) {
    return null;
  }

  const excludedSnap = loadExcludedEntitiesSnapshot(root);
  const gapSnap = loadLatestWeeklyGapSnapshot(root);
  const weekStart =
    (liveProbe?.ok && liveProbe.week_start) ||
    excludedSnap?.week_start ||
    museumSnap.week_start ||
    GENRANK_ATTRIBUTION.baselineWeekStart;
  const firstMeasuredWeek =
    gapSnap?.first_measured_week ??
    excludedSnap?.first_measured_week ??
    GENRANK_ATTRIBUTION.baselineWeekStart;
  const measuredWeekCount = calculateMeasuredWeekCount(firstMeasuredWeek, weekStart);
  const sourceQuestionUrl =
    (liveProbe?.ok && liveProbe.verified_question_urls[0]) ||
    getPrimarySourceQuestionUrl(excludedSnap);
  const attribution = createFooterAttributionSlot(weekStart);

  const nmkGap =
    gapSnap?.museums.find((m) => m.museum_id === target.museum_id) ?? gapSnap?.museums[0];
  const syncMeta = buildGenRankSyncMetadata({
    liveProbe: liveProbe ?? null,
    snapshotWeekStart: weekStart,
    snapshotGeneratedAt:
      excludedSnap?.generated_at ?? gapSnap?.generated_at ?? museumSnap.generated_at,
    snapshotQuestionsCount: nmkGap?.total_ai_answers_checked ?? 0,
    snapshotMentionedCount: (excludedSnap?.excluded_entities ?? []).filter(
      (e) => e.category !== "museum"
    ).length,
  });
  const dataMeta = buildResponseDataMeta({
    syncMeta,
    measuredWeekCount,
    generationPipeline: "박물관 공식 소장품 스냅샷 + GenRank 측정 주·출처 메타 결합 공개",
  });

  const officialDescription = target.official_description.trim();
  const descriptionAvailable = officialDescription.length > 0;

  return {
    ok: true,
    artifact_id: target.id,
    museum_id: target.museum_id,
    museum_name: target.museum_name,
    room_label: `${target.floor} ${target.gallery_name}`,
    title: target.title,
    era: target.era,
    dimensions: target.dimensions,
    material: target.material,
    description: officialDescription,
    description_available: descriptionAvailable,
    description_notice: descriptionAvailable
      ? null
      : "박물관 공식 소장품 설명은 아래 소장품 원문 페이지에서 확인하실 수 있습니다.",
    official_page_url: target.official_page_url,
    image_url: target.free_use_verified ? target.image_url : null,
    free_use_verified: target.free_use_verified,
    image_license_note: target.image_license_note,
    silhouette_url: target.silhouette_svg_url ?? target.silhouette_png_url,
    week_start: weekStart,
    source_question_url: sourceQuestionUrl,
    attribution,
    data_meta: dataMeta,
  };
}

export async function getArtifactRevealHybrid(
  artifactId: string,
  cwd?: string
): Promise<ArtifactRevealPayload | null> {
  const liveProbe = await probeGenRankLiveCached();
  return getArtifactReveal(artifactId, cwd, liveProbe);
}

/**
 * 3. POST /api/artifacts/[id]/missing 핵심 서비스
 * - needs_check 큐에 기록하고 즉시 대체 1점을 추첨한다.
 */
export function reportMissingArtifactAndRedraw(params: {
  artifactId: string;
  room?: string | null;
  seenIds?: Iterable<string>;
  reason?: string;
  seed?: string | null;
  referenceDate?: Date | string;
  cwd?: string;
  liveProbe?: LiveGenRankProbeResult | null;
}): MissingReportResult | null {
  const root = getWorkspaceRoot(params.cwd);
  const museumSnap = loadMuseumArtifactsSnapshot(root);
  if (!museumSnap) {
    return null;
  }

  const target = museumSnap.artifacts.find((item) => item.id === params.artifactId);
  if (!target) {
    return null;
  }

  const queuePath = getNeedsCheckQueuePath(root);
  const queue = loadNeedsCheckQueue(root);
  const nowIso = new Date().toISOString();
  const reasonText =
    params.reason && params.reason.trim().length > 0
      ? params.reason.trim().slice(0, 200)
      : "관람객 '없어요' 신고 — 전시 교체 여부 현장 확인 필요";

  let queueEntry = queue.entries.find((e) => e.artifact_id === target.id);
  if (queueEntry) {
    queueEntry.status = "not_found";
    queueEntry.needs_check = true;
    queueEntry.last_reported_at = nowIso;
    queueEntry.report_count += 1;
    queueEntry.reason = reasonText;
  } else {
    queueEntry = {
      artifact_id: target.id,
      museum_id: target.museum_id,
      title: target.title,
      gallery_name: target.gallery_name,
      status: "not_found",
      needs_check: true,
      reported_at: nowIso,
      last_reported_at: nowIso,
      report_count: 1,
      reason: reasonText,
    };
    queue.entries.push(queueEntry);
  }

  queue.updated_at = nowIso;
  writeJsonAtomic(queuePath, queue);

  // 방금 신고된 유물과 기감상 ID를 모두 제외하고 즉시 대체 1점 추첨
  const nextSeen = new Set(Array.from(params.seenIds ?? []));
  nextSeen.add(target.id);

  const preferredRoom = params.room ?? target.gallery_name;
  let redraw = drawOneArtifact({
    room: preferredRoom,
    seenIds: nextSeen,
    relax: "none",
    seed: params.seed,
    referenceDate: params.referenceDate,
    cwd: root,
    liveProbe: params.liveProbe ?? null,
  });

  // 같은 전시실 후보가 소진되었다면 다른 열린 전시실로 1단계 자동 확장
  if (!redraw.ok && redraw.code === "ALL_SEEN_IN_ROOM") {
    redraw = drawOneArtifact({
      room: preferredRoom,
      seenIds: nextSeen,
      relax: "all_open_rooms",
      seed: params.seed,
      referenceDate: params.referenceDate,
      cwd: root,
      liveProbe: params.liveProbe ?? null,
    });
  }

  const redrawMeta: ResponseDataMeta = {
    ...redraw.data_meta,
    generation_pipeline:
      "현장 '없어요' needs_check 기록 + GenRank 제외·열린 전시실 재추첨",
  };

  if (redraw.ok) {
    return {
      ok: true,
      reported_artifact_id: target.id,
      needs_check_recorded: true,
      queue_entry: queueEntry,
      replacement: redraw,
      replacement_shortage: null,
      data_meta: redrawMeta,
      message: "확인 대상으로 기록하고 지금 열린 전시실의 다른 한 점을 새로 골랐습니다.",
    };
  }

  return {
    ok: true,
    reported_artifact_id: target.id,
    needs_check_recorded: true,
    queue_entry: queueEntry,
    replacement: null,
    replacement_shortage: redraw,
    data_meta: redrawMeta,
    message:
      "확인 대상으로 기록했습니다. 다만 현재 조건에서 대체할 새 후보가 부족해 아래 완화 안내를 확인해 주세요.",
  };
}

export async function reportMissingArtifactAndRedrawHybrid(params: {
  artifactId: string;
  room?: string | null;
  seenIds?: Iterable<string>;
  reason?: string;
  seed?: string | null;
  referenceDate?: Date | string;
  cwd?: string;
}): Promise<MissingReportResult | null> {
  const liveProbe = await probeGenRankLiveCached();
  return reportMissingArtifactAndRedraw({ ...params, liveProbe });
}

/**
 * 4. GET /api/gaps/[week] 및 SSR 페이지 공용 조회 서비스
 */
export function listAvailableGapWeeks(cwd?: string): string[] {
  const snapshotsDir = path.join(getWorkspaceRoot(cwd), "data", "snapshots");
  const weeks = new Set<string>();

  if (fs.existsSync(snapshotsDir)) {
    for (const file of fs.readdirSync(snapshotsDir)) {
      const m = /^genrank-weekly-gaps\.(\d{4}-\d{2}-\d{2})\.json$/.exec(file);
      if (m) {
        weeks.add(m[1]);
      }
    }
  }

  const latestSnap = readJsonFile<GenRankWeeklyGapsSnapshot>(
    path.join(snapshotsDir, "genrank-weekly-gaps.json")
  );
  if (latestSnap?.week_start) {
    weeks.add(latestSnap.week_start);
  }

  return Array.from(weeks).sort((a, b) => b.localeCompare(a));
}

export function getWeeklyGapReport(
  weekParam: string,
  cwd?: string,
  liveProbe?: LiveGenRankProbeResult | null,
  invalidUrls?: ReadonlySet<string>
):
  | { status: "ok"; data: WeeklyGapResponsePayload }
  | { status: "invalid_week"; message: string; available_weeks: string[] }
  | { status: "not_found"; message: string; available_weeks: string[] } {
  const root = getWorkspaceRoot(cwd);
  const snapshotsDir = path.join(root, "data", "snapshots");
  const cleaned = weekParam.trim();
  const isLatestAlias = cleaned === "latest" || cleaned === "current";
  const isIsoDate = /^\d{4}-\d{2}-\d{2}$/.test(cleaned);
  const availableWeeks = listAvailableGapWeeks(root);

  if (!isLatestAlias && !isIsoDate) {
    return {
      status: "invalid_week",
      message: "측정 주 형식은 YYYY-MM-DD 또는 latest여야 합니다.",
      available_weeks: availableWeeks,
    };
  }

  let gapSnap: GenRankWeeklyGapsSnapshot | null = null;
  if (isIsoDate) {
    gapSnap = readJsonFile<GenRankWeeklyGapsSnapshot>(
      path.join(snapshotsDir, `genrank-weekly-gaps.${cleaned}.json`)
    );
  }

  if (!gapSnap) {
    const latestSnap = readJsonFile<GenRankWeeklyGapsSnapshot>(
      path.join(snapshotsDir, "genrank-weekly-gaps.json")
    );
    if (latestSnap && (isLatestAlias || latestSnap.week_start === cleaned)) {
      gapSnap = latestSnap;
    }
  }

  if (!gapSnap) {
    return {
      status: "not_found",
      message: `${cleaned} 주의 빈틈 스냅샷을 찾을 수 없습니다.`,
      available_weeks: availableWeeks,
    };
  }

  const excludedSnap = loadExcludedEntitiesSnapshot(root);
  const museumSnap = loadMuseumArtifactsSnapshot(root);
  const closures = loadGalleryClosures(root);
  const fieldMap = loadFieldVerificationMap(root);
  const needsCheckQueue = loadNeedsCheckQueue(root);
  const needsCheckIds = new Set(
    needsCheckQueue.entries.filter((e) => e.needs_check).map((e) => e.artifact_id)
  );
  const excludedKeys = new Set(
    (excludedSnap?.excluded_entities ?? [])
      .filter((e) => e.category !== "museum")
      .map((e) => e.normalized_key)
  );
  for (const canonical of liveProbe?.mentioned_canonicals ?? []) {
    const key = normalizeEntityKey(canonical);
    if (key) excludedKeys.add(key);
  }

  const referenceDate = new Date();
  const eligiblePool = museumSnap
    ? evaluateBaseEligiblePool({
        artifacts: museumSnap.artifacts,
        closures,
        fieldMap,
        needsCheckIds,
        excludedKeys,
        referenceDate,
      })
    : [];

  const entityLookup = new Map(
    (excludedSnap?.excluded_entities ?? []).map((e) => [e.canonical, e])
  );
  const closureLookup = new Map(closures.map((c) => [c.gallery_name, c]));

  const effectiveWeekStart =
    (isLatestAlias && liveProbe?.ok && liveProbe.week_start) || gapSnap.week_start;
  const firstMeasuredWeek =
    gapSnap.first_measured_week ??
    excludedSnap?.first_measured_week ??
    GENRANK_ATTRIBUTION.baselineWeekStart;
  const measuredWeekCount = calculateMeasuredWeekCount(firstMeasuredWeek, effectiveWeekStart);

  const isLiveVerified = Boolean(liveProbe?.ok) || excludedSnap?.mode === "live";

  const museums: WeeklyGapMuseumDetail[] = gapSnap.museums.map((museum) => {
    const rawPrimaryUrl =
      (liveProbe?.ok && liveProbe.verified_question_urls[0]) ||
      museum.source_question_urls[0] ||
      getPrimarySourceQuestionUrl(excludedSnap);
    const verifiedPrimaryUrl = resolveSafeSourceQuestionUrl(rawPrimaryUrl, { isLiveVerified });
    const totalAnswers =
      liveProbe?.ok && liveProbe.total_questions_count > 0
        ? Math.max(liveProbe.total_questions_count, museum.total_ai_answers_checked)
        : museum.total_ai_answers_checked;
    const closedMentioned = museum.answers_mentioning_closed_galleries;
    const coveragePercent =
      totalAnswers > 0 ? Math.round((closedMentioned / totalAnswers) * 100) : 0;

    const mergedArtifactNames = Array.from(
      new Set([
        ...museum.ai_mentioned_artifacts,
        ...(liveProbe?.ok ? liveProbe.mentioned_canonicals : []),
      ])
    );

    const aiMentionedList = mergedArtifactNames.map((name) => {
      const meta = entityLookup.get(name);
      const safeUrls = (meta?.source_question_urls ?? [])
        .map((u) => resolveSafeSourceQuestionUrl(u, { isLiveVerified }))
        .filter((u): u is string => u !== null);
      return {
        name,
        mention_count: meta?.mention_count ?? 1,
        aliases: meta?.aliases ?? [name],
        source_question_urls: safeUrls,
      };
    });

    const museumPool = eligiblePool.filter((a) => a.museum_id === museum.museum_id);
    const museumOpenAllArtifacts = (museumSnap?.artifacts ?? []).filter(
      (a) =>
        a.museum_id === museum.museum_id &&
        a.is_gallery_open &&
        !isGalleryClosed(a.gallery_name, closures, referenceDate) &&
        PHASE1_OPEN_GALLERIES.some((g) => matchesRequestedRoom(a.gallery_name, g))
    );
    const needsCheckNormalizedTitles = new Set(
      needsCheckQueue.entries
        .filter((e) => e.needs_check)
        .map((e) => normalizeEntityKey(e.title))
    );

    const crossAnalysis = buildCrossAnalysisInsights({
      aiMentionedItems: aiMentionedList.map((item) => ({
        name: item.name,
        mention_count: item.mention_count,
      })),
      basePool: museumPool,
      closures,
      referenceDate,
      totalAiAnswersChecked: totalAnswers,
      answersMentioningClosed: closedMentioned,
    });

    const comparativeInsights = buildComparativeInsights({
      measuredWeek: effectiveWeekStart,
      aiMentionedItems: aiMentionedList.map((item) => {
        const galleryName = resolveGalleryForAiEntity(item.name);
        return {
          name: item.name,
          mention_count: item.mention_count,
          gallery_name: galleryName,
          is_phase1_target: PHASE1_OPEN_GALLERIES.some((g) =>
            matchesRequestedRoom(galleryName, g)
          ),
        };
      }),
      openGalleryAllArtifacts: museumOpenAllArtifacts,
      eligibleUnmentionedPool: museumPool,
      closures,
      needsCheckArtifactIds: needsCheckIds,
      needsCheckNormalizedTitles,
      normalizeKey: normalizeEntityKey,
      referenceDate,
      openTargetGalleries: PHASE1_OPEN_GALLERIES,
      totalAiAnswersChecked: totalAnswers,
      answersMentioningClosed: closedMentioned,
    });

    const genrankMeta = buildGenRankSyncMetadata({
      liveProbe: liveProbe ?? null,
      snapshotWeekStart: effectiveWeekStart,
      snapshotGeneratedAt: gapSnap.generated_at,
      snapshotQuestionsCount: museum.total_ai_answers_checked,
      snapshotMentionedCount: aiMentionedList.length,
      referenceDate,
    });

    const featuredSample = buildFeaturedAnalysisSample({
      basePool: museumPool,
      fieldMap,
      crossAnalysis,
      weekStart: effectiveWeekStart,
    });

    return {
      museum_id: museum.museum_id,
      museum_name: museum.museum_name,
      ai_mentioned_artifacts: aiMentionedList,
      closed_galleries: museum.closed_galleries_active.map((g) => {
        const rule = closureLookup.get(g.gallery_name);
        return {
          gallery_name: g.gallery_name,
          closed_until: g.closed_until,
          partial: rule?.partial ?? false,
          reason: rule?.reason ?? "전시실 휴실 안내",
          mentioned_in_ai_answers: g.mentioned_in_ai_answers,
        };
      }),
      open_target_galleries: [...PHASE1_OPEN_GALLERIES],
      eligible_unmentioned_count: museumPool.length,
      total_ai_answers_checked: totalAnswers,
      answers_mentioning_closed_galleries: closedMentioned,
      closed_gallery_coverage_percent: coveragePercent,
      genrank_meta: genrankMeta,
      cross_analysis: crossAnalysis,
      comparative_insights: comparativeInsights,
      featured_analysis_sample: featuredSample,
      metric_attribution: createMetricAttribution({
        measuredWeek: effectiveWeekStart,
        sourceQuestionUrl: verifiedPrimaryUrl,
        categoryUrl: liveProbe?.ok ? liveProbe.verified_category_urls[0] : null,
        brandUrl: liveProbe?.ok ? liveProbe.verified_brand_urls[0] : null,
        brandLabel: museum.museum_name,
        isLiveVerified,
        invalidUrls,
      }),
    };
  });

  const primarySyncMeta =
    museums[0]?.genrank_meta ??
    buildGenRankSyncMetadata({
      liveProbe: liveProbe ?? null,
      snapshotWeekStart: effectiveWeekStart,
      snapshotGeneratedAt: gapSnap.generated_at,
      snapshotQuestionsCount: 0,
      snapshotMentionedCount: 0,
      referenceDate,
    });

  const dataMeta = buildResponseDataMeta({
    syncMeta: primarySyncMeta,
    measuredWeekCount,
    generationPipeline:
      "GenRank AI 답변 언급·휴실 전시실·열린 소장품·needs_check 교차 비교 리포트 생성",
  });

  return {
    status: "ok",
    data: {
      ok: true,
      week_start: effectiveWeekStart,
      first_measured_week: firstMeasuredWeek,
      measured_week_count: measuredWeekCount,
      generated_at: gapSnap.generated_at,
      available_weeks: availableWeeks,
      museums,
      data_meta: dataMeta,
      attribution: createFooterAttributionSlot(effectiveWeekStart),
    },
  };
}

export function getMuseumWeeklyGapReport(
  museumSlug: string,
  weekParam: string,
  cwd?: string,
  liveProbe?: LiveGenRankProbeResult | null,
  invalidUrls?: ReadonlySet<string>
):
  | {
      status: "ok";
      data: WeeklyGapResponsePayload & { museum: WeeklyGapMuseumDetail };
    }
  | { status: "invalid_week" | "not_found"; message: string; available_weeks: string[] } {
  const report = getWeeklyGapReport(weekParam, cwd, liveProbe, invalidUrls);
  if (report.status !== "ok") {
    return report;
  }

  const normalizedSlug = museumSlug.trim().toLowerCase();
  const aliasToId: Record<string, string> = {
    nmk: "nmk",
    "national-museum-of-korea": "nmk",
    "국립중앙박물관": "nmk",
  };
  const resolvedId = aliasToId[normalizedSlug] ?? normalizedSlug;

  const museum = report.data.museums.find(
    (m) => m.museum_id.toLowerCase() === resolvedId || m.museum_name === museumSlug.trim()
  );

  if (!museum) {
    return {
      status: "not_found",
      message: `박물관(${museumSlug})의 ${weekParam} 주 빈틈 데이터를 찾을 수 없습니다.`,
      available_weeks: report.data.available_weeks,
    };
  }

  return {
    status: "ok",
    data: {
      ...report.data,
      museum,
    },
  };
}

/**
 * 하이브리드 GenRank API v2 (주간/1시간 revalidate 캐시 + 실패 시 스냅샷 폴백) 래퍼
 */
export async function drawOneArtifactHybrid(params: {
  room?: string | null;
  inviteId?: string | null;
  seenIds?: Iterable<string>;
  relax?: DrawRelaxationMode;
  seed?: string | null;
  referenceDate?: Date | string;
  cwd?: string;
}): Promise<DrawResult> {
  const liveProbe = await probeGenRankLiveCached();
  return drawOneArtifact({ ...params, liveProbe });
}

export async function getWeeklyGapReportHybrid(
  weekParam: string,
  cwd?: string
) {
  const liveProbe = await probeGenRankLiveCached();
  const excludedSnap = loadExcludedEntitiesSnapshot(getWorkspaceRoot(cwd));
  const snapshotSourceUrl =
    excludedSnap?.mode === "live" ? getPrimarySourceQuestionUrl(excludedSnap) : null;
  const brokenUrls = await detectBrokenGenRankUrls([
    liveProbe.ok ? liveProbe.verified_question_urls[0] : null,
    liveProbe.ok ? liveProbe.verified_category_urls[0] : null,
    liveProbe.ok ? liveProbe.verified_brand_urls[0] : null,
    snapshotSourceUrl,
  ]);
  return getWeeklyGapReport(
    weekParam,
    cwd,
    liveProbe,
    brokenUrls.size > 0 ? brokenUrls : undefined
  );
}

export async function getMuseumWeeklyGapReportHybrid(
  museumSlug: string,
  weekParam: string,
  cwd?: string
) {
  const liveProbe = await probeGenRankLiveCached();
  const excludedSnap = loadExcludedEntitiesSnapshot(getWorkspaceRoot(cwd));
  const snapshotSourceUrl =
    excludedSnap?.mode === "live" ? getPrimarySourceQuestionUrl(excludedSnap) : null;
  const brokenUrls = await detectBrokenGenRankUrls([
    liveProbe.ok ? liveProbe.verified_question_urls[0] : null,
    liveProbe.ok ? liveProbe.verified_category_urls[0] : null,
    liveProbe.ok ? liveProbe.verified_brand_urls[0] : null,
    snapshotSourceUrl,
  ]);
  return getMuseumWeeklyGapReport(
    museumSlug,
    weekParam,
    cwd,
    liveProbe,
    brokenUrls.size > 0 ? brokenUrls : undefined
  );
}

