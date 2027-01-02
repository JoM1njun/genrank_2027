import { AttributionFooter } from "@/components/AttributionFooter";
import { DataStateNotice } from "@/components/DataStateNotice";

export default function ArtifactDetailLoading() {
  return (
    <main className="shell shell-wide">
      <header className="floating-header">
        <span className="step-label">소장품 상세</span>
      </header>
      <div className="shell-body">
        <div className="gap-page">
          <DataStateNotice
            state="loading"
            skeletonVariant="detail"
            title="소장품 공식 정보와 비교 근거를 불러오고 있습니다"
          />
        </div>
      </div>
      <AttributionFooter />
    </main>
  );
}
