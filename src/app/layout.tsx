import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cubiczan VelocityGate — Ultra-Fast Governed AP & Supply-Chain Triage",
  description:
    "Sub-second corporate finance & supply-chain invoice exception triage powered by Fireworks Ultra-Fast open-weight models and deterministic policy guardrails.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#070b14] text-slate-100 antialiased selection:bg-emerald-500/30 selection:text-emerald-200">
        {children}
      </body>
    </html>
  );
}
