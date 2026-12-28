import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "aeograde — AI-search visibility grader", description: "Is your site readable and citable by ChatGPT, Perplexity and friends? One score, fix hints included." };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
