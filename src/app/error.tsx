"use client";

import Link from "next/link";
import { AttributionFooter } from "@/components/AttributionFooter";
import { ThemeToggle } from "@/components/ThemeToggle";

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

/**
 * 전역 라우트 오류 복구 화면
 * - API·스냅샷 일시 오류 시 재시도, 대체 전시실(열린 전시실 전체), 최신 빈틈 리포트 폴백을 제공한다.
 * - 내부 스택 트레이스나 환경변수·키 정보는 절대 노출하지 않는다.
 */
export default function GlobalError({ reset }: GlobalErrorProps) {
  return (
    <main className="shell">
      <header className="floating-header">
        <Link href="/" className="subtle-link subtle-link-accent">
          하나만 보고 나오기
        </Link>
        <ThemeToggle />
      </header>

      <div className="shell-body">
        <section className="state-box" role="alert" aria-labelledby="error-page-heading">
          <span className="status-pill status-pill-warn state-status-pill">
            <span className="status-dot status-dot-warn" aria-hidden="true" />
            일시적 불러오기 오류
          </span>
          <h1 id="error-page-heading" className="state-title">
            화면을 불러오는 중 문제가 발생했습니다
          </h1>
          <p className="state-desc">
            잠시 후 다시 시도하거나, 지금 열려 있는 전시실과 최신 주간 빈틈 리포트로 바로 이동할 수
            있습니다.
          </p>

          <div className="action-stack">
            <button type="button" className="btn-primary" onClick={() => reset()}>
              다시 시도하기
            </button>
            <Link href="/" className="btn-secondary btn-link">
              열린 전시실 전체에서 새로 뽑기
            </Link>
            <Link href="/gap/nmk/latest" className="text-btn text-btn-muted">
              최신 이번 주 빈틈 리포트 보기
            </Link>
          </div>
        </section>
      </div>

      <AttributionFooter />
    </main>
  );
}
