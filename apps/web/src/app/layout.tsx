import type { Metadata } from "next";
import { Figtree, Fraunces } from "next/font/google";
import Link from "next/link";
import "./globals.css";
import { DISCLAIMER } from "@tencheck/shared";

const sans = Figtree({ subsets: ["latin"], variable: "--font-sans" });
const serif = Fraunces({ subsets: ["latin"], variable: "--font-serif" });

export const metadata: Metadata = {
  title: "TenCheck — pre-grade before you submit",
  description: "Photograph both sides of a Pokémon or sports card. Get a grade range, sample values, and a submit-or-don't verdict. Not a PSA grade.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${sans.className} ${serif.variable}`}>
        <div className="wrap">
          <header className="brand">
            <Link href="/" className="wordmark">TenCheck</Link>
            <nav className="nav">
              <Link href="/scan">Scan</Link>
              <Link href="/paywall">Paywall</Link>
              <Link href="/settings">Settings</Link>
              <Link href="/events">Events</Link>
            </nav>
          </header>
          {children}
          <footer className="disclaimer">{DISCLAIMER} Preview only. Nothing here is a live charge or live market data.</footer>
        </div>
      </body>
    </html>
  );
}
