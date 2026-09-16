import type { Metadata } from "next";
import { Bricolage_Grotesque, Figtree, Geist_Mono } from "next/font/google";
import "./globals.css";

// Display: the lettering on a collectible's box and the tags over each desk.
const display = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
  axes: ["opsz", "wdth"],
});

// Interface: friendly, even and quick to read in a busy room.
const sans = Figtree({
  variable: "--font-figtree",
  subsets: ["latin"],
});

// Receipts only: ids, tokens and timings behind "Details".
const mono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Agentory — your team and its AI agents, in one office",
  description:
    "A virtual office where your team and its AI agents work side by side. See what every agent is doing, walk up and talk to one, build your own and share it with the team.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${mono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
