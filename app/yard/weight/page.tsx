"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";

import { YardHeading } from "@/components/yard/YardUI";
import useFirestoreCollection from "@/hooks/useFirestoreCollection";
import type { ProductRecord } from "@/types/business";
import type { WeightCalculationResult, WeightUnit } from "@/types/weight";
import { calculateWeight } from "@/utils/weightCalculation";
import { saveWeightCalculation } from "@/utils/weightStorage";

export default function WeightPage() {
  const { items: products, loading, error: productsError } =
    useFirestoreCollection<ProductRecord>("products");
  const [productId, setProductId] = useState("");
  const [measuredWeight, setMeasuredWeight] = useState("");
  const [moistureContent, setMoistureContent] = useState("");
  const [unit, setUnit] = useState<WeightUnit>("kg");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState("");
  const [calculation, setCalculation] = useState<{ target: number; result: WeightCalculationResult } | null>(null);
  const setResult = (result: WeightCalculationResult | null) => {
    setSavedId("");
    setCalculation(result && typeof target === "number" ? { target, result } : null);
  };

  const product = products.find((item) => item.id === productId);
  const target = product?.targetMoistureContent;
  const hasTarget = typeof target === "number" && Number.isFinite(target) && target >= 0;
  const result = hasTarget && calculation?.target === target ? calculation.result : null;

  function calculate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setResult(null);
    if (!product || !hasTarget) {
      setError("Select a product with a configured target moisture percentage.");
      return;
    }
    if (!measuredWeight.trim() || !moistureContent.trim()) {
      setError("Enter both measured weight and current moisture content.");
      return;
    }
    try {
      setResult(calculateWeight({
        measuredWeight: Number(measuredWeight),
        moistureContent: Number(moistureContent),
        targetMoistureContent: target,
      }));
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Could not calculate weight.");
    }
  }

  const formatWeight = (weight: number) =>
    `${weight.toLocaleString("en-CA", { maximumFractionDigits: 2 })} ${unit}`;

  async function save() {
    if (!result || !product || !hasTarget || saving || savedId) return;
    setError("");
    if (!navigator.onLine) {
      setError("Connect to the internet before saving this calculation.");
      return;
    }
    setSaving(true);
    try {
      const id = await saveWeightCalculation({
        productId: product.id,
        measuredWeight: Number(measuredWeight),
        moistureContent: Number(moistureContent),
        targetMoistureContent: target,
        weightUnit: unit,
      });
      setSavedId(id);
    } catch (caughtError) {
      console.error("Could not save weight calculation.", caughtError);
      const code = typeof caughtError === "object" && caughtError !== null && "code" in caughtError ? caughtError.code : "";
      setError(code === "permission-denied"
        ? "Save was denied. Check your access, the published Firestore rules, and whether the product target changed."
        : "Could not save the calculation. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <YardHeading eyebrow="LUMBER MEASUREMENT" title="Weight calculator"
        description="Estimate lumber weight using dry-basis moisture measurements.">
        <Link href="/yard/weight/history" className="yard-button secondary">View history</Link>
      </YardHeading>
      <section className="yard-panel">
        <form className="yard-form" onSubmit={calculate}>
          <label>
            Product
            <select value={productId} onChange={(event) => { setProductId(event.target.value); setResult(null); setError(""); }} required disabled={saving || loading || !!productsError}>
              <option value="">{loading ? "Loading products…" : "Select a product"}</option>
              {products.map((item) => <option key={item.id} value={item.id}>{item.id} — {item.name}</option>)}
            </select>
          </label>
          {productsError && <p role="alert" className="yard-form-error">{productsError}</p>}
          {product && <p>Target moisture: {hasTarget ? `${target}%` : "Not configured. Ask an administrator to set it."}</p>}
          <div className="yard-form-grid">
            <label>
              Measured weight
              <input type="number" min="0" step="any" required disabled={saving} value={measuredWeight}
                onChange={(event) => { setMeasuredWeight(event.target.value); setResult(null); }} />
            </label>
            <label>
              Weight unit
              <select value={unit} disabled={saving} onChange={(event) => { setUnit(event.target.value as WeightUnit); setResult(null); }}>
                <option value="kg">kg</option><option value="lb">lb</option>
              </select>
            </label>
            <label>
              Current moisture (%)
              <input type="number" min="0" step="any" required disabled={saving} value={moistureContent}
                onChange={(event) => { setMoistureContent(event.target.value); setResult(null); }} />
            </label>
          </div>
          {error && <p role="alert" className="yard-form-error">{error}</p>}
          <div className="yard-form-actions"><button className="yard-button" type="submit" disabled={!hasTarget || saving}>Calculate</button></div>
          {result && <div role="status">
            <p>Estimated dry weight: <strong>{formatWeight(result.dryWeight)}</strong></p>
            <p>Estimated water weight: <strong>{formatWeight(result.waterWeight)}</strong></p>
            <p>Moisture-adjusted weight: <strong>{formatWeight(result.adjustedWeight)}</strong></p>
            <p>Use the actual measured weight for handling and transportation.</p>
            {savedId ? <p>Calculation saved.</p> : <p>Results are not saved yet.</p>}
            <button type="button" className="yard-button" onClick={save} disabled={saving || !!savedId}>
              {saving ? "Saving…" : savedId ? "Saved" : "Save calculation"}
            </button>
          </div>}
        </form>
      </section>
    </>
  );
}
