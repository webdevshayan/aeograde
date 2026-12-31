import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "aeograde — AEO + SEO site checker",
  description:
    "Enterprise-grade AEO + SEO report for any URL: bounded same-host crawl, structured-data audit, AI-crawler access, performance heuristics and prioritized fixes. Nothing is stored.",
};

const themeInit = `(function(){try{var t=null;try{t=localStorage.getItem("aeo-theme")}catch(e){}
if(t!=="light"&&t!=="dark"){t=window.matchMedia&&window.matchMedia("(prefers-color-scheme: light)").matches?"light":"dark"}
document.documentElement.setAttribute("data-theme",t)}catch(e){document.documentElement.setAttribute("data-theme","dark")}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
        {children}
      </body>
    </html>
  );
}
