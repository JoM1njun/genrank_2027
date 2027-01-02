/**
 * GenRank.com 상세 링크 중앙 검증 및 안전 폴백 헬퍼
 *
 * 원칙 (agent.md 5절 · DESIGN.md 1.1절):
 * - 개별 질문·카테고리·브랜드 상세 URL은 404/만료/미검증/API 경로 노출 위험이 있으므로
 *   반드시 본 모듈을 통해서만 검증·해석한다.
 * - 유효하지 않거나 404로 판명된 개별 상세 URL은 상위 카테고리(/categories) 또는
 *   한국어 지수(/ko-kr) · 지수(/index) · 뉴스룸(/newsroom) URL로 안전하게 폴백한다.
 * - 화면 전체에 링크를 흩뿌리지 않고 첫 화면 하단 푸터의 카테고리 순위 링크와
 *   /artifact/[id], 주간 빈틈 리포트(/gap/[museum]/[week], /gaps/[week]) 상세 영역에만 배치한다.
 */

export const GENRANK_HUB_URLS = {
  home: "https://www.genrank.com",
  categories: "https://www.genrank.com/categories",
  koreanIndex: "https://www.genrank.com/ko-kr",
  index: "https://www.genrank.com/index",
  newsroom: "https://www.genrank.com/newsroom",
} as const;

export const GENRANK_DETAIL_URL_BUILDERS = {
  categoryDetail: (slug: string) =>
    `https://www.genrank.com/ko-kr/c/${encodeURIComponent(slug.trim())}`,
  brandDetail: (slug: string) =>
    `https://www.genrank.com/b/${encodeURIComponent(slug.trim())}`,
} as const;

const ALLOWED_GENRANK_HOSTS = new Set(["www.genrank.com", "genrank.com"]);

/**
 * 404·만료·임시 시드·비공개 API 경로 등 외부 노출을 차단해야 하는 경로 패턴
 */
const BLOCKED_PATH_PATTERNS: RegExp[] = [
  /^\/api(?:\/|$)/i,
  /^\/questions\/korea-museum-recommendation\/?$/i,
  /(?:^|[/_-])(?:placeholder|example|dummy|sample|todo|undefined|null|404|not-found|retired)(?:$|[/_-])/i,
];

export type GenRankLinkKind = "question" | "category" | "brand" | "index" | "newsroom";

export type GenRankFallbackTarget = "direct" | "category" | "index" | "newsroom" | "home";

export interface GenRankResolvedLink {
  kind: GenRankLinkKind;
  label: string;
  url: string;
  verified: boolean;
  fallbackApplied: boolean;
  resolvedFrom: GenRankFallbackTarget;
}

export interface GenRankUrlValidationOptions {
  allowRootPath?: boolean;
  isLiveVerified?: boolean;
  invalidUrls?: ReadonlySet<string>;
}

/**
 * GenRank.com URL을 정규화해 비교 키로 변환한다.
 * - http:// 또는 apex(genrank.com) 도메인을 https://www.genrank.com 으로 통일한다.
 */
export function normalizeGenRankUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith("/") || trimmed.startsWith(".")) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_GENRANK_HOSTS.has(host)) {
    return null;
  }

  parsed.protocol = "https:";
  parsed.hostname = "www.genrank.com";
  parsed.hash = "";

  // 루트가 아닌 경로의 끝 슬래시 정리
  if (parsed.pathname.length > 1 && parsed.pathname.endsWith("/")) {
    parsed.pathname = parsed.pathname.replace(/\/+$/, "");
  }

  return parsed.toString();
}

function isInvalidatedUrl(
  rawUrl: string,
  normalizedUrl: string,
  invalidUrls?: ReadonlySet<string>
): boolean {
  if (!invalidUrls || invalidUrls.size === 0) {
    return false;
  }
  if (invalidUrls.has(rawUrl.trim()) || invalidUrls.has(normalizedUrl)) {
    return true;
  }
  for (const invalid of invalidUrls) {
    const normalizedInvalid = normalizeGenRankUrl(invalid);
    if (normalizedInvalid && normalizedInvalid === normalizedUrl) {
      return true;
    }
  }
  return false;
}

/**
 * GenRank.com 외부 URL 공통 검증 헬퍼
 * - 허용 호스트, https 스킴, 차단 경로(/api/*, 임시·만료·404 패턴),
 *   라이브 검증 플래그 및 서버 404 캐시(invalidUrls)를 일괄 검사한다.
 */
export function resolveSafeGenRankUrl(
  rawUrl: string | null | undefined,
  options?: GenRankUrlValidationOptions
): string | null {
  if (options?.isLiveVerified === false) {
    return null;
  }
  if (!rawUrl || typeof rawUrl !== "string") {
    return null;
  }

  const normalized = normalizeGenRankUrl(rawUrl);
  if (!normalized) {
    return null;
  }

  const parsed = new URL(normalized);
  const pathname = parsed.pathname.trim();
  if (!options?.allowRootPath && /^\/?$/.test(pathname)) {
    return null;
  }

  if (BLOCKED_PATH_PATTERNS.some((pattern) => pattern.test(pathname))) {
    return null;
  }

  if (isInvalidatedUrl(rawUrl, normalized, options?.invalidUrls)) {
    return null;
  }

  return normalized;
}

/**
 * 개별 GenRank 질문 상세 URL 검증 헬퍼
 * - 루트 경로(/), /api/*, 임시·만료 패턴, 404 확인 URL을 모두 차단한다.
 */
export function resolveSafeSourceQuestionUrl(
  rawUrl: string | null | undefined,
  options?: Omit<GenRankUrlValidationOptions, "allowRootPath">
): string | null {
  return resolveSafeGenRankUrl(rawUrl, {
    allowRootPath: false,
    isLiveVerified: options?.isLiveVerified,
    invalidUrls: options?.invalidUrls,
  });
}

function pickFirstSafeHub(
  candidates: Array<{
    url: string;
    kind: GenRankLinkKind;
    label: string;
    resolvedFrom: GenRankFallbackTarget;
  }>,
  invalidUrls?: ReadonlySet<string>
): GenRankResolvedLink {
  for (const candidate of candidates) {
    const safe = resolveSafeGenRankUrl(candidate.url, {
      allowRootPath: candidate.resolvedFrom === "home",
      invalidUrls,
    });
    if (safe) {
      return {
        kind: candidate.kind,
        label: candidate.label,
        url: safe,
        verified: false,
        fallbackApplied: true,
        resolvedFrom: candidate.resolvedFrom,
      };
    }
  }

  return {
    kind: "index",
    label: "GenRank.com",
    url: GENRANK_HUB_URLS.home,
    verified: false,
    fallbackApplied: true,
    resolvedFrom: "home",
  };
}

/**
 * 첫 화면 하단 푸터 전용 카테고리 순위 링크 해석기
 * - 개별 질문 URL 404 위험을 피하고 상위 카테고리 허브(/categories)로 연결한다.
 * - /categories가 차단된 경우 /ko-kr -> /index -> /newsroom 순으로 안전 폴백한다.
 */
export function resolveFooterCategoryLink(
  invalidUrls?: ReadonlySet<string>
): GenRankResolvedLink {
  return pickFirstSafeHub(
    [
      {
        url: GENRANK_HUB_URLS.categories,
        kind: "category",
        label: "카테고리 순위",
        resolvedFrom: "category",
      },
      {
        url: GENRANK_HUB_URLS.koreanIndex,
        kind: "index",
        label: "한국어 지수",
        resolvedFrom: "index",
      },
      {
        url: GENRANK_HUB_URLS.index,
        kind: "index",
        label: "AI 가시성 지수",
        resolvedFrom: "index",
      },
      {
        url: GENRANK_HUB_URLS.newsroom,
        kind: "newsroom",
        label: "GenRank 뉴스룸",
        resolvedFrom: "newsroom",
      },
    ],
    invalidUrls
  );
}

/**
 * 상세 영역(/artifact/[id], /gap/[museum]/[week], /gaps/[week])용
 * GenRank.com 출처 링크 묶음을 검증·조립한다.
 *
 * 폴백 규칙:
 * 1) 카테고리: 검증된 카테고리 상세 URL -> 실패 시 상위 카테고리 허브(/categories) -> /ko-kr
 * 2) 질문: 검증된 개별 질문 URL -> 실패 시 중복 링크를 만들지 않고 상위 카테고리 링크로 통합 폴백
 * 3) 브랜드/지수: 검증된 기관·브랜드 상세 URL -> 실패 시 한국어 지수(/ko-kr) -> AI 가시성 지수(/index)
 * 4) 뉴스룸: 방법론·공식 발표 검증 경로(/newsroom) 안전 연결
 */
export function resolveGenRankDetailLinks(params: {
  sourceQuestionUrl?: string | null;
  categoryUrl?: string | null;
  brandUrl?: string | null;
  brandLabel?: string | null;
  isLiveVerified?: boolean;
  invalidUrls?: ReadonlySet<string>;
}): {
  links: GenRankResolvedLink[];
  verifiedQuestionUrl: string | null;
  fallbackApplied: boolean;
} {
  const links: GenRankResolvedLink[] = [];
  const seenUrls = new Set<string>();
  let fallbackApplied = false;

  const pushUnique = (item: GenRankResolvedLink) => {
    const key = normalizeGenRankUrl(item.url) ?? item.url;
    if (seenUrls.has(key)) return;
    seenUrls.add(key);
    if (item.fallbackApplied) {
      fallbackApplied = true;
    }
    links.push(item);
  };

  // 1. 카테고리 링크 (검증된 개별 카테고리 상세 -> 상위 /categories -> /ko-kr)
  const verifiedCategory = resolveSafeGenRankUrl(params.categoryUrl, {
    allowRootPath: false,
    isLiveVerified: params.isLiveVerified,
    invalidUrls: params.invalidUrls,
  });
  if (verifiedCategory) {
    pushUnique({
      kind: "category",
      label: "박물관·문화 카테고리 순위",
      url: verifiedCategory,
      verified: true,
      fallbackApplied: false,
      resolvedFrom: "direct",
    });
  } else {
    pushUnique(
      pickFirstSafeHub(
        [
          {
            url: GENRANK_HUB_URLS.categories,
            kind: "category",
            label: "GenRank 카테고리 순위",
            resolvedFrom: "category",
          },
          {
            url: GENRANK_HUB_URLS.koreanIndex,
            kind: "index",
            label: "GenRank 한국어 지수",
            resolvedFrom: "index",
          },
          {
            url: GENRANK_HUB_URLS.index,
            kind: "index",
            label: "GenRank AI 가시성 지수",
            resolvedFrom: "index",
          },
        ],
        params.invalidUrls
      )
    );
  }

  // 2. 개별 질문 상세 링크 (검증 통과 시 노출, 실패 시 상위 카테고리 폴백 적용 표시)
  const verifiedQuestion = resolveSafeSourceQuestionUrl(params.sourceQuestionUrl, {
    isLiveVerified: params.isLiveVerified,
    invalidUrls: params.invalidUrls,
  });
  if (verifiedQuestion) {
    pushUnique({
      kind: "question",
      label: "원본 질문 보기",
      url: verifiedQuestion,
      verified: true,
      fallbackApplied: false,
      resolvedFrom: "direct",
    });
  } else {
    fallbackApplied = true;
  }

  // 3. 브랜드 상세 링크 (검증 통과 시 노출, 실패 시 한국어 지수 /ko-kr -> /index 폴백)
  const verifiedBrand = resolveSafeGenRankUrl(params.brandUrl, {
    allowRootPath: false,
    isLiveVerified: params.isLiveVerified,
    invalidUrls: params.invalidUrls,
  });
  if (verifiedBrand) {
    pushUnique({
      kind: "brand",
      label: params.brandLabel ? `${params.brandLabel} 브랜드 가시성` : "기관 브랜드 가시성",
      url: verifiedBrand,
      verified: true,
      fallbackApplied: false,
      resolvedFrom: "direct",
    });
  } else {
    pushUnique(
      pickFirstSafeHub(
        [
          {
            url: GENRANK_HUB_URLS.koreanIndex,
            kind: "index",
            label: "GenRank 한국어 지수",
            resolvedFrom: "index",
          },
          {
            url: GENRANK_HUB_URLS.index,
            kind: "index",
            label: "GenRank AI 가시성 지수",
            resolvedFrom: "index",
          },
        ],
        params.invalidUrls
      )
    );
  }

  // 4. 뉴스룸(지수·리포트 공식 안내) 안전 연결
  const safeNewsroom = resolveSafeGenRankUrl(GENRANK_HUB_URLS.newsroom, {
    allowRootPath: false,
    invalidUrls: params.invalidUrls,
  });
  if (safeNewsroom) {
    pushUnique({
      kind: "newsroom",
      label: "GenRank 뉴스룸",
      url: safeNewsroom,
      verified: false,
      fallbackApplied: !verifiedQuestion || !verifiedBrand,
      resolvedFrom: "newsroom",
    });
  }

  return {
    links,
    verifiedQuestionUrl: verifiedQuestion,
    fallbackApplied,
  };
}
