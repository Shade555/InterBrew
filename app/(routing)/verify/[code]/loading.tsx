export default function VerifyCertificateLoading() {
  return (
    <div className="min-h-screen max-w-4xl mx-auto px-4 py-8 md:py-12">
      <div className="rounded-2xl border border-white/10 bg-black/50 backdrop-blur-xl p-8 md:p-10 shadow-2xl animate-pulse space-y-5">
        <div className="h-5 w-44 rounded bg-white/10" />
        <div className="h-10 w-3/4 rounded bg-white/10" />
        <div className="h-48 w-full rounded-xl bg-white/5 border border-white/10" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="h-12 rounded bg-white/10" />
          <div className="h-12 rounded bg-white/10" />
          <div className="h-12 rounded bg-white/10" />
        </div>
      </div>
    </div>
  );
}
