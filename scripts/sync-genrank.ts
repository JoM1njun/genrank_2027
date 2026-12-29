/**
 * GenRank 주간 배치 수집 스크립트
 *
 * 기능:
 * - /categories, /categories/{key}/questions, /questions/results(최대 50개 일괄) 호출
 * - If-None-Match(ETag) 304 캐시 재사용, X-GenRank-Stale 기록, 301(redirected_to)/410/retired 방어
 * - 무료 쿼터 보호 (분당 10 / 일일 100 / 월간 1,000)
 * - 누적 언급 엔티티 정규화(별칭·표기 차이 반영) -> data/snapshots/excluded_entities.json 저장
 * - 이번 주 빈틈 페이지용 요약 -> data/snapshots/genrank-weekly-gaps.json 저장
 *
 * 실행 예:
 *   node --experimental-strip-types scripts/sync-genrank.ts
 *   node --experimental-strip-types scripts/sync-genrank.ts --dry-run
 *   node --experimental-strip-types scripts/sync-genrank.ts --seed-fallback
 *   node --experimental-strip-types scripts/sync-genrank.ts --categories=museum,culture
 */

import path from "node:path";
import {
  GENRANK_ATTRIBUTION,
  calculateMeasuredWeekCount,
  getMeasurementWeekStart,
} from "../src/lib/attribution.ts";
import {
  KNOWN_ENTITY_ALIASES,
  normalizeEntityKey,
  resolveCanonicalEntity,
} from "../src/lib/server/entity-normalizer.ts";
import { DEFAULT_GALLERY_CLOSURES } from "../src/lib/server/gallery-closures.ts";
import type {
  ExcludedEntitiesSnapshot,
  ExcludedEntityRecord,
  GenRankRedirectEntry,
  GenRankRetiredEntry,
  GenRankStaleLogEntry,
  GenRankWeeklyGapsSnapshot,
} from "../src/lib/server/snapshot.ts";
import {
  loadServerEnvLocal,
  readJsonIfExists,
  writeJsonPretty,
} from "./lib/env-loader.ts";
import { GenRankHttpClient } from "./lib/http-cache.ts";
import { QuotaGuard } from "./lib/quota.ts";

const MAX_RESULTS_BATCH_SIZE = 50;
const MUSEUM_CATEGORY_PATTERN = /박물관|미술관|전시|문화|museum|gallery|art|culture|travel/i;

interface RawCategory {
  key?: string;
  slug?: string;
  id?: string;
  name?: string;
  title?: string;
  retired?: boolean;
  status?: string;
  redirected_to?: string;
}

interface RawQuestion {
  id?: string | number;
  slug?: string;
  question_id?: string | number;
  title?: string;
  text?: string;
  url?: string;
  page_url?: string;
  retired?: boolean;
  status?: string;
  redirected_to?: string;
}

interface ParsedCliOptions {
  dryRun: boolean;
  seedFallback: boolean;
  categoryFilter: string[];
  weekOverride: string | null;
}

function parseCliArgs(argv: string[]): ParsedCliOptions {
  const dryRun = argv.includes("--dry-run");
  const seedFallback = argv.includes("--seed-fallback");
  const categoriesArg = argv.find((a) => a.startsWith("--categories="));
  const weekArg = argv.find((a) => a.startsWith("--week="));

  return {
    dryRun,
    seedFallback,
    categoryFilter: categoriesArg
      ? categoriesArg
          .slice("--categories=".length)
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : [],
    weekOverride: weekArg ? weekArg.slice("--week=".length).trim() : null,
  };
}

function extractArray(payload: unknown, candidateKeys: string[]): unknown[] {
  if (Array.isArray(payload)) {
    return payload;
  }
  if (typeof payload === "object" && payload !== null) {
    const rec = payload as Record<string, unknown>;
    for (const key of candidateKeys) {
      const val = rec[key];
      if (Array.isArray(val)) {
        return val;
      }
    }
    if (typeof rec.data === "object" && rec.data !== null) {
      return extractArray(rec.data, candidateKeys);
    }
  }
  return [];
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/**
 * 단일 GenRank 결과 레코드에서 언급된 엔티티명, 본문 텍스트, 원문 URL을 추출한다.
 */
function extractMentionsFromResult(
  item: Record<string, unknown>,
  fallbackQuestionUrl: string
): {
  entities: string[];
  rawTexts: string[];
  questionUrl: string;
} {
  const entities: string[] = [];
  const rawTexts: string[] = [];

  const questionUrl =
    (typeof item.question_url === "string" && item.question_url) ||
    (typeof item.url === "string" && item.url) ||
    (typeof item.page_url === "string" && item.page_url) ||
    fallbackQuestionUrl;

  const listFieldNames = [
    "entities",
    "mentions",
    "mentioned_entities",
    "brands",
    "artifacts",
    "recommendations",
    "items",
    "rankings",
  ];

  const collectFromNode = (node: unknown, depth: number): void => {
    if (depth > 5 || node === null || node === undefined) {
      return;
    }
    if (typeof node === "string") {
      if (node.length >= 2 && node.length <= 80) {
        entities.push(node);
      }
      if (node.length > 10) {
        rawTexts.push(node);
      }
      return;
    }
    if (Array.isArray(node)) {
      for (const child of node) {
        collectFromNode(child, depth + 1);
      }
      return;
    }
    if (typeof node === "object") {
      const obj = node as Record<string, unknown>;
      for (const nameKey of ["name", "entity", "brand", "title", "label", "artifact_name"]) {
        if (typeof obj[nameKey] === "string" && obj[nameKey].trim()) {
          entities.push(obj[nameKey].trim());
        }
      }
      for (const textKey of ["answer", "response", "text", "content", "summary", "snippet"]) {
        if (typeof obj[textKey] === "string" && obj[textKey].trim()) {
          rawTexts.push(obj[textKey].trim());
        }
      }
      for (const listKey of listFieldNames) {
        if (listKey in obj) {
          collectFromNode(obj[listKey], depth + 1);
        }
      }
      for (const nestedKey of ["answers", "responses", "models", "results"]) {
        if (nestedKey in obj) {
          collectFromNode(obj[nestedKey], depth + 1);
        }
      }
    }
  };

  collectFromNode(item, 0);

  // 본문 텍스트에서 알려진 대표 유물/박물관 별칭이 직접 언급된 경우도 포착
  const combinedNormText = normalizeEntityKey(rawTexts.join(" "));
  if (combinedNormText.length > 0) {
    for (const rule of KNOWN_ENTITY_ALIASES) {
      const keys = [rule.canonical, ...rule.aliases].map(normalizeEntityKey);
      if (keys.some((k) => k.length >= 3 && combinedNormText.includes(k))) {
        entities.push(rule.canonical);
      }
    }
  }

  return { entities, rawTexts, questionUrl };
}

/**
 * 누적 excluded_entities 맵에 정규화 엔티티를 병합한다.
 */
function mergeExcludedEntity(
  store: Map<string, ExcludedEntityRecord>,
  rawEntity: string,
  weekStart: string,
  questionUrl: string
): void {
  const resolved = resolveCanonicalEntity(rawEntity);
  if (!resolved.normalized_key || resolved.normalized_key.length < 2) {
    return;
  }

  const existing = store.get(resolved.normalized_key);
  if (existing) {
    existing.mention_count += 1;
    existing.last_seen_week = weekStart;
    if (!existing.aliases.includes(rawEntity.trim())) {
      existing.aliases.push(rawEntity.trim());
    }
    if (questionUrl && !existing.source_question_urls.includes(questionUrl)) {
      existing.source_question_urls.push(questionUrl);
    }
    if (existing.category === "unknown" && resolved.category !== "unknown") {
      existing.category = resolved.category;
    }
    return;
  }

  store.set(resolved.normalized_key, {
    canonical: resolved.canonical,
    normalized_key: resolved.normalized_key,
    category: resolved.category,
    aliases: Array.from(new Set([resolved.canonical, rawEntity.trim()])),
    mention_count: 1,
    first_seen_week: weekStart,
    last_seen_week: weekStart,
    source_question_urls: questionUrl ? [questionUrl] : [GENRANK_ATTRIBUTION.siteUrl],
  });
}

function buildSeedFallbackData(weekStart: string): {
  rawMentions: Array<{ entity: string; questionUrl: string }>;
  totalAnswersChecked: number;
  answersMentioningClosed: number;
  sourceUrls: string[];
} {
  // docs/spec-one-artifact.md 1절/6절 2차본 기준 초기 베이스라인 데이터
  const defaultQuestionUrl = `${GENRANK_ATTRIBUTION.siteUrl}/questions/korea-museum-recommendation`;
  return {
    rawMentions: [
      { entity: "국립중앙박물관", questionUrl: defaultQuestionUrl },
      { entity: "금동미륵보살반가사유상 (국보 제83호)", questionUrl: defaultQuestionUrl },
      { entity: "반가사유상", questionUrl: defaultQuestionUrl },
      { entity: "경천사지 10층 석탑", questionUrl: defaultQuestionUrl },
      { entity: "경천사지 십층석탑", questionUrl: defaultQuestionUrl },
      { entity: "청자 상감운학문 매병", questionUrl: defaultQuestionUrl },
      { entity: "백자 달항아리", questionUrl: defaultQuestionUrl },
      { entity: "황남대총 북분 금관", questionUrl: defaultQuestionUrl },
    ],
    totalAnswersChecked: 6,
    answersMentioningClosed: 0,
    sourceUrls: [defaultQuestionUrl],
  };
}

async function main(): Promise<void> {
  const cwd = process.cwd();
  loadServerEnvLocal(cwd);
  const options = parseCliArgs(process.argv.slice(2));

  const weekStart = options.weekOverride ?? getMeasurementWeekStart();
  const excludedOutPath = path.join(cwd, "data", "snapshots", "excluded_entities.json");
  const gapsOutPath = path.join(cwd, "data", "snapshots", "genrank-weekly-gaps.json");

  const previousSnapshot = readJsonIfExists<ExcludedEntitiesSnapshot>(excludedOutPath);
  const firstMeasuredWeek =
    previousSnapshot?.first_measured_week ?? GENRANK_ATTRIBUTION.baselineWeekStart;
  const measuredWeekCount = calculateMeasuredWeekCount(firstMeasuredWeek, weekStart);

  // 이전 누적 엔티티 로드 (새 주마다 누적 갱신)
  const entityMap = new Map<string, ExcludedEntityRecord>();
  if (previousSnapshot?.excluded_entities) {
    for (const prev of previousSnapshot.excluded_entities) {
      entityMap.set(prev.normalized_key, {
        ...prev,
        aliases: [...prev.aliases],
        source_question_urls: [...prev.source_question_urls],
      });
    }
  }

  const staleResponses: GenRankStaleLogEntry[] = [];
  const redirects: GenRankRedirectEntry[] = [];
  const retiredResources: GenRankRetiredEntry[] = [];

  let categoriesChecked = 0;
  let questionsChecked = 0;
  let batchesRequested = 0;
  let notModified304Count = 0;
  let totalAiAnswersChecked = 0;
  let answersMentioningClosed = 0;
  const collectedQuestionUrls = new Set<string>();

  if (options.dryRun || options.seedFallback) {
    const modeLabel = options.seedFallback ? "seed-fallback" : "dry-run";
    console.log(`[sync-genrank] ${modeLabel} 모드로 실행 (외부 API 호출 0건, 쿼터 보호)`);

    const seed = buildSeedFallbackData(weekStart);
    for (const row of seed.rawMentions) {
      mergeExcludedEntity(entityMap, row.entity, weekStart, row.questionUrl);
      collectedQuestionUrls.add(row.questionUrl);
    }
    totalAiAnswersChecked = seed.totalAnswersChecked;
    answersMentioningClosed = seed.answersMentioningClosed;
  } else {
    const baseUrl = process.env.GENRANK_BASE_URL;
    const apiKey = process.env.GENRANK_API_KEY;
    if (!baseUrl || !apiKey) {
      throw new Error(
        "GENRANK_BASE_URL 또는 GENRANK_API_KEY가 .env.local에 설정되어 있지 않습니다."
      );
    }

    const quotaGuard = new QuotaGuard(cwd);
    const client = new GenRankHttpClient(baseUrl, apiKey, quotaGuard, cwd);

    // 1. /categories 조회
    const categoriesRes = await client.requestJson("/categories");
    if (categoriesRes.fromCache304) notModified304Count += 1;
    if (categoriesRes.staleHeader) {
      staleResponses.push({
        endpoint: "/categories",
        header_value: categoriesRes.staleHeader,
        observed_at: new Date().toISOString(),
      });
    }
    if (categoriesRes.redirectedTo) {
      redirects.push({
        from: "/categories",
        redirected_to: categoriesRes.redirectedTo,
        status: categoriesRes.status,
        observed_at: new Date().toISOString(),
      });
    }
    if (categoriesRes.retired) {
      retiredResources.push({
        resource: "/categories",
        reason: categoriesRes.retiredReason ?? "retired",
        status: categoriesRes.status,
        observed_at: new Date().toISOString(),
      });
    }

    const rawCategories = extractArray(categoriesRes.data, [
      "categories",
      "items",
      "data",
    ]) as RawCategory[];

    const targetCategories = rawCategories.filter((cat) => {
      if (cat.retired === true || cat.status === "retired") {
        retiredResources.push({
          resource: `/categories/${cat.key ?? cat.slug ?? cat.id ?? "unknown"}`,
          reason: "category_retired_flag",
          observed_at: new Date().toISOString(),
        });
        return false;
      }
      const key = String(cat.key ?? cat.slug ?? cat.id ?? "");
      const label = `${key} ${cat.name ?? ""} ${cat.title ?? ""}`;
      if (options.categoryFilter.length > 0) {
        return options.categoryFilter.some(
          (f) => f.toLowerCase() === key.toLowerCase() || label.toLowerCase().includes(f.toLowerCase())
        );
      }
      return MUSEUM_CATEGORY_PATTERN.test(label);
    });

    // 2. /categories/{key}/questions 조회
    const collectedQuestions: Array<{ id: string; url: string }> = [];
    for (const cat of targetCategories) {
      const catKey = String(cat.redirected_to ?? cat.key ?? cat.slug ?? cat.id ?? "").trim();
      if (!catKey) continue;
      categoriesChecked += 1;

      const endpoint = `/categories/${encodeURIComponent(catKey)}/questions`;
      const qRes = await client.requestJson(endpoint);
      if (qRes.fromCache304) notModified304Count += 1;
      if (qRes.staleHeader) {
        staleResponses.push({
          endpoint,
          header_value: qRes.staleHeader,
          observed_at: new Date().toISOString(),
        });
      }
      if (qRes.redirectedTo) {
        redirects.push({
          from: endpoint,
          redirected_to: qRes.redirectedTo,
          status: qRes.status,
          observed_at: new Date().toISOString(),
        });
      }
      if (qRes.retired) {
        retiredResources.push({
          resource: endpoint,
          reason: qRes.retiredReason ?? "retired",
          status: qRes.status,
          observed_at: new Date().toISOString(),
        });
        continue;
      }

      const rawQuestions = extractArray(qRes.data, ["questions", "items", "data"]) as RawQuestion[];
      for (const q of rawQuestions) {
        if (q.retired === true || q.status === "retired") {
          retiredResources.push({
            resource: `question:${q.id ?? q.slug ?? "unknown"}`,
            reason: "question_retired_flag",
            observed_at: new Date().toISOString(),
          });
          continue;
        }
        if (q.redirected_to) {
          redirects.push({
            from: String(q.id ?? q.slug ?? ""),
            redirected_to: q.redirected_to,
            status: 301,
            observed_at: new Date().toISOString(),
          });
        }
        const qId = String(q.redirected_to ?? q.question_id ?? q.id ?? q.slug ?? "").trim();
        if (!qId) continue;
        const qUrl =
          q.page_url ??
          q.url ??
          `${GENRANK_ATTRIBUTION.siteUrl}/questions/${encodeURIComponent(q.slug ?? qId)}`;
        collectedQuestions.push({ id: qId, url: qUrl });
        collectedQuestionUrls.add(qUrl);
      }
    }

    questionsChecked = collectedQuestions.length;

    // 3. /questions/results 최대 50개 일괄 배치 조회
    const questionUrlMap = new Map(collectedQuestions.map((q) => [q.id, q.url]));
    const batches = chunkArray(
      Array.from(new Set(collectedQuestions.map((q) => q.id))),
      MAX_RESULTS_BATCH_SIZE
    );

    for (const batchIds of batches) {
      batchesRequested += 1;
      const queryPath = `/questions/results?ids=${encodeURIComponent(batchIds.join(","))}`;
      const res = await client.requestJson(queryPath, {
        method: "GET",
        cacheKey: `GET:/questions/results:${batchIds.join(",")}`,
      });

      if (res.fromCache304) notModified304Count += 1;
      if (res.staleHeader) {
        staleResponses.push({
          endpoint: "/questions/results",
          header_value: res.staleHeader,
          observed_at: new Date().toISOString(),
        });
      }
      if (res.redirectedTo) {
        redirects.push({
          from: "/questions/results",
          redirected_to: res.redirectedTo,
          status: res.status,
          observed_at: new Date().toISOString(),
        });
      }
      if (res.retired) {
        retiredResources.push({
          resource: `/questions/results(batch:${batchesRequested})`,
          reason: res.retiredReason ?? "retired",
          status: res.status,
          observed_at: new Date().toISOString(),
        });
        continue;
      }

      const resultItems = extractArray(res.data, ["results", "items", "data"]);
      for (const rawItem of resultItems) {
        if (typeof rawItem !== "object" || rawItem === null) continue;
        const rec = rawItem as Record<string, unknown>;

        if (rec.retired === true || rec.status === "retired") {
          retiredResources.push({
            resource: `result:${String(rec.question_id ?? rec.id ?? "unknown")}`,
            reason: "result_retired_flag",
            observed_at: new Date().toISOString(),
          });
          continue;
        }
        if (typeof rec.redirected_to === "string" && rec.redirected_to.trim()) {
          redirects.push({
            from: String(rec.question_id ?? rec.id ?? "result"),
            redirected_to: rec.redirected_to.trim(),
            status: 301,
            observed_at: new Date().toISOString(),
          });
        }

        const qId = String(rec.question_id ?? rec.id ?? "");
        const fallbackUrl = questionUrlMap.get(qId) ?? GENRANK_ATTRIBUTION.siteUrl;
        const extracted = extractMentionsFromResult(rec, fallbackUrl);
        collectedQuestionUrls.add(extracted.questionUrl);
        totalAiAnswersChecked += 1;

        for (const entity of extracted.entities) {
          mergeExcludedEntity(entityMap, entity, weekStart, extracted.questionUrl);
        }

        const joinedAnswerText = extracted.rawTexts.join(" ");
        const mentionedClosed = DEFAULT_GALLERY_CLOSURES.some((rule) =>
          [rule.gallery_name, ...rule.keywords].some((kw) => joinedAnswerText.includes(kw))
        );
        if (mentionedClosed) {
          answersMentioningClosed += 1;
        }
      }
    }
  }

  const excludedEntities = Array.from(entityMap.values()).sort(
    (a, b) => b.mention_count - a.mention_count || a.canonical.localeCompare(b.canonical, "ko")
  );

  const snapshotMode: ExcludedEntitiesSnapshot["mode"] = options.seedFallback
    ? "seed-fallback"
    : options.dryRun
      ? "dry-run"
      : "live";

  const excludedSnapshot: ExcludedEntitiesSnapshot = {
    schema_version: "1.0.0",
    week_start: weekStart,
    first_measured_week: firstMeasuredWeek,
    measured_week_count: measuredWeekCount,
    generated_at: new Date().toISOString(),
    mode: snapshotMode,
    attribution: {
      credit: GENRANK_ATTRIBUTION.footerLabel,
      site_url: GENRANK_ATTRIBUTION.siteUrl,
    },
    sync_audit: {
      categories_checked: categoriesChecked,
      questions_checked: questionsChecked,
      batches_requested: batchesRequested,
      not_modified_304_count: notModified304Count,
      stale_responses: staleResponses,
      redirects,
      retired_resources: retiredResources,
    },
    excluded_entities: excludedEntities,
  };

  const artifactMentionNames = excludedEntities
    .filter((e) => e.category === "artifact")
    .map((e) => e.canonical);

  const gapsSnapshot: GenRankWeeklyGapsSnapshot = {
    schema_version: "1.0.0",
    week_start: weekStart,
    first_measured_week: firstMeasuredWeek,
    measured_week_count: measuredWeekCount,
    generated_at: new Date().toISOString(),
    museums: [
      {
        museum_id: "nmk",
        museum_name: "국립중앙박물관",
        ai_mentioned_artifacts: artifactMentionNames,
        closed_galleries_active: DEFAULT_GALLERY_CLOSURES.map((rule) => ({
          gallery_name: rule.gallery_name,
          closed_until: rule.closed_until,
          mentioned_in_ai_answers: false,
        })),
        total_ai_answers_checked: totalAiAnswersChecked,
        answers_mentioning_closed_galleries: answersMentioningClosed,
        source_question_urls:
          collectedQuestionUrls.size > 0
            ? Array.from(collectedQuestionUrls)
            : [GENRANK_ATTRIBUTION.siteUrl],
      },
    ],
  };

  if (!options.dryRun) {
    writeJsonPretty(excludedOutPath, excludedSnapshot);
    writeJsonPretty(gapsOutPath, gapsSnapshot);
    console.log(
      `[sync-genrank] 완료: week_start=${weekStart}, 누적 제외 엔티티=${excludedEntities.length}건, 304=${notModified304Count}, stale=${staleResponses.length}`
    );
  } else {
    console.log(
      `[sync-genrank] dry-run 완료 (파일 미기록): week_start=${weekStart}, 정규화 엔티티=${excludedEntities.length}건`
    );
  }
}

main().catch((error) => {
  console.error("[sync-genrank] 실패:", error instanceof Error ? error.message : error);
  process.exit(1);
});
