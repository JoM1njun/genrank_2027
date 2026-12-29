/**
 * GenRank 전용 조건부 요청(If-None-Match / ETag 304), X-GenRank-Stale 기록,
 * 301(redirected_to) / 410 / retired 방어 HTTP 클라이언트
 *
 * 캐시 파일은 gitignored 경로(data/snapshots/.http-cache.local.json)에 보관한다.
 */

import path from "node:path";
import { readJsonIfExists, redactUrlForLogs, writeJsonPretty } from "./env-loader.ts";
import { QuotaGuard } from "./quota.ts";

export interface HttpCacheRecord {
  etag?: string;
  last_fetched_at: string;
  body: unknown;
  stale_header?: string;
  redirected_to?: string;
  retired?: boolean;
  retired_reason?: string;
}

interface HttpCacheFile {
  updated_at: string;
  entries: Record<string, HttpCacheRecord>;
}

export interface GenRankFetchResult<T = unknown> {
  status: number;
  url: string;
  fromCache304: boolean;
  staleHeader: string | null;
  redirectedTo: string | null;
  retired: boolean;
  retiredReason: string | null;
  data: T | null;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function extractRedirectedTo(body: unknown, locationHeader: string | null): string | null {
  if (isObject(body)) {
    const candidate =
      body.redirected_to ??
      (isObject(body.data) ? body.data.redirected_to : undefined) ??
      (isObject(body.meta) ? body.meta.redirected_to : undefined);
    if (typeof candidate === "string" && candidate.trim().length > 0) {
      return candidate.trim();
    }
  }
  if (locationHeader && locationHeader.trim().length > 0) {
    return locationHeader.trim();
  }
  return null;
}

function detectRetiredPayload(body: unknown): { retired: boolean; reason: string | null } {
  if (!isObject(body)) {
    return { retired: false, reason: null };
  }
  if (body.retired === true || body.status === "retired" || body.state === "retired") {
    return {
      retired: true,
      reason: typeof body.message === "string" ? body.message : "payload_retired_flag",
    };
  }
  if (isObject(body.data) && (body.data.retired === true || body.data.status === "retired")) {
    return {
      retired: true,
      reason: "data_retired_flag",
    };
  }
  return { retired: false, reason: null };
}

export class GenRankHttpClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly quotaGuard: QuotaGuard;
  private readonly cachePath: string;
  private cache: HttpCacheFile;

  constructor(
    baseUrl: string,
    apiKey: string,
    quotaGuard: QuotaGuard,
    cwd: string = process.cwd()
  ) {
    this.baseUrl = baseUrl;
    this.apiKey = apiKey;
    this.quotaGuard = quotaGuard;
    this.cachePath = path.join(cwd, "data", "snapshots", ".http-cache.local.json");
    this.cache = readJsonIfExists<HttpCacheFile>(this.cachePath) ?? {
      updated_at: new Date().toISOString(),
      entries: {},
    };
  }

  private persistCache(): void {
    this.cache.updated_at = new Date().toISOString();
    writeJsonPretty(this.cachePath, this.cache);
  }

  private resolveUrl(pathOrUrl: string): string {
    if (/^https?:\/\//i.test(pathOrUrl)) {
      return pathOrUrl;
    }
    const cleanBase = this.baseUrl.replace(/\/+$/, "");
    const cleanPath = pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
    return `${cleanBase}${cleanPath}`;
  }

  /**
   * If-None-Match(ETag), 304, X-GenRank-Stale, 301(redirected_to), 410/retired를 방어하며 호출한다.
   */
  public async requestJson<T = unknown>(
    pathOrUrl: string,
    options?: {
      method?: "GET" | "POST";
      body?: unknown;
      cacheKey?: string;
      allowRedirectFollow?: boolean;
      redirectDepth?: number;
    }
  ): Promise<GenRankFetchResult<T>> {
    const method = options?.method ?? "GET";
    const resolvedUrl = this.resolveUrl(pathOrUrl);
    const cacheKey = options?.cacheKey ?? `${method}:${resolvedUrl}`;
    const redirectDepth = options?.redirectDepth ?? 0;

    const existing = this.cache.entries[cacheKey];

    // 이미 retired(410 등)로 판명된 리소스는 불필요한 쿼터 소모를 막기 위해 즉시 스킵
    if (existing?.retired) {
      return {
        status: 410,
        url: resolvedUrl,
        fromCache304: false,
        staleHeader: null,
        redirectedTo: null,
        retired: true,
        retiredReason: existing.retired_reason ?? "cached_retired_resource",
        data: null,
      };
    }

    // 과거 301 redirected_to가 캐시되어 있으면 바로 신규 경로로 치환
    if (existing?.redirected_to && options?.allowRedirectFollow !== false && redirectDepth < 2) {
      return this.requestJson<T>(existing.redirected_to, {
        ...options,
        cacheKey: `${method}:${this.resolveUrl(existing.redirected_to)}`,
        redirectDepth: redirectDepth + 1,
      });
    }

    await this.quotaGuard.assertAndPace("genrank");

    const headers: Record<string, string> = {
      Accept: "application/json",
      Authorization: `Bearer ${this.apiKey}`,
      "X-API-Key": this.apiKey,
    };

    if (existing?.etag) {
      headers["If-None-Match"] = existing.etag;
    }

    let requestBody: string | undefined;
    if (method === "POST" && options?.body !== undefined) {
      headers["Content-Type"] = "application/json";
      requestBody = JSON.stringify(options.body);
    }

    const response = await fetch(resolvedUrl, {
      method,
      headers,
      body: requestBody,
      redirect: "manual",
    });

    this.quotaGuard.record("genrank", response.status, resolvedUrl);

    const staleHeader = response.headers.get("x-genrank-stale");
    const etagHeader = response.headers.get("etag");
    const locationHeader = response.headers.get("location");

    // 304 Not Modified: 기존 캐시 본문 재사용
    if (response.status === 304) {
      if (existing) {
        existing.last_fetched_at = new Date().toISOString();
        if (staleHeader) {
          existing.stale_header = staleHeader;
        }
        this.persistCache();
      }
      return {
        status: 304,
        url: resolvedUrl,
        fromCache304: true,
        staleHeader,
        redirectedTo: null,
        retired: false,
        retiredReason: null,
        data: (existing?.body as T | undefined) ?? null,
      };
    }

    const rawText = await response.text();
    let parsedBody: unknown = null;
    if (rawText.trim().length > 0) {
      try {
        parsedBody = JSON.parse(rawText);
      } catch {
        parsedBody = { raw: rawText };
      }
    }

    // 301 / 308 Permanent Redirect (Location 또는 JSON redirected_to)
    if (response.status === 301 || response.status === 308) {
      const redirectedTo = extractRedirectedTo(parsedBody, locationHeader);
      if (redirectedTo) {
        this.cache.entries[cacheKey] = {
          last_fetched_at: new Date().toISOString(),
          body: null,
          redirected_to: redirectedTo,
          stale_header: staleHeader ?? undefined,
        };
        this.persistCache();

        if (options?.allowRedirectFollow !== false && redirectDepth < 2) {
          const followed = await this.requestJson<T>(redirectedTo, {
            ...options,
            cacheKey: `${method}:${this.resolveUrl(redirectedTo)}`,
            redirectDepth: redirectDepth + 1,
          });
          return {
            ...followed,
            redirectedTo,
          };
        }
      }
      return {
        status: response.status,
        url: resolvedUrl,
        fromCache304: false,
        staleHeader,
        redirectedTo,
        retired: false,
        retiredReason: null,
        data: null,
      };
    }

    // 410 Gone 방어
    if (response.status === 410) {
      this.cache.entries[cacheKey] = {
        last_fetched_at: new Date().toISOString(),
        body: null,
        retired: true,
        retired_reason: "http_410_gone",
      };
      this.persistCache();
      return {
        status: 410,
        url: resolvedUrl,
        fromCache304: false,
        staleHeader,
        redirectedTo: null,
        retired: true,
        retiredReason: "http_410_gone",
        data: null,
      };
    }

    // 2xx 응답이어도 본문 내 redirected_to 또는 retired 필드 방어
    const bodyRedirect = extractRedirectedTo(parsedBody, null);
    const retiredCheck = detectRetiredPayload(parsedBody);

    if (retiredCheck.retired) {
      this.cache.entries[cacheKey] = {
        last_fetched_at: new Date().toISOString(),
        body: parsedBody,
        retired: true,
        retired_reason: retiredCheck.reason ?? "retired",
      };
      this.persistCache();
      return {
        status: response.status,
        url: resolvedUrl,
        fromCache304: false,
        staleHeader,
        redirectedTo: bodyRedirect,
        retired: true,
        retiredReason: retiredCheck.reason,
        data: parsedBody as T,
      };
    }

    if (!response.ok) {
      throw new Error(
        `GenRank HTTP ${response.status} (${redactUrlForLogs(resolvedUrl)}): ${rawText.slice(0, 240)}`
      );
    }

    this.cache.entries[cacheKey] = {
      etag: etagHeader ?? existing?.etag,
      last_fetched_at: new Date().toISOString(),
      body: parsedBody,
      stale_header: staleHeader ?? undefined,
      redirected_to: bodyRedirect ?? undefined,
    };
    this.persistCache();

    return {
      status: response.status,
      url: resolvedUrl,
      fromCache304: false,
      staleHeader,
      redirectedTo: bodyRedirect,
      retired: false,
      retiredReason: null,
      data: parsedBody as T,
    };
  }
}
