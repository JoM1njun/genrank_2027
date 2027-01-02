"use client";

import Link from "next/link";
import { AttributionFooter } from "@/components/AttributionFooter";
import { DataStateNotice } from "@/components/DataStateNotice";
import { ThemeToggle } from "@/components/ThemeToggle";

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

/**
 * 전역 라우트 오류 복구 화면
 * - API·스냅샷 일시 오류 시 재시도, 다른 전시실 보기, 최신 빈틈 리포트 폴백을 제공한다.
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
        <DataStateNotice
          state="error"
          title="화면을 불러오는 중 문제가 발생했습니다"
          message="잠시 후 다시 불러오거나, 지금 열려 있는 다른 전시실과 최신 주간 빈틈 리포트로 바로 이동할 수 있습니다."
          onRetry={() => reset()}
          retryLabel="다시 불러오기"
          switchRoomHref="/"
          switchRoomLabel="다른 전시실 보기"
          gapReportHref="/gap/nmk/latest"
          gapReportLabel="최신 이번 주 빈틈 리포트 보기"
        />
      </div>

      <AttributionFooter />
    </main>
  );
}
