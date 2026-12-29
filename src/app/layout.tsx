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

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://one-artifact.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "하나만 보고 나오기",
    template: "%s",
  },
  description: "AI가 말하지 않은 한 점만 보세요. 휴대폰은 엎어 두고.",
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
  themeColor: "#0E0F12",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" className={notoSansKr.variable}>
      <body>
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  );
}
