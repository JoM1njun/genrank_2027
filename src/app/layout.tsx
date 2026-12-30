import type { Metadata, Viewport } from "next";
import { Noto_Sans_KR } from "next/font/google";
import { MotionProvider } from "@/components/MotionProvider";
import "./globals.css";

const notoSansKr = Noto_Sans_KR({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-noto-sans-kr",
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://genrank2027.vercel.app";

/**
 * 첫 페인트 전 동기 테마 초기화 스크립트 (FOUC 방지 + localStorage 우선, 시스템 prefers-color-scheme 폴백)
 */
const THEME_INIT_SCRIPT = `(function(){try{var k="one-artifact:theme:v1";var s=window.localStorage.getItem(k);var t=(s==="light"||s==="dark")?s:(window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");var r=document.documentElement;r.setAttribute("data-theme",t);r.style.colorScheme=t;}catch(e){var r=document.documentElement;r.setAttribute("data-theme","dark");r.style.colorScheme="dark";}})();`;

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "하나만 보고 나오기 — AI가 말하지 않은 한 점",
    template: "%s",
  },
  description:
    "설치·로그인 없이 박물관에서 바로 여는 모바일 웹앱. GenRank AI 답변에서 빠진 국립중앙박물관 열린 전시실 유물 한 점을 그림자로 찾아 휴대폰을 엎고 바라봅니다.",
  robots: {
    index: true,
    follow: true,
  },
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "하나만 보고 나오기",
    description: "AI가 말하지 않은 한 점만 보세요. 휴대폰은 엎어 두고.",
    type: "website",
    locale: "ko_KR",
    siteName: "하나만 보고 나오기",
  },
  twitter: {
    card: "summary_large_image",
    title: "하나만 보고 나오기",
    description: "AI가 말하지 않은 한 점만 보세요. 휴대폰은 엎어 두고.",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F5F4F0" },
    { media: "(prefers-color-scheme: dark)", color: "#0E0F12" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" className={notoSansKr.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  );
}
