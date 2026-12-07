"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Unexpected application error.", error);
  }, [error]);

  return (
    <main className="grid min-h-screen place-items-center bg-[var(--page-bg)] px-6 py-16 text-[var(--text-primary)]">
      <div className="w-full max-w-md rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-sm">
        <h1 className="text-2xl font-bold tracking-tight">
          Something went wrong
        </h1>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">
          This page could not be loaded. Try again, and if it keeps happening
          reload the app.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={reset}
            className="rounded-lg bg-[var(--accent-strong)] px-4 py-2 text-sm font-semibold text-white transition hover:brightness-110"
          >
            Try again
          </button>
          <Link
            href="/"
            className="rounded-lg border border-[var(--border-hover)] px-4 py-2 text-sm font-semibold text-[var(--text-primary)]"
          >
            Go to the shop
          </Link>
        </div>
      </div>
    </main>
  );
}
