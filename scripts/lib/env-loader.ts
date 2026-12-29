/**
 * 배치 스크립트 전용 .env.local 로더 및 로그 마스킹 유틸리티
 *
 * 보안 원칙:
 * - 모든 API 키는 .env.local에서만 읽고 절대 콘솔/파일/스냅샷에 평문 출력하지 않는다.
 */

import fs from "node:fs";
import path from "node:path";

export function loadServerEnvLocal(cwd: string = process.cwd()): void {
  const envPath = path.join(cwd, ".env.local");
  if (!fs.existsSync(envPath)) {
    return;
  }

  const raw = fs.readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex <= 0) {
      continue;
    }
    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

/**
 * URL 쿼리스트링 내 민감 키 파라미터(serviceKey, apiKey, key 등)를 마스킹한다.
 */
export function redactUrlForLogs(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    for (const paramName of Array.from(parsed.searchParams.keys())) {
      if (/key|token|secret/i.test(paramName)) {
        parsed.searchParams.set(paramName, "***REDACTED***");
      }
    }
    return parsed.toString();
  } catch {
    return rawUrl.replace(/(serviceKey|apiKey|key|token)=[^&]+/gi, "$1=***REDACTED***");
  }
}

export function ensureDir(dirPath: string): void {
  fs.mkdirSync(dirPath, { recursive: true });
}

export function readJsonIfExists<T>(filePath: string): T | null {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  const content = fs.readFileSync(filePath, "utf8");
  return JSON.parse(content) as T;
}

export function writeJsonPretty(filePath: string, data: unknown): void {
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}
