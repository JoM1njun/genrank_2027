/**
 * GenRank AI 답변 언급 엔티티 정규화 및 별칭(Alias) 통합 모듈
 *
 * - 표기 차이(띄어쓰기, 국보/보물 지정번호, 한자어/아라비아 숫자, 괄호 부연, 별칭)를
 *   단일 정규화 키로 통합하여 후보 유물 제외 판정의 누락을 방지한다.
 */

export interface EntityAliasRule {
  canonical: string;
  aliases: string[];
  category: "artifact" | "museum" | "gallery";
}

export const KNOWN_ENTITY_ALIASES: EntityAliasRule[] = [
  {
    canonical: "반가사유상",
    category: "artifact",
    aliases: [
      "반가사유상",
      "금동미륵보살반가사유상",
      "금동반가사유상",
      "사유의방반가사유상",
      "국보83호반가사유상",
      "국보78호반가사유상",
      "국보제83호반가사유상",
      "국보제78호반가사유상",
      "미륵보살반가사유상",
      "pensivebodhisattva",
    ],
  },
  {
    canonical: "경천사지 십층석탑",
    category: "artifact",
    aliases: [
      "경천사지십층석탑",
      "경천사십층석탑",
      "경천사지10층석탑",
      "경천사10층석탑",
      "경천사석탑",
      "tenstorystonepagodaofgyeongcheonsatemple",
    ],
  },
  {
    canonical: "청자 상감운학문 매병",
    category: "artifact",
    aliases: [
      "청자상감운학문매병",
      "청자운학문매병",
      "상감운학문매병",
      "청자상감구름학무늬매병",
    ],
  },
  {
    canonical: "청자 칠보무늬 향로",
    category: "artifact",
    aliases: [
      "청자칠보무늬향로",
      "청자투각칠보문뚜껑향로",
      "청자칠보문향로",
      "청자투각칠보무늬향로",
    ],
  },
  {
    canonical: "백자 달항아리",
    category: "artifact",
    aliases: ["백자달항아리", "달항아리", "조선백자달항아리", "moonjar"],
  },
  {
    canonical: "신라 금관",
    category: "artifact",
    aliases: [
      "신라금관",
      "황남대총북분금관",
      "황남대총금관",
      "금관총금관",
      "서봉총금관",
      "천마총금관",
      "금관",
    ],
  },
  {
    canonical: "백제 금동대향로",
    category: "artifact",
    aliases: ["백제금동대향로", "금동대향로"],
  },
  {
    canonical: "빗살무늬토기",
    category: "artifact",
    aliases: ["빗살무늬토기", "신석기빗살무늬토기", "암사동빗살무늬토기"],
  },
  {
    canonical: "국립중앙박물관",
    category: "museum",
    aliases: ["국립중앙박물관", "용산국립중앙박물관", "중박", "nationalmuseumofkorea", "nmk"],
  },
  {
    canonical: "국립현대미술관",
    category: "museum",
    aliases: [
      "국립현대미술관",
      "국립현대미술관서울",
      "국립현대미술관서울관",
      "국현미",
      "mmca",
      "nationalmuseumofmodernandcontemporaryart",
    ],
  },
];

const KOREAN_NUMERAL_REPLACEMENTS: Array<[RegExp, string]> = [
  [/10층/g, "십층"],
  [/9층/g, "구층"],
  [/7층/g, "칠층"],
  [/5층/g, "오층"],
  [/3층/g, "삼층"],
];

/**
 * 비교용 정규화 키를 생성한다(공백·기호·지정번호 제거, 소문자 통일).
 */
export function normalizeEntityKey(raw: string): string {
  let text = raw.normalize("NFKC").trim().toLowerCase();

  // 괄호 안 부연 설명 제거 (예: "반가사유상 (국보 제83호)")
  text = text.replace(/\([^)]*\)|\[[^\]]*\]/g, " ");
  // 문화재 지정 접두어/번호 제거
  text = text.replace(/(국보|보물|사적|중요민속문화재)\s*(제?\s*\d+\s*호)?/g, " ");
  // 숫자 층 표기 통일
  for (const [pattern, replacement] of KOREAN_NUMERAL_REPLACEMENTS) {
    text = text.replace(pattern, replacement);
  }
  // 따옴표, 중점, 하이픈, 공백 제거
  text = text.replace(/[\s·・•\-_'"`「」『』<>《》,.:;!?/\\]+/g, "");
  return text;
}

const ALIAS_LOOKUP: Map<string, { canonical: string; category: EntityAliasRule["category"] }> =
  new Map();

for (const rule of KNOWN_ENTITY_ALIASES) {
  const canonicalKey = normalizeEntityKey(rule.canonical);
  ALIAS_LOOKUP.set(canonicalKey, { canonical: rule.canonical, category: rule.category });
  for (const alias of rule.aliases) {
    ALIAS_LOOKUP.set(normalizeEntityKey(alias), {
      canonical: rule.canonical,
      category: rule.category,
    });
  }
}

export interface NormalizedEntityResult {
  canonical: string;
  normalized_key: string;
  category: EntityAliasRule["category"] | "unknown";
  matched_alias: boolean;
}

/**
 * 원문 엔티티 문자열을 정규화하고 등록된 별칭 사전과 매칭한다.
 */
export function resolveCanonicalEntity(raw: string): NormalizedEntityResult {
  const trimmed = raw.normalize("NFKC").trim();
  const key = normalizeEntityKey(trimmed);

  const exact = ALIAS_LOOKUP.get(key);
  if (exact) {
    return {
      canonical: exact.canonical,
      normalized_key: normalizeEntityKey(exact.canonical),
      category: exact.category,
      matched_alias: true,
    };
  }

  // 부분 포함 매칭 (예: "사유의 방의 금동미륵보살반가사유상")
  for (const [aliasKey, target] of ALIAS_LOOKUP.entries()) {
    if (aliasKey.length >= 4 && key.includes(aliasKey)) {
      return {
        canonical: target.canonical,
        normalized_key: normalizeEntityKey(target.canonical),
        category: target.category,
        matched_alias: true,
      };
    }
  }

  return {
    canonical: trimmed,
    normalized_key: key,
    category: "unknown",
    matched_alias: false,
  };
}

/**
 * 유물 명칭이 GenRank 제외 목록(정규화 키 배열 또는 별칭 포함)에 해당하는지 판정한다.
 */
export function isArtifactExcludedByAi(
  artifactTitle: string,
  excludedNormalizedKeys: Iterable<string>
): boolean {
  const resolved = resolveCanonicalEntity(artifactTitle);
  const targetKey = resolved.normalized_key;
  if (!targetKey) {
    return false;
  }

  for (const excludedKey of excludedNormalizedKeys) {
    if (!excludedKey) {
      continue;
    }
    if (
      targetKey === excludedKey ||
      (excludedKey.length >= 4 && targetKey.includes(excludedKey)) ||
      (targetKey.length >= 4 && excludedKey.includes(targetKey))
    ) {
      return true;
    }
  }
  return false;
}
