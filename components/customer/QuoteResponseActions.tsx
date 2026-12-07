"use client";

import { useState } from "react";
import type { OrderStatus } from "@/utils/types/types";

type Props = {
  status: OrderStatus;
  saving: boolean;
  onAccept: () => void;
  onReject: (reason: string) => void;
  onSimulatePayment: () => void;
};

/** Customer controls for reviewing a quote and demonstrating payment. */
export default function QuoteResponseActions({
  status,
  saving,
  onAccept,
  onReject,
  onSimulatePayment,
}: Props) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");

  if (status === "Awaiting Demo Payment") {
    return (
      <section className="mt-5 space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
        <p>Demo payment: no money will be charged. Continuing releases this order for processing.</p>
        <button type="button" disabled={saving} onClick={onSimulatePayment} className="rounded-lg bg-green-700 px-4 py-2 font-medium text-white disabled:opacity-50">
          {saving ? "Processing…" : "Simulate payment (no charge)"}
        </button>
      </section>
    );
  }

  if (status !== "Awaiting Approval") return null;

  return (
    <section className="mt-5 space-y-3 rounded-lg border border-[var(--border)] p-4 text-sm">
      <p>Review the quoted total before accepting. Rejecting closes this request.</p>
      {rejecting ? (
        <form onSubmit={(event) => { event.preventDefault(); if (reason.trim()) onReject(reason.trim()); }} className="space-y-3">
          <label htmlFor="quote-rejection-reason" className="block font-medium">Reason for rejection</label>
          <textarea id="quote-rejection-reason" value={reason} onChange={(event) => setReason(event.target.value)} required maxLength={600} rows={3} className="w-full rounded-lg border border-[var(--border-hover)] bg-[var(--surface)] p-2" />
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={saving || !reason.trim()} className="rounded-lg bg-[var(--danger-strong)] px-4 py-2 font-medium text-white disabled:opacity-50">Reject and close request</button>
            <button type="button" disabled={saving} onClick={() => setRejecting(false)} className="rounded-lg border border-[var(--border-hover)] px-4 py-2">Back</button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={saving} onClick={onAccept} className="rounded-lg bg-green-700 px-4 py-2 font-medium text-white disabled:opacity-50">Accept quote</button>
          <button type="button" disabled={saving} onClick={() => setRejecting(true)} className="rounded-lg border border-[var(--danger)] px-4 py-2 font-medium text-[var(--danger)] disabled:opacity-50">Reject quote</button>
        </div>
      )}
    </section>
  );
}
