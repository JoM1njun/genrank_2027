import Link from "next/link";
import { AttributionFooter } from "@/components/AttributionFooter";
import { ThemeToggle } from "@/components/ThemeToggle";
import { listAvailableGapWeeks } from "@/lib/server/snapshot-store";

/**
 * 존재하지 않는 주간 리포트·소장품 경로에 대한 복구 안내 화면 (HTTP 404)
 */
export default function NotFound() {
  const availableWeeks = listAvailableGapWeeks();
  const latestWeek = availableWeeks[0];

  return (
    <main className="shell">
      <header className="floating-header">
        <Link href="/" className="subtle-link subtle-link-accent">
          하나만 보고 나오기
        </Link>
        <ThemeToggle />
      </header>

      <div className="shell-body">
        <section className="state-box" aria-labelledby="not-found-heading">
          <span className="status-pill status-pill-warn state-status-pill">
            <span className="status-dot status-dot-warn" aria-hidden="true" />
            요청한 항목을 찾을 수 없음
          </span>
          <h1 id="not-found-heading" className="state-title">
            요청하신 주간 리포트 또는 소장품이 없습니다
          </h1>
          <p className="state-desc">
            주소가 바뀌었거나 아직 수집되지 않은 측정 주입니다. 지금 열려 있는 전시실에서 오늘의
            한 점을 바로 뽑거나 최신 빈틈 리포트를 확인해 보세요.
          </p>

          <div className="action-stack">
            <Link href="/" className="btn-primary btn-link">
              오늘의 한 점 보러 가기
            </Link>
            <Link href="/?room=%EC%B2%AD%EC%9E%90%EC%8B%A4" className="btn-secondary btn-link">
              열린 청자실 바로 보기
            </Link>
            <Link
              href={latestWeek ? `/gap/nmk/${encodeURIComponent(latestWeek)}` : "/gap/nmk/latest"}
              className="text-btn text-btn-muted"
            >
              최신 이번 주 빈틈 리포트 보기
            </Link>
          </div>
        </section>
      </div>

      <AttributionFooter weekStart={latestWeek} />
    </main>
  );
}
