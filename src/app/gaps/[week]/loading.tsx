import { AttributionFooter } from "@/components/AttributionFooter";
import { DataStateNotice } from "@/components/DataStateNotice";

export default function WeeklyGapsLoading() {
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
            title="전체 박물관 주간 빈틈을 불러오고 있습니다"
          />
        </div>
      </div>
      <AttributionFooter />
    </main>
  );
}
