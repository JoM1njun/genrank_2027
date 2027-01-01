"use client";

import Link from "next/link";
import { useState } from "react";
import type { FeaturedAnalysisSample } from "@/lib/server/snapshot-store";

interface AnalysisSamplePreviewProps {
  sample: FeaturedAnalysisSample | null;
  weekStart: string;
}

/**
 * 심사위원·방문자를 위한 '분석 완료 예시 1건' 프리뷰 토글
 * - 실제 GenRank 제외 목록 + 휴실 전시실 필터 + 14일 현장 확인표를 교차 통과한
 *   실제 소장품 1건과 4단계 선정 사유를 즉시 펼쳐 확인할 수 있다.
 */
export function AnalysisSamplePreview({
  sample,
  weekStart,
}: AnalysisSamplePreviewProps) {
  const [expanded, setExpanded] = useState(false);

  if (!sample) {
    return null;
  }

  return (
    <section
      id="analysis-sample"
      className="sample-preview-box"
      aria-labelledby="sample-preview-heading"
    >
      <div className="sample-preview-header">
        <div className="sample-preview-copy">
          <h2 id="sample-preview-heading" className="gap-section-title">
            실제 교차 선정 예시 (1건)
          </h2>
          <p className="gap-item-note num-tabular">
            측정 주 {weekStart} 4중 필터를 통과한 실제 유물 1건의 선정 근거
          </p>
        </div>
        <button
          type="button"
          className="btn-inline sample-toggle-btn"
          aria-expanded={expanded}
          aria-controls="sample-preview-panel"
          onClick={() => setExpanded((prev) => !prev)}
        >
          {expanded ? "접기" : "예시 보기"}
        </button>
      </div>

      {expanded ? (
        <div id="sample-preview-panel" className="sample-preview-panel">
          <div className="reveal-header-row">
            <div className="reveal-thumb-frame">
              <img
                src={sample.silhouette_url}
                alt={`${sample.title} 실루엣`}
                width={68}
                height={68}
                className="reveal-thumb reveal-thumb-silhouette"
              />
            </div>
            <div className="reveal-meta">
              <h3 className="artifact-title">{sample.title}</h3>
              <p className="artifact-submeta">
                {[sample.era, sample.dimensions, sample.material]
                  .filter((v) => v && v.trim().length > 0 && v !== "공식 API 동기화 대기")
                  .join(" · ")}
              </p>
              <p className="artifact-room num-tabular">
                {sample.room_label} · 현장 확인 {sample.verified_at}
              </p>
            </div>
          </div>

          <ol className="sample-reason-list">
            {sample.selection_reasons.map((item) => (
              <li key={item.step} className="sample-reason-item">
                <div className="gap-list-row">
                  <span className="gap-item-name">{item.step}</span>
                  <span className="status-pill status-pill-open">
                    <span className="status-dot status-dot-open" aria-hidden="true" />
                    {item.status}
                  </span>
                </div>
                <p className="gap-item-note">{item.detail}</p>
              </li>
            ))}
          </ol>

          <div className="reveal-links-row">
            <Link
              href={`/?invite=${encodeURIComponent(sample.artifact_id)}`}
              className="official-link"
            >
              이 그림자로 엎어 두기 시작
            </Link>
            <Link
              href={`/artifact/${encodeURIComponent(sample.artifact_id)}`}
              className="official-link official-link-secondary"
            >
              유물 고유 상세 페이지 보기
            </Link>
            <a
              href={sample.official_page_url}
              target="_blank"
              rel="noopener noreferrer"
              className="official-link official-link-secondary"
            >
              박물관 공식 원문 보기
            </a>
          </div>
        </div>
      ) : null}
    </section>
  );
}
