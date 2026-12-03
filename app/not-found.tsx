import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center bg-[var(--page-bg)] px-6 py-16 text-[var(--text-primary)]">
      <div className="w-full max-w-md rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-sm">
        <p className="text-sm font-semibold text-[var(--text-muted)]">404</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">
          This page does not exist
        </h1>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">
          The address may have changed, or you may not have access to it.
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex rounded-lg bg-[var(--accent-strong)] px-4 py-2 text-sm font-semibold text-white transition hover:brightness-110"
        >
          Go to the shop
        </Link>
      </div>
    </main>
  );
}
