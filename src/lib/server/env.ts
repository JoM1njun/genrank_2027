/**
 * 서버 전용 환경 변수 접근 모듈
 *
 * 보안 원칙:
 * - 모든 API 키는 서버 전용 코드(Route Handlers, scripts/, src/lib/server/)에서만 읽는다.
 * - 클라이언트 컴포넌트나 NEXT_PUBLIC_* 변수로 절대 노출하지 않는다.
 */

import { GENRANK_API_BASE_URL } from "./genrank-client.ts";

function assertServerOnly(): void {
  if (typeof window !== "undefined") {
    throw new Error("Server-only environment config cannot be accessed in the browser.");
  }
}

function readRequiredEnv(name: string): string {
  assertServerOnly();
  const value = process.env[name];
  if (!value || value.trim().length === 0) {
    throw new Error(`Missing required server environment variable: ${name}`);
  }
  return value.trim();
}

function readOptionalEnv(name: string, fallback: string): string {
  assertServerOnly();
  const value = process.env[name];
  return value && value.trim().length > 0 ? value.trim() : fallback;
}

export interface ServerApiConfig {
  genrank: {
    baseUrl: string;
    apiKey: string;
  };
  emuseum: {
    baseUrl: string;
    apiKey: string;
  };
  mmcaCollection: {
    url: string;
    apiKey: string;
  };
  publicMuseumInfo: {
    url: string;
    apiKey: string;
  };
  mmcaExhibition: {
    url: string;
    apiKey: string;
  };
}

export function getServerApiConfig(): ServerApiConfig {
  assertServerOnly();
  return {
    genrank: {
      baseUrl: readOptionalEnv("GENRANK_BASE_URL", GENRANK_API_BASE_URL),
      apiKey: readRequiredEnv("GENRANK_API_KEY"),
    },
    emuseum: {
      baseUrl: readRequiredEnv("EMUSEUM_BASE_URL"),
      apiKey: readRequiredEnv("EMUSEUM_API_KEY"),
    },
    mmcaCollection: {
      url: readRequiredEnv("MMCA_COLLECTION_URL"),
      apiKey: readRequiredEnv("MMCA_COLLECTION_KEY"),
    },
    publicMuseumInfo: {
      url: readRequiredEnv("PUBLIC_MUSEUM_INFO_URL"),
      apiKey: readRequiredEnv("PUBLIC_MUSEUM_INFO_KEY"),
    },
    mmcaExhibition: {
      url: readRequiredEnv("MMCA_EXHIBITION_URL"),
      apiKey: readRequiredEnv("MMCA_EXHIBITION_KEY"),
    },
  };
}
