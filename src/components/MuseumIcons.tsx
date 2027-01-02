/**
 * 전시실 미니멀리즘 선형 SVG 아이콘 세트 (UI 이모지 전면 대체)
 * - 모든 아이콘은 20x20/18x18 기준 currentColor 단색 선형 스트로크(1.6px)로 통일한다.
 * - 장식 전용 아이콘이므로 aria-hidden="true"를 기본 적용한다.
 */

import type { SVGProps } from "react";

type IconProps = Omit<SVGProps<SVGSVGElement>, "children"> & {
  size?: number;
};

function baseProps(size: number, props: IconProps) {
  const { size: _size, ...rest } = props;
  return {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.65,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    ...rest,
  };
}

/** 열린 전시실 전체 (박물관 열주) */
export function IconMuseum(props: IconProps) {
  return (
    <svg {...baseProps(props.size ?? 16, props)}>
      <path d="M3 10h18" />
      <path d="M5 10v8" />
      <path d="M9.5 10v8" />
      <path d="M14.5 10v8" />
      <path d="M19 10v8" />
      <path d="M3 18h18" />
      <path d="M2 21h20" />
      <path d="M12 3 3 8h18L12 3Z" />
    </svg>
  );
}

/** 청자실 (매병 윤곽) */
export function IconCeladonVase(props: IconProps) {
  return (
    <svg {...baseProps(props.size ?? 16, props)}>
      <path d="M9.5 4h5" />
      <path d="M10.5 4v2c-3 .8-4.5 3-4.5 5.8 0 3.2 2 5.2 2.5 8.2h7c.5-3 2.5-5 2.5-8.2 0-2.8-1.5-5-4.5-5.8V4" />
      <path d="M8.5 20h7" />
    </svg>
  );
}

/** 분청사기·백자실 (병·항아리 윤곽) */
export function IconPorcelainJar(props: IconProps) {
  return (
    <svg {...baseProps(props.size ?? 16, props)}>
      <path d="M9 4h6" />
      <path d="M10 4v2.6c0 1.2-4 2.4-4 6.6 0 3.3 2 5.6 3.5 6.8h5c1.5-1.2 3.5-3.5 3.5-6.8 0-4.2-4-5.4-4-6.6V4" />
      <path d="M9.5 20h5" />
    </svg>
  );
}

/** 그림자 탐색 (돋보기) */
export function IconSearch(props: IconProps) {
  return (
    <svg {...baseProps(props.size ?? 16, props)}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.5 4.5" />
    </svg>
  );
}

/** 전시실 위치 핀 */
export function IconMapPin(props: IconProps) {
  return (
    <svg {...baseProps(props.size ?? 15, props)}>
      <path d="M12 21s6-5.2 6-10.5a6 6 0 1 0-12 0C6 15.8 12 21 12 21Z" />
      <circle cx="12" cy="10.5" r="2.2" />
    </svg>
  );
}

/** 찾았어요 / 완료 (깔끔한 선형 체크) */
export function IconCheck(props: IconProps) {
  return (
    <svg {...baseProps(props.size ?? 19, props)} strokeWidth={2}>
      <path d="m5 12.5 4.8 4.7L19 7.5" />
    </svg>
  );
}

/** 1분 체험 (시계) */
export function IconClock(props: IconProps) {
  return (
    <svg {...baseProps(props.size ?? 17, props)}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  );
}

/** 힌트 보기 (전구) */
export function IconLightbulb(props: IconProps) {
  return (
    <svg {...baseProps(props.size ?? 16, props)}>
      <path d="M9 18h6" />
      <path d="M10 21h4" />
      <path d="M12 3a6 6 0 0 0-3.8 10.6c.7.6 1.3 1.5 1.3 2.4h5c0-.9.6-1.8 1.3-2.4A6 6 0 0 0 12 3Z" />
    </svg>
  );
}

/** 전시실에 없어요 (물음표 원) */
export function IconHelpCircle(props: IconProps) {
  return (
    <svg {...baseProps(props.size ?? 16, props)}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.6 9.3a2.5 2.5 0 0 1 4.8.8c0 1.6-2.4 2.1-2.4 3.4" />
      <circle cx="12" cy="16.8" r="0.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** 공유하기 / 건네기 */
export function IconShare(props: IconProps) {
  return (
    <svg {...baseProps(props.size ?? 16, props)}>
      <path d="M12 3v11" />
      <path d="m8 7 4-4 4 4" />
      <path d="M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" />
    </svg>
  );
}

/** 내 기록 보기 */
export function IconNotebook(props: IconProps) {
  return (
    <svg {...baseProps(props.size ?? 16, props)}>
      <rect x="5" y="3.5" width="14" height="17" rx="2" />
      <path d="M9 8.5h6" />
      <path d="M9 12.5h6" />
      <path d="M9 16.5h4" />
    </svg>
  );
}

/** 주간 AI 빈틈 리포트 */
export function IconBarChart(props: IconProps) {
  return (
    <svg {...baseProps(props.size ?? 17, props)}>
      <path d="M4 19.5h16" />
      <path d="M7.5 16v-5" />
      <path d="M12 16V7" />
      <path d="M16.5 16v-8" />
    </svg>
  );
}

/** 링크 복사 */
export function IconCopy(props: IconProps) {
  return (
    <svg {...baseProps(props.size ?? 16, props)}>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

/** 다음 화살표 */
export function IconArrowRight(props: IconProps) {
  return (
    <svg {...baseProps(props.size ?? 17, props)}>
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </svg>
  );
}

/** 토글 화살표 (disclosure/accordion) */
export function IconChevronDown(props: IconProps) {
  return (
    <svg {...baseProps(props.size ?? 14, props)}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}
