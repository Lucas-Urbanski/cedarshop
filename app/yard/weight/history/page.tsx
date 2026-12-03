"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { YardHeading } from "@/components/yard/YardUI";
import type { WeightCalculationRecord } from "@/types/weightRecord";
import { getRecentWeightCalculations } from "@/utils/weightStorage";

export default function WeightHistoryPage() {
  const [records, setRecords] = useState<WeightCalculationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setRecords(await getRecentWeightCalculations());
    } catch (caughtError) {
      console.error("Could not load weight history.", caughtError);
      setError("Could not load weight history. Check your connection and access, then try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    getRecentWeightCalculations()
      .then((recentRecords) => {
        if (active) setRecords(recentRecords);
      })
      .catch((caughtError: unknown) => {
        console.error("Could not load weight history.", caughtError);
        if (active) {
          setError("Could not load weight history. Check your connection and access, then try again.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const weight = (value: number, unit: string) =>
    `${value.toLocaleString("en-CA", { maximumFractionDigits: 2 })} ${unit}`;

  return (
    <>
      <YardHeading eyebrow="LUMBER MEASUREMENT" title="Weight history"
        description="Review the latest 50 saved measurements and estimates.">
        <Link href="/yard/weight" className="yard-button secondary">Back to calculator</Link>
      </YardHeading>
      <section className="yard-panel p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="yard-muted">Estimates are informational. Use measured weight for handling and transportation.</p>
          <button type="button" className="yard-button secondary" onClick={() => void load()} disabled={loading}>Refresh</button>
        </div>
        {loading && <p role="status">Loading weight history…</p>}
        {error && <p role="alert" className="yard-form-error">{error}</p>}
        {!loading && !error && records.length === 0 && <p>No saved calculations yet.</p>}
        {!loading && !error && records.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-left text-sm">
              <thead><tr>
                <th className="p-3">Date</th><th className="p-3">Product / bundle</th>
                <th className="p-3">Measured</th><th className="p-3">Current / target</th>
                <th className="p-3">Dry</th><th className="p-3">Water</th>
                <th className="p-3">Adjusted</th><th className="p-3">Staff ID</th>
              </tr></thead>
              <tbody>{records.map((record) => (
                <tr key={record.id} className="border-t border-[var(--border)]">
                  <td className="p-3">{record.createdAt?.toDate ? record.createdAt.toDate().toLocaleString() : "Pending"}</td>
                  <td className="p-3">{record.productId}{record.bundleId && <><br />Bundle: {record.bundleId}</>}</td>
                  <td className="p-3">{weight(record.measuredWeight, record.weightUnit)}</td>
                  <td className="p-3">{record.moistureContent}% / {record.targetMoistureContent}%</td>
                  <td className="p-3">{weight(record.dryWeight, record.weightUnit)}</td>
                  <td className="p-3">{weight(record.waterWeight, record.weightUnit)}</td>
                  <td className="p-3">{weight(record.adjustedWeight, record.weightUnit)}</td>
                  <td className="p-3 break-all">{record.createdBy}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
