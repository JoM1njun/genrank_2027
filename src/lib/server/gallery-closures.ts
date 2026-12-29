/**
 * 전시실 휴실 필터 및 1차 개방 대상 전시실 규칙
 *
 * 기준 문서: docs/spec-one-artifact.md (7절 겹침과 위험)
 * - 기본 제외(휴실): 불교조각·금속공예·불교회화·목칠공예실(3월 18일까지), 서화실 일부(2월 21일까지)
 * - 1차 버전 개방 대상: 청자실, 분청사기·백자실
 */

export interface GalleryClosureRule {
  id: string;
  museum_id: string;
  gallery_name: string;
  keywords: string[];
  closed_until: string; // YYYY-MM-DD
  partial: boolean;
  exclude_by_default: boolean;
  reason: string;
  notice_url?: string;
}

export interface GalleryClosuresConfig {
  museum_id: string;
  updated_at: string;
  phase1_open_galleries: string[];
  closures: GalleryClosureRule[];
}

export const PHASE1_OPEN_GALLERIES = ["청자실", "분청사기·백자실"] as const;

export const DEFAULT_GALLERY_CLOSURES: GalleryClosureRule[] = [
  {
    id: "nmk-buddhist-sculpture",
    museum_id: "nmk",
    gallery_name: "불교조각실",
    keywords: ["불교조각", "조각공예관 불교조각"],
    closed_until: "2027-03-18",
    partial: false,
    exclude_by_default: true,
    reason: "상설전시실 개편·휴실 안내 (3월 18일까지)",
  },
  {
    id: "nmk-metal-craft",
    museum_id: "nmk",
    gallery_name: "금속공예실",
    keywords: ["금속공예"],
    closed_until: "2027-03-18",
    partial: false,
    exclude_by_default: true,
    reason: "상설전시실 개편·휴실 안내 (3월 18일까지)",
  },
  {
    id: "nmk-buddhist-painting",
    museum_id: "nmk",
    gallery_name: "불교회화실",
    keywords: ["불교회화"],
    closed_until: "2027-03-18",
    partial: false,
    exclude_by_default: true,
    reason: "상설전시실 개편·휴실 안내 (3월 18일까지)",
  },
  {
    id: "nmk-wood-lacquer",
    museum_id: "nmk",
    gallery_name: "목칠공예실",
    keywords: ["목칠공예", "목칠"],
    closed_until: "2027-03-18",
    partial: false,
    exclude_by_default: true,
    reason: "상설전시실 개편·휴실 안내 (3월 18일까지)",
  },
  {
    id: "nmk-calligraphy-painting-partial",
    museum_id: "nmk",
    gallery_name: "서화실 일부",
    keywords: ["서화실", "서화관", "서화"],
    closed_until: "2027-02-21",
    partial: true,
    exclude_by_default: true,
    reason: "서화실 일부 휴실 안내 (2월 21일까지)",
  },
];

function normalizeGalleryText(value: string): string {
  return value.replace(/\s+/g, "").replace(/[·・\-_/()]/g, "").toLowerCase();
}

function toIsoDateKst(date: Date | string): string {
  if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return date;
  }
  const d = typeof date === "string" ? new Date(date) : date;
  const kst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, "0");
  const day = String(kst.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * 주어진 전시실명이 기준일에 휴실(또는 기본 제외) 대상인지 판정한다.
 */
export function findMatchingClosure(
  galleryName: string,
  closures: GalleryClosureRule[] = DEFAULT_GALLERY_CLOSURES,
  referenceDate: Date | string = new Date()
): GalleryClosureRule | null {
  const normalizedTarget = normalizeGalleryText(galleryName);
  if (!normalizedTarget) {
    return null;
  }
  const refIso = toIsoDateKst(referenceDate);

  for (const rule of closures) {
    if (!rule.exclude_by_default) {
      continue;
    }
    if (refIso > rule.closed_until) {
      continue;
    }
    const candidates = [rule.gallery_name, ...rule.keywords].map(normalizeGalleryText);
    if (
      candidates.some(
        (keyword) =>
          keyword.length > 0 &&
          (normalizedTarget.includes(keyword) || keyword.includes(normalizedTarget))
      )
    ) {
      return rule;
    }
  }
  return null;
}

export function isGalleryClosed(
  galleryName: string,
  closures: GalleryClosureRule[] = DEFAULT_GALLERY_CLOSURES,
  referenceDate: Date | string = new Date()
): boolean {
  return findMatchingClosure(galleryName, closures, referenceDate) !== null;
}

/**
 * 1차 버전 허용 개방 전시실(청자실, 분청사기·백자실) 여부 확인
 */
export function isPhase1OpenGallery(galleryName: string): boolean {
  const normalized = normalizeGalleryText(galleryName);
  return (
    normalized.includes("청자") ||
    normalized.includes("분청사기") ||
    normalized.includes("백자")
  );
}
