/**
 * 14일 현장 전시 확인표 스키마 및 후보 판정 로직
 *
 * 기준 문서: docs/spec-one-artifact.md (5절 핵심 계산 규칙)
 * - 유물 후보: 확인표에 있고 14일 안에 확인했으며, 닫힌 전시실에 있지 않은 유물
 * - 전시 교체: "없어요"를 누르면 다른 유물을 주고 확인 대상(needs_check: true)으로 표시
 */

import {
  DEFAULT_GALLERY_CLOSURES,
  type GalleryClosureRule,
  isGalleryClosed,
} from "./gallery-closures.ts";

export const FIELD_VERIFICATION_MAX_AGE_DAYS = 14;

export type FieldVerificationStatus =
  | "on_display"
  | "not_found"
  | "moved"
  | "unchecked";

export interface FieldVerificationRecord {
  artifact_id: string;
  museum_id: string;
  title: string;
  gallery_name: string;
  floor: string;
  /** 마지막 현장 확인 날짜 (YYYY-MM-DD) */
  verified_at: string;
  /** 전시 상태 */
  status: FieldVerificationStatus;
  /** 재확인 필요 플래그 ("없어요" 신고 또는 14일 초과 시 true) */
  needs_check: boolean;
  /** e뮤지엄 검색 보조 키워드(배치 수집용) */
  emuseum_query?: string;
  /** 그림자 찾기 2단계 힌트(시대 -> 위치)용 위치 힌트 */
  location_hint?: string;
  /** 현장 확인 메모 */
  note?: string;
}

export interface FieldVerificationTable {
  schema_version: string;
  museum_id: string;
  max_age_days: number;
  updated_at: string;
  records: FieldVerificationRecord[];
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function parseIsoDayUtc(dateStr: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!m) {
    return null;
  }
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function toKstIsoDay(date: Date | string): string {
  if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date.trim())) {
    return date.trim();
  }
  const d = typeof date === "string" ? new Date(date) : date;
  const kst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, "0");
  const day = String(kst.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function getVerificationAgeDays(
  verifiedAt: string,
  referenceDate: Date | string = new Date()
): number | null {
  const verifiedMs = parseIsoDayUtc(verifiedAt);
  const refMs = parseIsoDayUtc(toKstIsoDay(referenceDate));
  if (verifiedMs === null || refMs === null) {
    return null;
  }
  return Math.floor((refMs - verifiedMs) / MS_PER_DAY);
}

/**
 * 확인표 레코드가 14일 이내 현장 확인 완료(on_display, !needs_check) 상태인지 판정한다.
 */
export function isFieldVerificationValid(
  record: FieldVerificationRecord,
  referenceDate: Date | string = new Date(),
  maxAgeDays: number = FIELD_VERIFICATION_MAX_AGE_DAYS
): { valid: boolean; reason: string; ageDays: number | null } {
  const ageDays = getVerificationAgeDays(record.verified_at, referenceDate);

  if (record.needs_check) {
    return { valid: false, reason: "needs_check_flagged", ageDays };
  }
  if (record.status !== "on_display") {
    return { valid: false, reason: `status_${record.status}`, ageDays };
  }
  if (ageDays === null) {
    return { valid: false, reason: "invalid_verified_at", ageDays };
  }
  if (ageDays < 0) {
    return { valid: false, reason: "future_verified_at", ageDays };
  }
  if (ageDays > maxAgeDays) {
    return { valid: false, reason: "expired_over_14_days", ageDays };
  }
  return { valid: true, reason: "ok", ageDays };
}

/**
 * "없어요" 입력 시 해당 유물을 재확인 대상으로 표시한다.
 */
export function flagArtifactForCheck(
  records: FieldVerificationRecord[],
  artifactId: string,
  note?: string
): FieldVerificationRecord[] {
  return records.map((record) => {
    if (record.artifact_id !== artifactId) {
      return record;
    }
    return {
      ...record,
      status: "not_found",
      needs_check: true,
      note: note ?? "관람객 '없어요' 신고로 현장 재확인 필요",
    };
  });
}

/**
 * 확인표 + 휴실 필터를 적용해 유효한 후보 레코드만 선별한다.
 */
export function filterEligibleFieldRecords(params: {
  records: FieldVerificationRecord[];
  closures?: GalleryClosureRule[];
  referenceDate?: Date | string;
  maxAgeDays?: number;
}): {
  eligible: FieldVerificationRecord[];
  rejected: Array<{ artifact_id: string; reason: string }>;
} {
  const closures = params.closures ?? DEFAULT_GALLERY_CLOSURES;
  const referenceDate = params.referenceDate ?? new Date();
  const maxAgeDays = params.maxAgeDays ?? FIELD_VERIFICATION_MAX_AGE_DAYS;

  const eligible: FieldVerificationRecord[] = [];
  const rejected: Array<{ artifact_id: string; reason: string }> = [];

  for (const record of params.records) {
    if (isGalleryClosed(record.gallery_name, closures, referenceDate)) {
      rejected.push({ artifact_id: record.artifact_id, reason: "gallery_closed" });
      continue;
    }
    const check = isFieldVerificationValid(record, referenceDate, maxAgeDays);
    if (!check.valid) {
      rejected.push({ artifact_id: record.artifact_id, reason: check.reason });
      continue;
    }
    eligible.push(record);
  }

  return { eligible, rejected };
}
