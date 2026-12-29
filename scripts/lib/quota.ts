/**
 * 외부 API 무료 쿼터 보호 가드 (로컬 영속 원장 기반)
 *
 * 보호 대상 한도:
 * - GenRank API: 분당 10건 / 일일 100건 / 월간 1,000건 (일요일 한도 축소 -> 월요일 갱신 권장)
 * - e뮤지엄 API: 일일 1,000건
 * - MMCA / 전국박물관정보: 보수적 일일 상한 적용
 *
 * 원장 파일은 gitignored 경로(data/snapshots/.quota-ledger.local.json)에 저장된다.
 */

import path from "node:path";
import { readJsonIfExists, redactUrlForLogs, writeJsonPretty } from "./env-loader.ts";

export type QuotaProvider =
  | "genrank"
  | "emuseum"
  | "mmca_collection"
  | "mmca_exhibition"
  | "public_museum_info";

export interface ProviderQuotaRule {
  maxPerMinute: number;
  maxPerDay: number;
  maxPerMonth: number;
  minDelayMs: number;
}

export const PROVIDER_QUOTA_RULES: Record<QuotaProvider, ProviderQuotaRule> = {
  genrank: {
    maxPerMinute: 10,
    maxPerDay: 100,
    maxPerMonth: 1000,
    minDelayMs: 6200, // 안전 여유 포함 (10건/분 초과 방지)
  },
  emuseum: {
    maxPerMinute: 30,
    maxPerDay: 1000,
    maxPerMonth: 30000,
    minDelayMs: 250,
  },
  mmca_collection: {
    maxPerMinute: 20,
    maxPerDay: 500,
    maxPerMonth: 10000,
    minDelayMs: 300,
  },
  mmca_exhibition: {
    maxPerMinute: 20,
    maxPerDay: 500,
    maxPerMonth: 10000,
    minDelayMs: 300,
  },
  public_museum_info: {
    maxPerMinute: 20,
    maxPerDay: 500,
    maxPerMonth: 10000,
    minDelayMs: 300,
  },
};

interface QuotaCallEntry {
  timestamp: number;
  dayKey: string;
  monthKey: string;
  status: number;
  endpoint: string;
}

interface QuotaLedgerFile {
  updated_at: string;
  providers: Record<string, QuotaCallEntry[]>;
}

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

function getKstKeys(nowMs: number): { dayKey: string; monthKey: string; isSunday: boolean } {
  const kst = new Date(nowMs + KST_OFFSET_MS);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, "0");
  const d = String(kst.getUTCDate()).padStart(2, "0");
  return {
    dayKey: `${y}-${m}-${d}`,
    monthKey: `${y}-${m}`,
    isSunday: kst.getUTCDay() === 0,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class QuotaExceededError extends Error {
  public readonly provider: QuotaProvider;
  public readonly window: "minute" | "day" | "month";
  public readonly used: number;
  public readonly limit: number;

  constructor(
    provider: QuotaProvider,
    window: "minute" | "day" | "month",
    used: number,
    limit: number
  ) {
    super(
      `[QUOTA GUARD] ${provider} ${window} 한도 초과 (${used}/${limit}). 무료 쿼터 보호를 위해 호출을 중단합니다.`
    );
    this.name = "QuotaExceededError";
    this.provider = provider;
    this.window = window;
    this.used = used;
    this.limit = limit;
  }
}

export class QuotaGuard {
  private readonly ledgerPath: string;
  private ledger: QuotaLedgerFile;

  constructor(cwd: string = process.cwd()) {
    this.ledgerPath = path.join(cwd, "data", "snapshots", ".quota-ledger.local.json");
    this.ledger = readJsonIfExists<QuotaLedgerFile>(this.ledgerPath) ?? {
      updated_at: new Date().toISOString(),
      providers: {},
    };
  }

  private getEntries(provider: QuotaProvider): QuotaCallEntry[] {
    const now = Date.now();
    const { monthKey } = getKstKeys(now);
    const entries = (this.ledger.providers[provider] ?? []).filter(
      (item) => item.monthKey === monthKey
    );
    this.ledger.providers[provider] = entries;
    return entries;
  }

  public getUsage(provider: QuotaProvider): {
    minute: number;
    day: number;
    month: number;
    rules: ProviderQuotaRule;
  } {
    const now = Date.now();
    const { dayKey, monthKey } = getKstKeys(now);
    const entries = this.getEntries(provider);

    const minute = entries.filter((e) => now - e.timestamp < 60_000).length;
    const day = entries.filter((e) => e.dayKey === dayKey).length;
    const month = entries.filter((e) => e.monthKey === monthKey).length;
    return {
      minute,
      day,
      month,
      rules: PROVIDER_QUOTA_RULES[provider],
    };
  }

  /**
   * 요청 직전 쿼터 한도(월/일/분)를 검사하고, 분당 한도 보호를 위해 필요 시 대기한다.
   */
  public async assertAndPace(provider: QuotaProvider): Promise<void> {
    const rules = PROVIDER_QUOTA_RULES[provider];
    const now = Date.now();
    const { isSunday } = getKstKeys(now);

    if (provider === "genrank" && isSunday) {
      console.warn(
        "[QUOTA NOTICE] 일요일(KST)에는 GenRank 일일 한도가 100건으로 유지/축소됩니다. 주간 전체 수집은 월요일 갱신을 권장합니다."
      );
    }

    let usage = this.getUsage(provider);
    if (usage.month >= rules.maxPerMonth) {
      throw new QuotaExceededError(provider, "month", usage.month, rules.maxPerMonth);
    }
    if (usage.day >= rules.maxPerDay) {
      throw new QuotaExceededError(provider, "day", usage.day, rules.maxPerDay);
    }

    // 분당 한도에 도달하면 다음 슬롯까지 안전 대기
    if (usage.minute >= rules.maxPerMinute) {
      const entries = this.getEntries(provider);
      const recentMinute = entries
        .filter((e) => Date.now() - e.timestamp < 60_000)
        .sort((a, b) => a.timestamp - b.timestamp);
      const oldest = recentMinute[0];
      if (oldest) {
        const waitMs = Math.max(1000, 60_500 - (Date.now() - oldest.timestamp));
        await sleep(waitMs);
      }
      usage = this.getUsage(provider);
      if (usage.minute >= rules.maxPerMinute) {
        throw new QuotaExceededError(provider, "minute", usage.minute, rules.maxPerMinute);
      }
    }

    // 최소 호출 간격 보장
    const entries = this.getEntries(provider);
    const lastCall = entries[entries.length - 1];
    if (lastCall) {
      const elapsed = Date.now() - lastCall.timestamp;
      if (elapsed < rules.minDelayMs) {
        await sleep(rules.minDelayMs - elapsed);
      }
    }
  }

  public record(provider: QuotaProvider, status: number, rawUrl: string): void {
    const now = Date.now();
    const { dayKey, monthKey } = getKstKeys(now);
    const entries = this.getEntries(provider);
    entries.push({
      timestamp: now,
      dayKey,
      monthKey,
      status,
      endpoint: redactUrlForLogs(rawUrl),
    });
    this.ledger.providers[provider] = entries;
    this.ledger.updated_at = new Date(now).toISOString();
    writeJsonPretty(this.ledgerPath, this.ledger);
  }
}
