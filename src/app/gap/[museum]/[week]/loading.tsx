import { AttributionFooter } from "@/components/AttributionFooter";
import { DataStateNotice } from "@/components/DataStateNotice";

export default function MuseumWeeklyGapLoading() {
  return (
    <main className="shell shell-wide">
      <header className="floating-header">
        <span className="step-label">이번 주 빈틈</span>
      </header>
      <div className="shell-body">
        <div className="gap-page">
          <DataStateNotice
            state="loading"
            skeletonVariant="report"
            title="주간 빈틈 리포트를 불러오고 있습니다"
          />
        </div>
      </div>
      <AttributionFooter />
    </main>
  );
}
