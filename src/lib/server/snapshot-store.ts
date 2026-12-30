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
import { isArtifactExcludedByAi } from "./entity-normalizer.ts";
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
}

export interface MissingReportResult {
  ok: true;
  reported_artifact_id: string;
  needs_check_recorded: true;
  queue_entry: NeedsCheckQueueEntry;
  replacement: DrawSuccessPayload | null;
  replacement_shortage: DrawShortagePayload | null;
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
}): DrawResult {
  const cwd = getWorkspaceRoot(params.cwd);
  const referenceDate = params.referenceDate ?? new Date();
  const requestedRoom = params.room && params.room.trim().length > 0 ? params.room.trim() : null;
  const inviteId = params.inviteId && params.inviteId.trim().length > 0 ? params.inviteId.trim() : null;
  const relax: DrawRelaxationMode = params.relax ?? "none";
  const seenSet = new Set(Array.from(params.seenIds ?? []).map((id) => id.trim()).filter(Boolean));

  const museumSnap = loadMuseumArtifactsSnapshot(cwd);
  const excludedSnap = loadExcludedEntitiesSnapshot(cwd);
  const closures = loadGalleryClosures(cwd);
  const fieldMap = loadFieldVerificationMap(cwd);
  const needsCheckQueue = loadNeedsCheckQueue(cwd);
  const needsCheckIds = new Set(
    needsCheckQueue.entries.filter((e) => e.needs_check).map((e) => e.artifact_id)
  );

  const weekStart =
    excludedSnap?.week_start ?? museumSnap?.week_start ?? GENRANK_ATTRIBUTION.baselineWeekStart;
  const sourceQuestionUrl = getPrimarySourceQuestionUrl(excludedSnap);
  const attribution = createFooterAttributionSlot(weekStart);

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
        remaining_count: Math.max(0, museumSnap.artifacts.length - 1),
        relaxed_mode: "none",
        week_start: weekStart,
        source_question_url: sourceQuestionUrl,
        attribution,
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
    };
  }

  // 요청 전시실 자체가 휴실 대상인 경우 명확히 안내
  if (requestedRoom && requestedRoom !== "all") {
    const matchedClosure = findMatchingClosure(requestedRoom, closures, referenceDate);
    if (matchedClosure) {
      const excludedKeys = new Set(
        (excludedSnap?.excluded_entities ?? [])
          .filter((e) => e.category !== "museum")
          .map((e) => e.normalized_key)
      );
      const basePool = evaluateBaseEligiblePool({
        artifacts: museumSnap.artifacts,
        closures,
        fieldMap,
        needsCheckIds,
        excludedKeys,
        referenceDate,
      });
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
      };
    }
  }

  const excludedKeys = new Set(
    (excludedSnap?.excluded_entities ?? [])
      .filter((e) => e.category !== "museum")
      .map((e) => e.normalized_key)
  );

  // 기본 적격 풀 (열린 전시실 + 14일 현장 확인 + GenRank 제외 목록 미포함 + needs_check 미포함)
  const basePool = evaluateBaseEligiblePool({
    artifacts: museumSnap.artifacts,
    closures,
    fieldMap,
    needsCheckIds,
    excludedKeys,
    referenceDate,
  });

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
  };
}

/**
 * 2. GET /api/artifacts/[id]/reveal 핵심 서비스
 */
export function getArtifactReveal(
  artifactId: string,
  cwd?: string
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
  const weekStart =
    excludedSnap?.week_start ?? museumSnap.week_start ?? GENRANK_ATTRIBUTION.baselineWeekStart;
  const sourceQuestionUrl = getPrimarySourceQuestionUrl(excludedSnap);
  const attribution = createFooterAttributionSlot(weekStart);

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
  };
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
    });
  }

  if (redraw.ok) {
    return {
      ok: true,
      reported_artifact_id: target.id,
      needs_check_recorded: true,
      queue_entry: queueEntry,
      replacement: redraw,
      replacement_shortage: null,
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
    message:
      "확인 대상으로 기록했습니다. 다만 현재 조건에서 대체할 새 후보가 부족해 아래 완화 안내를 확인해 주세요.",
  };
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
  cwd?: string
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

  const eligiblePool = museumSnap
    ? evaluateBaseEligiblePool({
        artifacts: museumSnap.artifacts,
        closures,
        fieldMap,
        needsCheckIds,
        excludedKeys,
        referenceDate: new Date(),
      })
    : [];

  const entityLookup = new Map(
    (excludedSnap?.excluded_entities ?? []).map((e) => [e.canonical, e])
  );
  const closureLookup = new Map(closures.map((c) => [c.gallery_name, c]));

  const firstMeasuredWeek =
    gapSnap.first_measured_week ??
    excludedSnap?.first_measured_week ??
    GENRANK_ATTRIBUTION.baselineWeekStart;
  const measuredWeekCount = calculateMeasuredWeekCount(firstMeasuredWeek, gapSnap.week_start);

  const isLiveVerified = excludedSnap?.mode === "live";

  const museums: WeeklyGapMuseumDetail[] = gapSnap.museums.map((museum) => {
    const rawPrimaryUrl = museum.source_question_urls[0] ?? getPrimarySourceQuestionUrl(excludedSnap);
    const verifiedPrimaryUrl = resolveSafeSourceQuestionUrl(rawPrimaryUrl, { isLiveVerified });
    const totalAnswers = museum.total_ai_answers_checked;
    const closedMentioned = museum.answers_mentioning_closed_galleries;
    const coveragePercent =
      totalAnswers > 0 ? Math.round((closedMentioned / totalAnswers) * 100) : 0;

    return {
      museum_id: museum.museum_id,
      museum_name: museum.museum_name,
      ai_mentioned_artifacts: museum.ai_mentioned_artifacts.map((name) => {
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
      }),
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
      eligible_unmentioned_count: eligiblePool.filter((a) => a.museum_id === museum.museum_id).length,
      total_ai_answers_checked: totalAnswers,
      answers_mentioning_closed_galleries: closedMentioned,
      closed_gallery_coverage_percent: coveragePercent,
      metric_attribution: createMetricAttribution({
        measuredWeek: gapSnap.week_start,
        sourceQuestionUrl: verifiedPrimaryUrl,
        isLiveVerified,
      }),
    };
  });

  return {
    status: "ok",
    data: {
      ok: true,
      week_start: gapSnap.week_start,
      first_measured_week: firstMeasuredWeek,
      measured_week_count: measuredWeekCount,
      generated_at: gapSnap.generated_at,
      available_weeks: availableWeeks,
      museums,
      attribution: createFooterAttributionSlot(gapSnap.week_start),
    },
  };
}

export function getMuseumWeeklyGapReport(
  museumSlug: string,
  weekParam: string,
  cwd?: string
):
  | {
      status: "ok";
      data: WeeklyGapResponsePayload & { museum: WeeklyGapMuseumDetail };
    }
  | { status: "invalid_week" | "not_found"; message: string; available_weeks: string[] } {
  const report = getWeeklyGapReport(weekParam, cwd);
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

