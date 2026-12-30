import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // 개발 모드 좌하단 Next.js 인디케이터 배지가 모바일 하단 출처 바(.footer-attribution)와 겹치지 않도록 비활성화
  devIndicators: false,
  // Vercel Serverless Function(NFT) 번들에 로컬 스냅샷·시드 JSON이 누락되지 않도록 명시 포함
  outputFileTracingIncludes: {
    "/*": ["./data/snapshots/*.json", "./data/seed/*.json"],
  },
};

export default nextConfig;
