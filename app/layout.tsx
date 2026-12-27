import type { Metadata, Viewport } from "next";
import { LangAgent, TitleAgent } from "@/components/LangAgent";
import { Nav } from "@/components/Nav";
import { Offline } from "@/components/Offline";
import { SyncNotices } from "@/components/PhoneStatus";
import { MAIN_ID, SkipLink } from "@/components/SkipLink";
import { UnitsProvider } from "@/components/Units";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

export const metadata: Metadata = {
  // No title here: TitleAgent names each page in the app's language.
  description: "Your AI dive companion: data-driven debriefs of your dives and your progress over time.",
  icons: { icon: "/icon-small.svg", apple: "/icon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#0e7490",
  width: "device-width",
  initialScale: 1,
  // The tab bar on a phone keeps clear of the home indicator (env(safe-area-inset-bottom)).
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The script below may set data-theme on it before React starts.
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <SkipLink />
        <LangAgent />
        <TitleAgent />
        <UnitsProvider>
          <div className="app">
            <Nav />
            <main className="page" id={MAIN_ID} tabIndex={-1}>
              <Offline />
              <SyncNotices />
              {children}
            </main>
          </div>
        </UnitsProvider>
      </body>
    </html>
  );
}
