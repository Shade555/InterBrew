"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Award, Search, ShieldCheck } from "lucide-react";

export default function VerifyLookupPage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = code.trim().toUpperCase();
    if (!cleaned) {
      setError("Enter a certificate identifier to verify.");
      return;
    }
    setError(null);
    router.push(`/verify/${encodeURIComponent(cleaned)}`);
  };

  return (
    <div className="min-h-screen max-w-3xl mx-auto px-4 py-10 md:py-16">
      <header className="flex items-center justify-between gap-4 mb-12">
        <Link
          href="/"
          className="flex items-center gap-2 text-2xl font-semibold text-emerald-400 hover:text-emerald-300 transition-colors"
        >
          <Award className="w-6 h-6" />
          <span>InterBrew</span>
        </Link>
        <Link
          href="/dashboard"
          className="text-sm text-emerald-300 hover:text-emerald-200 px-3 py-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 transition-colors"
        >
          Go to Dashboard
        </Link>
      </header>

      <main className="rounded-3xl border border-white/10 bg-black/55 backdrop-blur-xl p-8 md:p-12 shadow-2xl text-center">
        <div className="w-16 h-16 mx-auto mb-5 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
          <ShieldCheck className="w-8 h-8 text-emerald-400" />
        </div>
        <h1 className="text-3xl md:text-4xl font-bold text-white mb-3">
          Verify an InterBrew Certificate
        </h1>
        <p className="text-sm md:text-base text-zinc-400 max-w-lg mx-auto mb-8">
          Enter the unique certificate ID printed on an InterBrew certificate to
          check its authenticity, validity status, and cryptographic signature.
        </p>

        <form
          onSubmit={handleSubmit}
          className="max-w-lg mx-auto flex flex-col sm:flex-row gap-3"
        >
          <input
            type="text"
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              if (error) setError(null);
            }}
            placeholder="IB-0123456789ABCDEF0123456789ABCDEF"
            aria-label="Certificate ID"
            className="flex-1 rounded-xl border border-white/15 bg-black/60 px-4 py-3 text-sm font-mono text-white placeholder:text-zinc-500 focus:border-emerald-500/60 focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium px-5 py-3 transition-colors shrink-0"
          >
            <Search className="w-4 h-4" />
            Verify
          </button>
        </form>

        {error && <p className="text-xs text-red-300 mt-3">{error}</p>}

        <p className="text-xs text-zinc-500 mt-8">
          Verification exposes only approved public certificate fields and never
          reveals private account information or email addresses.
        </p>
      </main>
    </div>
  );
}
