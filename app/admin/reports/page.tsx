"use client";

import { useState } from "react";
import { addDoc, collection, deleteDoc, doc } from "firebase/firestore";

import useFirestoreCollection from "@/hooks/useFirestoreCollection";
import { auth, db } from "@/utils/firebase";
import type {
  CsvValue,
  CustomerOrderRecord,
  DeliveryRecord,
  InventoryRecord,
  ProductCostRecord,
  ProductRecord,
  ReportCardActions,
  ReportCardProps,
  SavedReportSnapshot,
  SalesQuoteRecord,
  VendorRecord,
  YardLossRecord,
} from "@/utils/types/types";
import { estimateWoodWeightLbs } from "@/utils/woodWeight";

function csvCell(value: CsvValue) {
  let text =
    value === null || value === undefined
      ? ""
      : typeof value === "string"
        ? value
        : String(value);

  if (typeof value === "string" && /^[\t\r\n ]*[=+\-@]/.test(text)) {
    text = `'${text}`;
  }

  return `"${text.replace(/"/g, '""')}"`;
}

function downloadCsv(filename: string, headers: string[], rows: CsvValue[][]) {
  const contents = [headers, ...rows]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n");
  const blob = new Blob(["\uFEFF", contents], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ReportCard({
  category: _category,
  title,
  description,
  filename,
  headers,
  rows,
  loading,
  error,
  onSaveSnapshot,
  savingSnapshot,
}: ReportCardActions) {
  return (
    <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold">{title}</h2>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {description}
          </p>
          {error ? (
            <p role="alert" className="mt-3 text-sm text-[var(--danger)]">
              {error}
            </p>
          ) : (
            <p className="mt-3 text-sm text-[var(--text-secondary)]">
              {loading ? "Loading…" : `${rows.length.toLocaleString()} records`}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="rounded-lg border border-[var(--border-hover)] px-4 py-2 text-sm font-semibold transition hover:bg-[var(--surface-raised)] disabled:cursor-not-allowed disabled:opacity-50"
            disabled={loading || Boolean(error)}
            onClick={() => downloadCsv(filename, headers, rows)}
          >
            Download CSV
          </button>
          <button
            type="button"
            className="rounded-lg bg-[var(--accent-strong)] px-4 py-2 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            disabled={loading || Boolean(error) || savingSnapshot}
            onClick={() =>
              onSaveSnapshot({
                category: _category,
                title,
                description,
                filename,
                headers,
                rows,
                loading,
                error,
              })
            }
          >
            {savingSnapshot ? "Saving…" : "Save snapshot"}
          </button>
        </div>
      </div>
    </article>
  );
}

export default function ReportsPage() {
  const [snapshotSaving, setSnapshotSaving] = useState<string | null>(null);
  const [snapshotDeleting, setSnapshotDeleting] = useState<string | null>(null);
  const [snapshotError, setSnapshotError] = useState("");
  const [snapshotMessage, setSnapshotMessage] = useState("");
  const inventory = useFirestoreCollection<InventoryRecord>("inventory");
  const products = useFirestoreCollection<ProductRecord>("products");
  const costs = useFirestoreCollection<ProductCostRecord>("productCosts");
  const orders = useFirestoreCollection<CustomerOrderRecord>("orders");
  const deliveries = useFirestoreCollection<DeliveryRecord>("deliveries");
  const losses = useFirestoreCollection<YardLossRecord>("yardLossReports");
  const quotes = useFirestoreCollection<SalesQuoteRecord>("salesQuotes");
  const vendors = useFirestoreCollection<VendorRecord>("vendors");
  const snapshots = useFirestoreCollection<SavedReportSnapshot>("reports");

  const productsById = new Map(products.items.map((item) => [item.id, item]));
  const costsById = new Map(costs.items.map((item) => [item.id, item]));
  const reports: ReportCardProps[] = [
    {
      category: "inventory",
      title: "Inventory and valuation",
      description:
        "On-hand counts, storage details, sale prices, costs, and estimated weight where a profile is available.",
      filename: "cedarshop-inventory.csv",
      headers: [
        "SKU",
        "Product",
        "Dimensions",
        "Quantity",
        "Minimum",
        "Location",
        "Bay",
        "Sale price CAD",
        "Unit cost CAD",
        "Weight per piece",
        "Moisture percent",
        "Estimated total weight lb",
      ],
      rows: inventory.items.map((item) => [
        item.id,
        item.name,
        item.dimensions,
        item.quantity,
        item.minimum,
        item.location,
        item.bay,
        productsById.get(item.id)?.price,
        costsById.get(item.id)?.cost,
        item.dryWeightPerUnitLbs,
        item.moisturePercent,
        estimateWoodWeightLbs(
          item.quantity,
          item.dryWeightPerUnitLbs,
          item.moisturePercent,
        ) ?? "",
      ]),
      loading: inventory.loading || products.loading || costs.loading,
      error: inventory.error || products.error || costs.error,
    },
    {
      category: "orders",
      title: "Customer orders",
      description: "Order status, customer, requested delivery, and totals.",
      filename: "cedarshop-orders.csv",
      headers: [
        "Order ID",
        "Customer UID",
        "Date",
        "Delivery date",
        "Delivery address",
        "Product type",
        "Dimensions",
        "Items",
        "Quantity",
        "Unit",
        "Total CAD",
        "Status",
      ],
      rows: orders.items.map((order) => [
        order.id,
        order.customerUid,
        order.date,
        order.deliveryDate,
        order.deliveryAddress,
        order.productType,
        order.dimensions,
        order.items,
        order.quantity,
        order.unit,
        order.total,
        order.status,
      ]),
      loading: orders.loading,
      error: orders.error,
    },
    {
      category: "deliveries",
      title: "Deliveries",
      description: "Schedule, driver assignment, status, and delivery notes.",
      filename: "cedarshop-deliveries.csv",
      headers: [
        "Delivery ID",
        "Order ID",
        "Customer",
        "Customer UID",
        "Driver",
        "Driver UID",
        "Delivery date",
        "Scheduled time",
        "Address",
        "Items",
        "Status",
        "Tracking note",
      ],
      rows: deliveries.items.map((delivery) => [
        delivery.id,
        delivery.orderId,
        delivery.customer,
        delivery.customerUid,
        delivery.driverName,
        delivery.driverUid,
        delivery.deliveryDate,
        delivery.scheduledTime,
        delivery.address,
        delivery.itemsSummary,
        delivery.status,
        delivery.trackingNote,
      ]),
      loading: deliveries.loading,
      error: deliveries.error,
    },
    {
      category: "quotes",
      title: "Sales quotes",
      description: "Saved quote line items, discounts, GST, and totals.",
      filename: "cedarshop-sales-quotes.csv",
      headers: [
        "Quote ID",
        "Customer",
        "Customer email",
        "Created",
        "Items",
        "Subtotal CAD",
        "Discount percent",
        "GST CAD",
        "Total CAD",
      ],
      rows: quotes.items.map((quote) => [
        quote.id,
        quote.customerName,
        quote.customerEmail,
        quote.createdAt,
        quote.items
          .map(
            (item) =>
              `${item.sku} ${item.name} x${item.quantity} @ ${item.unitPrice}`,
          )
          .join("; "),
        quote.subtotal,
        quote.discountPercent,
        quote.tax,
        quote.total,
      ]),
      loading: quotes.loading,
      error: quotes.error,
    },
    {
      category: "losses",
      title: "Inventory loss reports",
      description: "Loss reasons and approval status for yard inventory.",
      filename: "cedarshop-loss-reports.csv",
      headers: [
        "Report ID",
        "Stock SKU",
        "Quantity",
        "Reason",
        "Notes",
        "Created",
        "Status",
        "Created by UID",
      ],
      rows: losses.items.map((loss) => [
        loss.id,
        loss.stockId,
        loss.quantity,
        loss.reason,
        loss.notes,
        loss.created,
        loss.status,
        loss.createdBy,
      ]),
      loading: losses.loading,
      error: losses.error,
    },
    {
      category: "vendors",
      title: "Vendors",
      description: "Supplier contact, location, terms, and lead-time details.",
      filename: "cedarshop-vendors.csv",
      headers: [
        "Vendor code",
        "Vendor name",
        "Contact",
        "Email",
        "Phone",
        "Address",
        "City",
        "Province",
        "Postal code",
        "Terms",
        "Lead time days",
      ],
      rows: vendors.items.map((vendor) => [
        vendor.code,
        vendor.name,
        vendor.contactName,
        vendor.email,
        vendor.phone,
        vendor.address,
        vendor.city,
        vendor.province,
        vendor.postalCode,
        vendor.terms,
        vendor.leadTimeDays,
      ]),
      loading: vendors.loading,
      error: vendors.error,
    },
  ];

  async function saveSnapshot(report: ReportCardProps) {
    const user = auth.currentUser;
    if (!user) {
      setSnapshotError("Sign in again before saving a report snapshot.");
      return;
    }

    const snapshotRows = report.rows.map((row) =>
      Object.fromEntries(
        report.headers.map((header, index) => [header, row[index] ?? null]),
      ),
    );
    const data = {
      category: report.category,
      title: report.title,
      filename: report.filename,
      headers: report.headers,
      rows: snapshotRows,
      recordCount: snapshotRows.length,
      createdAt: new Date().toISOString(),
      createdBy: user.uid,
    };
    if (new TextEncoder().encode(JSON.stringify(data)).length > 800_000) {
      setSnapshotError(
        "This report is too large to save as one snapshot. Download the CSV instead.",
      );
      return;
    }

    setSnapshotSaving(report.category);
    setSnapshotError("");
    setSnapshotMessage("");
    try {
      await addDoc(collection(db, "reports"), data);
      setSnapshotMessage(`${report.title} snapshot saved.`);
    } catch (caughtError: unknown) {
      console.error("Could not save report snapshot.", caughtError);
      setSnapshotError(
        caughtError instanceof Error
          ? caughtError.message
          : "The report snapshot could not be saved.",
      );
    } finally {
      setSnapshotSaving(null);
    }
  }

  async function removeSnapshot(snapshot: SavedReportSnapshot) {
    if (!window.confirm(`Remove the ${snapshot.title} snapshot?`)) return;

    setSnapshotError("");
    setSnapshotMessage("");
    setSnapshotDeleting(snapshot.id);
    try {
      await deleteDoc(doc(db, "reports", snapshot.id));
      setSnapshotMessage(`${snapshot.title} snapshot removed.`);
    } catch (caughtError: unknown) {
      console.error("Could not remove report snapshot.", caughtError);
      setSnapshotError(
        caughtError instanceof Error
          ? caughtError.message
          : "The report snapshot could not be removed.",
      );
    } finally {
      setSnapshotDeleting(null);
    }
  }

  const savedSnapshots = [...snapshots.items].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );

  return (
    <main className="workspace-page flex-1 space-y-7 text-[var(--text-primary)]">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Reports</h1>
      </header>
      {snapshotError && <p role="alert">{snapshotError}</p>}
      {snapshotMessage && <p role="status">{snapshotMessage}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        {reports.map((report) => (
          <ReportCard
            key={report.title}
            {...report}
            onSaveSnapshot={saveSnapshot}
            savingSnapshot={snapshotSaving === report.category}
          />
        ))}
      </div>
      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
        <h2 className="text-xl font-bold">Saved snapshots</h2>
        {snapshots.error && <p role="alert" className="mt-3">{snapshots.error}</p>}
        {snapshots.loading && (
          <p role="status" className="mt-3 text-sm text-[var(--text-muted)]">
            Loading saved snapshots…
          </p>
        )}
        {!snapshots.loading && savedSnapshots.length > 0 && (
          <ul className="mt-3 divide-y divide-[var(--border)]">
            {savedSnapshots.map((snapshot) => (
              <li
                key={snapshot.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div>
                  <p className="font-semibold">{snapshot.title}</p>
                  <p className="text-sm text-[var(--text-muted)]">
                    {snapshot.createdAt} · {snapshot.recordCount} records
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="rounded-lg border border-[var(--border-hover)] px-4 py-2 text-sm font-semibold hover:bg-[var(--surface-raised)]"
                    onClick={() =>
                      downloadCsv(
                        `${snapshot.category}-${snapshot.id}.csv`,
                        snapshot.headers,
                        snapshot.rows.map((row) =>
                          snapshot.headers.map((header) => row[header]),
                        ),
                      )
                    }
                  >
                    Download snapshot
                  </button>
                  <button
                    type="button"
                    className="rounded-lg border border-[var(--danger)] px-4 py-2 text-sm font-semibold text-[var(--danger)] hover:bg-[var(--danger-surface)] disabled:cursor-not-allowed disabled:opacity-50"
                    onClick={() => void removeSnapshot(snapshot)}
                    disabled={snapshotDeleting !== null}
                    aria-label={`Remove ${snapshot.title} snapshot`}
                  >
                    {snapshotDeleting === snapshot.id
                      ? "Removing…"
                      : "Remove"}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {!snapshots.loading && !snapshots.error && savedSnapshots.length === 0 && (
          <p className="mt-3 text-sm text-[var(--text-muted)]">
            No report snapshots have been saved.
          </p>
        )}
      </section>
    </main>
  );
}
