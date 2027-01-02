import Link from "next/link";
import { AttributionFooter } from "@/components/AttributionFooter";
import { DataStateNotice } from "@/components/DataStateNotice";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  listAvailableGapWeeks,
  loadMuseumArtifactsSnapshot,
} from "@/lib/server/snapshot-store";

/**
 * 존재하지 않는 주간 리포트·소장품 경로에 대한 복구 안내 화면 (HTTP 404)
 */
export default function NotFound() {
  const availableWeeks = listAvailableGapWeeks();
  const latestWeek = availableWeeks[0];
  const museumSnap = loadMuseumArtifactsSnapshot();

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
          state="empty"
          title="요청하신 주간 리포트 또는 소장품이 없습니다"
          message="주소가 바뀌었거나 아직 수집되지 않은 측정 주입니다. 지금 열려 있는 다른 전시실을 보거나 최신 빈틈 리포트로 이동해 보세요."
          lastSyncedAt={museumSnap?.generated_at ?? null}
          measuredWeek={latestWeek ?? null}
          switchRoomHref="/"
          switchRoomLabel="다른 전시실 보기"
          secondaryAction={{
            label: "열린 청자실 바로 보기",
            href: "/?room=%EC%B2%AD%EC%9E%90%EC%8B%A4",
          }}
          gapReportHref={
            latestWeek ? `/gap/nmk/${encodeURIComponent(latestWeek)}` : "/gap/nmk/latest"
          }
          gapReportLabel="최신 이번 주 빈틈 리포트 보기"
        />
      </div>

      <AttributionFooter weekStart={latestWeek} />
    </main>
  );
}
