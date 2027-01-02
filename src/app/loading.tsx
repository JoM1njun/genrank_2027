import { AttributionFooter } from "@/components/AttributionFooter";
import { DataStateNotice } from "@/components/DataStateNotice";

export default function HomeLoading() {
  return (
    <main className="shell">
      <header className="floating-header">
        <span className="step-label">오늘의 한 점</span>
      </header>
      <div className="shell-body">
        <DataStateNotice
          state="loading"
          skeletonVariant="discover"
          title="오늘의 한 점을 고르고 있습니다"
        />
      </div>
      <AttributionFooter showCategoryLink />
    </main>
  );
}
