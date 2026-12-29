/**
 * 서버 스냅샷 / 캐시 계층 통합 스키마 (로컬 JSON 또는 Supabase)
 *
 * 원칙:
 * - 클라이언트는 외부 API(GenRank, e뮤지엄, MMCA, 전국박물관정보 등)를 직접 호출하지 않는다.
 * - 배치 스크립트(scripts/)가 무료 쿼터 한도 내에서 스냅샷 JSON을 갱신하고,
 *   Next.js 서버 컴포넌트 및 Route Handlers는 스냅샷/캐시에서만 읽는다.
 */

import type { GalleryClosureRule } from "./gallery-closures.ts";
import type { FieldVerificationStatus } from "./field-verification.ts";

export type SnapshotStorageMode = "local-json" | "supabase";

export interface ExcludedEntityRecord {
  canonical: string;
  normalized_key: string;
  category: "artifact" | "museum" | "gallery" | "unknown";
  aliases: string[];
  mention_count: number;
  first_seen_week: string;
  last_seen_week: string;
  source_question_urls: string[];
}

export interface GenRankStaleLogEntry {
  endpoint: string;
  header_value: string;
  observed_at: string;
}

export interface GenRankRedirectEntry {
  from: string;
  redirected_to: string;
  status: number;
  observed_at: string;
}

export interface GenRankRetiredEntry {
  resource: string;
  reason: string;
  status?: number;
  observed_at: string;
}

export interface ExcludedEntitiesSnapshot {
  schema_version: string;
  week_start: string;
  first_measured_week: string;
  measured_week_count: number;
  generated_at: string;
  mode: "live" | "dry-run" | "seed-fallback";
  attribution: {
    credit: string;
    site_url: string;
  };
  sync_audit: {
    categories_checked: number;
    questions_checked: number;
    batches_requested: number;
    not_modified_304_count: number;
    stale_responses: GenRankStaleLogEntry[];
    redirects: GenRankRedirectEntry[];
    retired_resources: GenRankRetiredEntry[];
  };
  excluded_entities: ExcludedEntityRecord[];
}

export interface WeeklyGapMuseumSummary {
  museum_id: string;
  museum_name: string;
  ai_mentioned_artifacts: string[];
  closed_galleries_active: Array<{
    gallery_name: string;
    closed_until: string;
    mentioned_in_ai_answers: boolean;
  }>;
  total_ai_answers_checked: number;
  answers_mentioning_closed_galleries: number;
  source_question_urls: string[];
}

export interface GenRankWeeklyGapsSnapshot {
  schema_version: string;
  week_start: string;
  first_measured_week: string;
  measured_week_count: number;
  generated_at: string;
  museums: WeeklyGapMuseumSummary[];
}

export interface ArtifactSnapshotItem {
  id: string;
  museum_id: string;
  museum_name: string;
  gallery_name: string;
  floor: string;
  is_gallery_open: boolean;
  /** 박물관 공식 공개 유물명 (AI 생성 금지) */
  title: string;
  era: string;
  dimensions: string;
  material: string;
  /** 박물관 공식 공개 설명 (AI 생성 금지) */
  official_description: string;
  /** 자유 이용 확인된 사진 URL */
  image_url: string | null;
  /** 자유 이용 라이선스 확인 여부 */
  free_use_verified: boolean;
  /** 사진 라이선스/출처 문구 */
  image_license_note: string | null;
  /** 생성된 실루엣 경로 (public/ 기준 URL) */
  silhouette_png_url: string | null;
  silhouette_svg_url: string | null;
  /** 박물관 공식 소장품 원문 페이지 URL */
  official_page_url: string;
  /** 그림자 찾기 단계별 위치 힌트 */
  location_hint: string | null;
  /** 14일 현장 확인표 연동 메타 */
  verification: {
    verified_at: string;
    status: FieldVerificationStatus;
    needs_check: boolean;
    is_valid_14d: boolean;
  };
  /** GenRank AI 답변 제외 목록 포함 여부 */
  mentioned_by_ai: boolean;
  /** 최종 후보 적격 여부 (14일 확인 + 개방 전시실 + AI 미언급) */
  eligible_for_draw: boolean;
}

export interface MuseumArtifactsSnapshot {
  schema_version: string;
  museum_id: string;
  generated_at: string;
  week_start: string;
  mode: "live" | "dry-run" | "seed-fallback";
  phase1_open_galleries: string[];
  excluded_closed_galleries: GalleryClosureRule[];
  total_count: number;
  eligible_count: number;
  artifacts: ArtifactSnapshotItem[];
}

export interface MmcaCollectionItem {
  id: string;
  title: string;
  creator: string;
  production_year: string;
  material: string;
  dimensions: string;
  description: string;
  image_url: string | null;
  official_url: string | null;
}

export interface MmcaExhibitionItem {
  id: string;
  title: string;
  venue: string;
  period: string;
  description: string;
  official_url: string | null;
}

export interface PublicMuseumDirectoryItem {
  name: string;
  type: string;
  road_address: string;
  lot_address: string;
  latitude: string | null;
  longitude: string | null;
  phone: string | null;
  homepage_url: string | null;
  weekday_open: string | null;
  weekday_close: string | null;
  holiday_info: string | null;
}

export interface SilhouetteManifestEntry {
  artifact_id: string;
  title: string;
  free_use_verified: boolean;
  image_license_note: string | null;
  source_image_url: string | null;
  status: "generated" | "skipped_unverified_license" | "skipped_no_image" | "error";
  png_path: string | null;
  svg_path: string | null;
  width: number;
  height: number;
  method: "image-binarized" | "ceramic-contour-fallback" | "none";
  note?: string;
}

export interface SilhouetteManifest {
  schema_version: string;
  generated_at: string;
  total_processed: number;
  generated_count: number;
  skipped_count: number;
  entries: SilhouetteManifestEntry[];
}
