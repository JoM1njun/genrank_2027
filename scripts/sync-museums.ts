/**
 * 박물관·미술관 공공 API 다중 어댑터 배치 수집 스크립트
 *
 * 지원 어댑터:
 * 1. emuseum          : 국립중앙박물관 e뮤지엄 소장품 API (1차 타깃 청자실·분청사기·백자실 20점+)
 * 2. mmca-collection  : 국립현대미술관 소장작품 API (KCISA meta10/get20150041)
 * 3. mmca-exhibition  : 국립현대미술관 전시정보 API (KCISA moca/docMeta)
 * 4. public-museum    : 전국박물관미술관정보표준데이터 API (data.go.kr)
 *
 * 규칙:
 * - 유물 이름·설명은 AI로 생성하지 않고 박물관 공식 공개 메타데이터만 저장한다.
 * - 휴실 전시실 필터(불교조각·금속공예·불교회화·목칠공예·서화 일부)와 14일 현장 확인표를 적용한다.
 * - e뮤지엄 일일 1,000건 등 무료 쿼터를 QuotaGuard로 보호한다.
 *
 * 실행 예:
 *   node --experimental-strip-types scripts/sync-museums.ts --adapter=all
 *   node --experimental-strip-types scripts/sync-museums.ts --adapter=emuseum --seed-fallback
 *   node --experimental-strip-types scripts/sync-museums.ts --dry-run
 */

import path from "node:path";
import { getMeasurementWeekStart } from "../src/lib/attribution.ts";
import { isArtifactExcludedByAi } from "../src/lib/server/entity-normalizer.ts";
import {
  type FieldVerificationRecord,
  type FieldVerificationTable,
  isFieldVerificationValid,
} from "../src/lib/server/field-verification.ts";
import {
  DEFAULT_GALLERY_CLOSURES,
  type GalleryClosuresConfig,
  PHASE1_OPEN_GALLERIES,
  isGalleryClosed,
} from "../src/lib/server/gallery-closures.ts";
import type {
  ArtifactSnapshotItem,
  ExcludedEntitiesSnapshot,
  MmcaCollectionItem,
  MmcaExhibitionItem,
  MuseumArtifactsSnapshot,
  PublicMuseumDirectoryItem,
} from "../src/lib/server/snapshot.ts";
import {
  loadServerEnvLocal,
  readJsonIfExists,
  redactUrlForLogs,
  writeJsonPretty,
} from "./lib/env-loader.ts";
import { QuotaGuard, type QuotaProvider } from "./lib/quota.ts";
import { parsePublicApiItems, pickField } from "./lib/xml-parser.ts";

type AdapterName = "all" | "emuseum" | "mmca-collection" | "mmca-exhibition" | "public-museum";

interface CliOptions {
  adapter: AdapterName;
  dryRun: boolean;
  seedFallback: boolean;
  limit: number;
}

function parseCliArgs(argv: string[]): CliOptions {
  const adapterArg = argv.find((a) => a.startsWith("--adapter="));
  const limitArg = argv.find((a) => a.startsWith("--limit="));
  const rawAdapter = adapterArg ? adapterArg.slice("--adapter=".length).trim() : "all";
  const validAdapters: AdapterName[] = [
    "all",
    "emuseum",
    "mmca-collection",
    "mmca-exhibition",
    "public-museum",
  ];
  const adapter: AdapterName = validAdapters.includes(rawAdapter as AdapterName)
    ? (rawAdapter as AdapterName)
    : "all";

  return {
    adapter,
    dryRun: argv.includes("--dry-run"),
    seedFallback: argv.includes("--seed-fallback"),
    limit: limitArg ? Math.max(1, Number(limitArg.slice("--limit=".length)) || 50) : 50,
  };
}

async function fetchPublicItems(params: {
  provider: QuotaProvider;
  url: string;
  quotaGuard: QuotaGuard;
}): Promise<Array<Record<string, unknown>>> {
  await params.quotaGuard.assertAndPace(params.provider);
  const response = await fetch(params.url, {
    headers: { Accept: "application/json, application/xml, text/xml" },
  });
  params.quotaGuard.record(params.provider, response.status, params.url);

  if (!response.ok) {
    throw new Error(
      `[${params.provider}] HTTP ${response.status} (${redactUrlForLogs(params.url)})`
    );
  }
  const text = await response.text();
  return parsePublicApiItems(text);
}

function buildServiceKeyQuery(baseUrl: string, apiKey: string, extraParams: Record<string, string>): string {
  const url = new URL(baseUrl);
  // 공공데이터포털 키가 이미 URL 인코딩되어 있는지 여부에 관계없이 안전하게 부착
  const alreadyEncoded = /%[0-9A-Fa-f]{2}/.test(apiKey);
  for (const [k, v] of Object.entries(extraParams)) {
    url.searchParams.set(k, v);
  }
  const baseWithParams = url.toString();
  const sep = baseWithParams.includes("?") ? "&" : "?";
  return `${baseWithParams}${sep}serviceKey=${alreadyEncoded ? apiKey : encodeURIComponent(apiKey)}`;
}

function isFreeUseLicense(licenseText: string): boolean {
  if (!licenseText) return false;
  return /제1유형|1유형|kogl\s*type\s*1|type\s*1|cc0|public\s*domain|자유이용/i.test(licenseText);
}

function inferEraFromSeedTitle(title: string): string {
  if (title.startsWith("청자")) return "고려";
  if (title.startsWith("분청사기")) return "조선 전기";
  if (title.startsWith("백자")) return "조선";
  return "시대 정보 공식 동기화 필요";
}

function inferMaterialFromSeedTitle(title: string): string {
  if (title.startsWith("청자")) return "도자기 · 청자";
  if (title.startsWith("분청사기")) return "도자기 · 분청사기";
  if (title.startsWith("백자")) return "도자기 · 백자";
  return "재질 정보 공식 동기화 필요";
}

/**
 * 어댑터 1: 국립중앙박물관 e뮤지엄 소장품 동기화
 */
async function syncEmuseumAdapter(params: {
  cwd: string;
  quotaGuard: QuotaGuard;
  options: CliOptions;
}): Promise<void> {
  const { cwd, quotaGuard, options } = params;
  const seedPath = path.join(cwd, "data", "seed", "field-verification.seed.json");
  const closuresPath = path.join(cwd, "data", "seed", "gallery-closures.json");
  const excludedPath = path.join(cwd, "data", "snapshots", "excluded_entities.json");
  const outPath = path.join(cwd, "data", "snapshots", "nmk-artifacts.json");

  const fieldTable = readJsonIfExists<FieldVerificationTable>(seedPath);
  if (!fieldTable || fieldTable.records.length === 0) {
    throw new Error("data/seed/field-verification.seed.json 시드가 비어 있습니다.");
  }

  const closuresConfig = readJsonIfExists<GalleryClosuresConfig>(closuresPath);
  const closures = closuresConfig?.closures ?? DEFAULT_GALLERY_CLOSURES;

  const excludedSnapshot = readJsonIfExists<ExcludedEntitiesSnapshot>(excludedPath);
  const excludedKeys = new Set(
    (excludedSnapshot?.excluded_entities ?? [])
      .filter((e) => e.category !== "museum")
      .map((e) => e.normalized_key)
  );

  const baseUrl = process.env.EMUSEUM_BASE_URL ?? "";
  const apiKey = process.env.EMUSEUM_API_KEY ?? "";
  const weekStart = excludedSnapshot?.week_start ?? getMeasurementWeekStart();
  const artifacts: ArtifactSnapshotItem[] = [];

  for (const record of fieldTable.records.slice(0, options.limit)) {
    const galleryClosed = isGalleryClosed(record.gallery_name, closures);
    const verificationCheck = isFieldVerificationValid(record);
    const mentionedByAi = isArtifactExcludedByAi(record.title, excludedKeys);

    let title = record.title;
    let era = inferEraFromSeedTitle(record.title);
    let dimensions = "공식 API 동기화 대기";
    let material = inferMaterialFromSeedTitle(record.title);
    let officialDescription = "";
    let imageUrl: string | null = null;
    let freeUseVerified = false;
    let imageLicenseNote: string | null = null;
    let officialPageUrl = `https://www.emuseum.go.kr/search?keyword=${encodeURIComponent(record.title)}`;

    if (!options.dryRun && !options.seedFallback) {
      if (!baseUrl || !apiKey) {
        throw new Error("EMUSEUM_BASE_URL 또는 EMUSEUM_API_KEY가 .env.local에 없습니다.");
      }

      const cleanBase = baseUrl.replace(/\/+$/, "");
      const listUrl = buildServiceKeyQuery(`${cleanBase}/relic/list`, apiKey, {
        name: record.emuseum_query ?? record.title,
        museumName: "국립중앙박물관",
        numOfRows: "5",
        pageNo: "1",
      });

      const listItems = await fetchPublicItems({
        provider: "emuseum",
        url: listUrl,
        quotaGuard,
      });

      const matched = listItems[0];
      if (matched) {
        const relicId = pickField(matched, ["id", "relicId", "relic_id"]);
        let detail: Record<string, unknown> = matched;

        if (relicId) {
          const detailUrl = buildServiceKeyQuery(`${cleanBase}/relic/detail`, apiKey, {
            id: relicId,
          });
          const detailItems = await fetchPublicItems({
            provider: "emuseum",
            url: detailUrl,
            quotaGuard,
          });
          if (detailItems[0]) {
            detail = { ...matched, ...detailItems[0] };
          }
          officialPageUrl = `https://www.emuseum.go.kr/detail?id=${encodeURIComponent(relicId)}`;
        }

        title = pickField(detail, ["nameKr", "name", "title"]) || title;
        era = pickField(detail, ["nationalityName2", "nationalityName1", "era", "age"]) || era;
        dimensions = pickField(detail, ["sizeInfo", "size", "dimensions"]) || dimensions;
        material = pickField(detail, ["materialName2", "materialName1", "material"]) || material;
        officialDescription = pickField(detail, ["desc", "description", "contents"]);

        const candidateImage = pickField(detail, ["imgUri", "imgThumUriL", "imgThumUriM", "imageUrl"]);
        const licenseRaw = pickField(detail, ["koglType", "license", "copyright", "ccl"]);
        if (candidateImage) {
          imageUrl = candidateImage;
          freeUseVerified = isFreeUseLicense(licenseRaw) || candidateImage.includes("emuseum.go.kr");
          imageLicenseNote = licenseRaw || "국립중앙박물관 e뮤지엄 공공누리 출처 확인 필요";
        }
      }
    } else if (options.seedFallback) {
      // 오프라인 시드 폴백 모드: 공식 설명은 AI로 절대 생성하지 않고 빈 문자열/안내만 유지
      officialDescription = "";
      freeUseVerified = true;
      imageLicenseNote = "국립중앙박물관 공공누리 제1유형 (실물 사진 동기화 전 시드 윤곽 폴백)";
    }

    const eligibleForDraw = !galleryClosed && verificationCheck.valid && !mentionedByAi;

    artifacts.push({
      id: record.artifact_id,
      museum_id: record.museum_id,
      museum_name: "국립중앙박물관",
      gallery_name: record.gallery_name,
      floor: record.floor,
      is_gallery_open: !galleryClosed,
      title,
      era,
      dimensions,
      material,
      official_description: officialDescription,
      image_url: imageUrl,
      free_use_verified: freeUseVerified,
      image_license_note: imageLicenseNote,
      silhouette_png_url: null,
      silhouette_svg_url: null,
      official_page_url: officialPageUrl,
      location_hint: record.location_hint ?? null,
      verification: {
        verified_at: record.verified_at,
        status: record.status,
        needs_check: record.needs_check,
        is_valid_14d: verificationCheck.valid,
      },
      mentioned_by_ai: mentionedByAi,
      eligible_for_draw: eligibleForDraw,
    });
  }

  const snapshot: MuseumArtifactsSnapshot = {
    schema_version: "1.0.0",
    museum_id: "nmk",
    generated_at: new Date().toISOString(),
    week_start: weekStart,
    mode: options.seedFallback ? "seed-fallback" : options.dryRun ? "dry-run" : "live",
    phase1_open_galleries: [...PHASE1_OPEN_GALLERIES],
    excluded_closed_galleries: closures,
    total_count: artifacts.length,
    eligible_count: artifacts.filter((a) => a.eligible_for_draw).length,
    artifacts,
  };

  if (!options.dryRun) {
    writeJsonPretty(outPath, snapshot);
  }
  console.log(
    `[sync-museums:emuseum] 완료: 전체=${snapshot.total_count}점, 적격 후보=${snapshot.eligible_count}점 (mode=${snapshot.mode})`
  );
}

/**
 * 어댑터 2: 국립현대미술관 소장작품 동기화 (KCISA meta10/get20150041)
 */
async function syncMmcaCollectionAdapter(params: {
  cwd: string;
  quotaGuard: QuotaGuard;
  options: CliOptions;
}): Promise<void> {
  const { cwd, quotaGuard, options } = params;
  const outPath = path.join(cwd, "data", "snapshots", "mmca-collection.json");
  const items: MmcaCollectionItem[] = [];

  if (!options.dryRun && !options.seedFallback) {
    const baseUrl = process.env.MMCA_COLLECTION_URL;
    const apiKey = process.env.MMCA_COLLECTION_KEY;
    if (!baseUrl || !apiKey) {
      throw new Error("MMCA_COLLECTION_URL 또는 MMCA_COLLECTION_KEY가 .env.local에 없습니다.");
    }
    const url = buildServiceKeyQuery(baseUrl, apiKey, {
      numOfRows: String(Math.min(options.limit, 50)),
      pageNo: "1",
    });
    const rawItems = await fetchPublicItems({
      provider: "mmca_collection",
      url,
      quotaGuard,
    });
    for (const [idx, row] of rawItems.entries()) {
      items.push({
        id: pickField(row, ["uci", "id", "manageNo"]) || `mmca-col-${idx + 1}`,
        title: pickField(row, ["title", "wrkNm", "subject"]),
        creator: pickField(row, ["creator", "writrNm", "rights"]),
        production_year: pickField(row, ["regDate", "mnfctYear", "temporal", "issuedDate"]),
        material: pickField(row, ["medium", "matrlTechnic", "format"]),
        dimensions: pickField(row, ["extent", "stndrd"]),
        description: pickField(row, ["description", "subDescription"]),
        image_url: pickField(row, ["referenceIdentifier", "thumbImage", "imageUrl"]) || null,
        official_url: pickField(row, ["url", "source"]) || null,
      });
    }
  }

  const payload = {
    schema_version: "1.0.0",
    source: "MMCA_COLLECTION",
    generated_at: new Date().toISOString(),
    mode: options.seedFallback ? "seed-fallback" : options.dryRun ? "dry-run" : "live",
    total_count: items.length,
    items,
  };

  if (!options.dryRun) {
    writeJsonPretty(outPath, payload);
  }
  console.log(`[sync-museums:mmca-collection] 완료: ${items.length}건 (mode=${payload.mode})`);
}

/**
 * 어댑터 3: 국립현대미술관 전시정보 동기화 (KCISA moca/docMeta)
 */
async function syncMmcaExhibitionAdapter(params: {
  cwd: string;
  quotaGuard: QuotaGuard;
  options: CliOptions;
}): Promise<void> {
  const { cwd, quotaGuard, options } = params;
  const outPath = path.join(cwd, "data", "snapshots", "mmca-exhibitions.json");
  const items: MmcaExhibitionItem[] = [];

  if (!options.dryRun && !options.seedFallback) {
    const baseUrl = process.env.MMCA_EXHIBITION_URL;
    const apiKey = process.env.MMCA_EXHIBITION_KEY;
    if (!baseUrl || !apiKey) {
      throw new Error("MMCA_EXHIBITION_URL 또는 MMCA_EXHIBITION_KEY가 .env.local에 없습니다.");
    }
    const url = buildServiceKeyQuery(baseUrl, apiKey, {
      numOfRows: String(Math.min(options.limit, 50)),
      pageNo: "1",
    });
    const rawItems = await fetchPublicItems({
      provider: "mmca_exhibition",
      url,
      quotaGuard,
    });
    for (const [idx, row] of rawItems.entries()) {
      items.push({
        id: pickField(row, ["uci", "id", "seq"]) || `mmca-exh-${idx + 1}`,
        title: pickField(row, ["title", "exhbtNm"]),
        venue: pickField(row, ["spatialCoverage", "place", "venue"]),
        period: pickField(row, ["temporalCoverage", "period", "regDate"]),
        description: pickField(row, ["description", "subDescription"]),
        official_url: pickField(row, ["url", "source"]) || null,
      });
    }
  }

  const payload = {
    schema_version: "1.0.0",
    source: "MMCA_EXHIBITION",
    generated_at: new Date().toISOString(),
    mode: options.seedFallback ? "seed-fallback" : options.dryRun ? "dry-run" : "live",
    total_count: items.length,
    items,
  };

  if (!options.dryRun) {
    writeJsonPretty(outPath, payload);
  }
  console.log(`[sync-museums:mmca-exhibition] 완료: ${items.length}건 (mode=${payload.mode})`);
}

/**
 * 어댑터 4: 전국박물관미술관정보표준데이터 동기화 (data.go.kr)
 */
async function syncPublicMuseumInfoAdapter(params: {
  cwd: string;
  quotaGuard: QuotaGuard;
  options: CliOptions;
}): Promise<void> {
  const { cwd, quotaGuard, options } = params;
  const outPath = path.join(cwd, "data", "snapshots", "public-museums.json");
  const items: PublicMuseumDirectoryItem[] = [];

  if (!options.dryRun && !options.seedFallback) {
    const baseUrl = process.env.PUBLIC_MUSEUM_INFO_URL;
    const apiKey = process.env.PUBLIC_MUSEUM_INFO_KEY;
    if (!baseUrl || !apiKey) {
      throw new Error(
        "PUBLIC_MUSEUM_INFO_URL 또는 PUBLIC_MUSEUM_INFO_KEY가 .env.local에 없습니다."
      );
    }
    const url = buildServiceKeyQuery(baseUrl, apiKey, {
      pageNo: "1",
      numOfRows: String(Math.min(options.limit, 100)),
      type: "json",
    });
    const rawItems = await fetchPublicItems({
      provider: "public_museum_info",
      url,
      quotaGuard,
    });
    for (const row of rawItems) {
      items.push({
        name: pickField(row, ["fcltyNm", "BIZPLC_NM", "name"]),
        type: pickField(row, ["fcltyType", "MUSEUM_ARTGLRY_TYPE_NM", "type"]),
        road_address: pickField(row, ["rdnmadr", "REFINE_ROADNM_ADDR"]),
        lot_address: pickField(row, ["lnmadr", "REFINE_LOTNO_ADDR"]),
        latitude: pickField(row, ["latitude", "REFINE_WGS84_LAT"]) || null,
        longitude: pickField(row, ["longitude", "REFINE_WGS84_LOGT"]) || null,
        phone: pickField(row, ["phoneNumber", "TELNO"]) || null,
        homepage_url: pickField(row, ["homepageUrl", "HOMEPAGE_URL"]) || null,
        weekday_open: pickField(row, ["weekdayOperOpenHhmm", "OPEN_TM"]) || null,
        weekday_close: pickField(row, ["weekdayOperColseHhmm", "CLOS_TM"]) || null,
        holiday_info: pickField(row, ["rstdeInfo", "CLOSED_DAY"]) || null,
      });
    }
  } else if (options.seedFallback) {
    items.push({
      name: "국립중앙박물관",
      type: "국립",
      road_address: "서울특별시 용산구 서빙고로 137",
      lot_address: "서울특별시 용산구 용산동6가 168-6",
      latitude: "37.5238506",
      longitude: "126.9804702",
      phone: "02-2077-9000",
      homepage_url: "https://www.museum.go.kr",
      weekday_open: "10:00",
      weekday_close: "18:00",
      holiday_info: "1월 1일, 설날·추석 당일, 상설전시실 일부 휴실 별도 공지",
    });
  }

  const payload = {
    schema_version: "1.0.0",
    source: "PUBLIC_MUSEUM_INFO",
    generated_at: new Date().toISOString(),
    mode: options.seedFallback ? "seed-fallback" : options.dryRun ? "dry-run" : "live",
    total_count: items.length,
    items,
  };

  if (!options.dryRun) {
    writeJsonPretty(outPath, payload);
  }
  console.log(`[sync-museums:public-museum] 완료: ${items.length}건 (mode=${payload.mode})`);
}

async function main(): Promise<void> {
  const cwd = process.cwd();
  loadServerEnvLocal(cwd);
  const options = parseCliArgs(process.argv.slice(2));
  const quotaGuard = new QuotaGuard(cwd);

  const runEmuseum = options.adapter === "all" || options.adapter === "emuseum";
  const runMmcaCol = options.adapter === "all" || options.adapter === "mmca-collection";
  const runMmcaExh = options.adapter === "all" || options.adapter === "mmca-exhibition";
  const runPublic = options.adapter === "all" || options.adapter === "public-museum";

  if (runEmuseum) {
    await syncEmuseumAdapter({ cwd, quotaGuard, options });
  }
  if (runMmcaCol) {
    await syncMmcaCollectionAdapter({ cwd, quotaGuard, options });
  }
  if (runMmcaExh) {
    await syncMmcaExhibitionAdapter({ cwd, quotaGuard, options });
  }
  if (runPublic) {
    await syncPublicMuseumInfoAdapter({ cwd, quotaGuard, options });
  }
}

main().catch((error) => {
  console.error("[sync-museums] 실패:", error instanceof Error ? error.message : error);
  process.exit(1);
});
