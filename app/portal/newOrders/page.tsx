"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { addDoc, collection } from "firebase/firestore";

import useFirestoreCollection from "@/hooks/useFirestoreCollection";
import type { ProductRecord } from "@/utils/types/types";
import { auth, db } from "@/utils/firebase";

export default function NewOrderPage() {
  const {
    items: products,
    loading: productsLoading,
    error: productsError,
  } = useFirestoreCollection<ProductRecord>("products");
  const [form, setForm] = useState({
    productType: "",
    dimensions: "",
    quantity: "1",
    unit: "pieces",
    deliveryDate: "",
    deliveryAddress: "",
    notes: "",
  });
  const [requestType, setRequestType] = useState<"Order" | "Quote">("Order");
  const [minimumDeliveryDate, setMinimumDeliveryDate] = useState("");

  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const searchParams = new URLSearchParams(window.location.search);
      setRequestType(searchParams.get("mode") === "quote" ? "Quote" : "Order");
      const product = searchParams.get("product");
      if (product) {
        setForm((current) => ({ ...current, productType: product }));
      }
      const now = new Date();
      setMinimumDeliveryDate(
        new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
          .toISOString()
          .slice(0, 10),
      );
    });

    return () => window.cancelAnimationFrame(frame);
  }, []);

  function handleChange(
    event: React.ChangeEvent<
      HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    >,
  ) {
    const { name, value } = event.target;

    setForm((current) => ({
      ...current,
      [name]: value,
    }));

    setMessage("");
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const user = auth.currentUser;
    const quantity = Number(form.quantity);
    const selectedProduct = products.find(
      (product) => product.id === form.productType,
    );
    if (
      !user ||
      !Number.isSafeInteger(quantity) ||
      quantity < 1 ||
      quantity > 1000000
    ) {
      setMessage("Sign in again and enter a valid whole-number quantity.");
      return;
    }
    if (!selectedProduct && form.productType !== "Other") {
      setMessage("Select a valid lumber type.");
      return;
    }

    setIsSubmitting(true);
    setMessage("");
    try {
      const today = new Date();
      const date = new Date(
        today.getTime() - today.getTimezoneOffset() * 60_000,
      )
        .toISOString()
        .slice(0, 10);
      await addDoc(collection(db, "orders"), {
        customerUid: user.uid,
        date,
        productType: selectedProduct?.name ?? form.productType,
        ...(selectedProduct ? { sku: selectedProduct.id } : {}),
        dimensions: form.dimensions.trim(),
        items: `${selectedProduct?.name ?? form.productType} - ${form.dimensions.trim()}`,
        quantity,
        unit: form.unit,
        deliveryDate: form.deliveryDate,
        deliveryAddress: form.deliveryAddress.trim(),
        notes: form.notes.trim(),
        requestType,
        total: 0,
        status: "Pending",
        createdAt: new Date().toISOString(),
      });

      setMessage(
        requestType === "Quote"
          ? "Your quote request has been submitted."
          : "Your order request has been submitted.",
      );

      setForm({
        productType: "",
        dimensions: "",
        quantity: "1",
        unit: "pieces",
        deliveryDate: "",
        deliveryAddress: "",
        notes: "",
      });
    } catch (error) {
      console.error("Could not submit order request.", error);
      setMessage(
        `We couldn't submit your ${requestType.toLowerCase()} request: ${
          error instanceof Error ? error.message : "Please try again."
        }`,
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  const inputClass =
    "mt-1 w-full rounded-lg border border-[var(--border-hover)] bg-[var(--surface)] px-3 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-green-700 focus:ring-2 focus:ring-green-100";

  return (
    <div className="min-h-screen bg-[var(--surface-muted)] px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-3xl">
        <div className="mb-6">
          <h1 className="mt-4 text-3xl font-bold text-[var(--text-primary)]">
            {requestType === "Quote" ? "Request a Quote" : "New Order Request"}
          </h1>
        </div>

        {message && (
          <div
            role={
              message.includes("could not") ||
              message.startsWith("Sign in") ||
              message.startsWith("We couldn't")
                ? "alert"
                : "status"
            }
            className={`mb-5 rounded-lg border px-4 py-3 text-sm ${
              message.includes("could not") ||
              message.startsWith("Sign in") ||
              message.startsWith("We couldn't")
                ? "border-[var(--danger)] bg-[var(--danger-surface)] text-[var(--danger)]"
                : "border-green-200 bg-[var(--success-surface)] text-[var(--success)]"
            }`}
          >
            {message}
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-sm"
        >
          <div className="border-b border-[var(--border)] px-6 py-5">
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">
              Lumber Requirements
            </h2>
          </div>

          <div className="space-y-5 p-6">
            <div>
              <label
                htmlFor="productType"
                className="text-sm font-medium text-[var(--text-secondary)]"
              >
                Lumber Type
              </label>
              <select
                id="productType"
                name="productType"
                value={form.productType}
                onChange={handleChange}
                required
                className={inputClass}
              >
                <option value="">Select lumber type</option>
                {products.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name}
                  </option>
                ))}
                <option value="Other">Other / Special Request</option>
              </select>
              {productsLoading && (
                <p role="status" className="mt-1 text-xs text-[var(--text-muted)]">
                  Loading products…
                </p>
              )}
              {productsError && (
                <p role="alert" className="mt-1 text-xs text-[var(--danger)]">
                  {productsError}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="dimensions"
                className="text-sm font-medium text-[var(--text-secondary)]"
              >
                Dimensions / Specifications
              </label>
              <input
                id="dimensions"
                name="dimensions"
                value={form.dimensions}
                onChange={handleChange}
                placeholder="e.g. 2x4, 8 feet long"
                required
                className={inputClass}
              />
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="quantity"
                  className="text-sm font-medium text-[var(--text-secondary)]"
                >
                  Quantity
                </label>
                <input
                  id="quantity"
                  name="quantity"
                  type="number"
                  min="1"
                  step="1"
                  value={form.quantity}
                  onChange={handleChange}
                  required={requestType === "Order"}
                  className={inputClass}
                />
              </div>

              <div>
                <label
                  htmlFor="unit"
                  className="text-sm font-medium text-[var(--text-secondary)]"
                >
                  Unit
                </label>
                <select
                  id="unit"
                  name="unit"
                  value={form.unit}
                  onChange={handleChange}
                  className={inputClass}
                >
                  <option value="pieces">Pieces</option>
                  <option value="bundles">Bundles</option>
                  <option value="sheets">Sheets</option>
                  <option value="board feet">Board feet</option>
                </select>
              </div>
            </div>

            <div className="border-t border-[var(--border)] pt-5">
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                Delivery Details
              </h2>
            </div>

            <div>
              <label
                htmlFor="deliveryDate"
                className="text-sm font-medium text-[var(--text-secondary)]"
              >
                Preferred Delivery Date
              </label>
              <input
                id="deliveryDate"
                name="deliveryDate"
                type="date"
                min={minimumDeliveryDate}
                value={form.deliveryDate}
                onChange={handleChange}
                required
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor="deliveryAddress"
                className="text-sm font-medium text-[var(--text-secondary)]"
              >
                Delivery Address
              </label>
              <input
                id="deliveryAddress"
                name="deliveryAddress"
                value={form.deliveryAddress}
                onChange={handleChange}
                placeholder="Enter the delivery address"
                required={requestType === "Order"}
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor="notes"
                className="text-sm font-medium text-[var(--text-secondary)]"
              >
                Additional Instructions
              </label>
              <textarea
                id="notes"
                name="notes"
                value={form.notes}
                onChange={handleChange}
                rows={4}
                placeholder="Special requirements or instructions..."
                className={inputClass}
              />
            </div>
          </div>

          <div className="flex flex-col-reverse gap-3 border-t border-[var(--border)] bg-[var(--surface-muted)] px-6 py-4 sm:flex-row sm:justify-end">
            <Link
              href="/portal/orders"
              className="rounded-lg border border-[var(--border-hover)] bg-[var(--surface)] px-5 py-2.5 text-center text-sm font-semibold hover:bg-[var(--surface-raised)]"
            >
              Cancel
            </Link>

            <button
              type="submit"
              disabled={isSubmitting || productsLoading}
              className="rounded-lg bg-green-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-green-800 disabled:opacity-50"
            >
              {isSubmitting
                ? "Submitting…"
                : requestType === "Quote"
                  ? "Submit Quote Request"
                  : "Submit Order Request"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}