import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Shell } from "@/components/Shell";
import "../styles/tokens.css";
import "../styles/app.css";
import "../styles/gate.css";
import "../styles/panel.css";
import "../styles/work.css";
import "../styles/flow.css";
import "../styles/home.css";
import "../styles/full.css";

export const metadata: Metadata = { title: "We Can Bid: gỡ vướng để dự được thầu", description: "Gói thầu này mình dự được không, và cần đổi gì để dự được?", robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: "#0a1114" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="vi"><body><Shell>{children}</Shell></body></html>;
}
