import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import GlobalShell from "./components/navigation/GlobalShell";
import Head from "next/head";
import { TooltipProvider } from "@/components/ui/tooltip";
import { initializeServices } from "@/lib/init";

// Initialize background services (email reminders, etc.)
initializeServices();

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "InterBrew",
  description:
    "AI-powered, gamified interview preparation with learning modules, mock interviews, challenges and performance analytics.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <Head>
        <link
          href="https://fonts.googleapis.com/icon?family=Material+Icons"
          rel="stylesheet"
        />
      </Head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <TooltipProvider>
          <GlobalShell>{children}</GlobalShell>
        </TooltipProvider>
      </body>
    </html>
  );
}
