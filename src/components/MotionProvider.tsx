"use client";

import type { ReactNode } from "react";
import { MotionConfig } from "motion/react";

/**
 * 전역 prefers-reduced-motion 준수 래퍼
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
