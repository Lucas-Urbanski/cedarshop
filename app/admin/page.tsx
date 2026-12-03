"use client";

import { useMemo, useState } from "react";
import type { AdminLossReport, AdminProduct } from "@/utils/types/types";
import {
  doc,
  runTransaction,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";

import useFirestoreCollection from "@/hooks/useFirestoreCollection";
import AddInventoryDialog from "@/components/inventory/AddInventoryDialog";
import type {
  InventoryRecord,
  ProductCostRecord,
  ProductRecord,
  YardLossRecord,
} from "@/utils/types/types";
import { auth, db } from "@/utils/firebase";
import { cardClass, inputClass, primaryButton } from "@/styles/tailwind";

const money = (amount: number) =>
  amount.toLocaleString("en-CA", {
    style: "currency",
    currency: "CAD",
  });

export default function AdminDashboard() {
  const {
    items: productRecords,
    loading: productsLoading,
    error: productsError,
  } = useFirestoreCollection<ProductRecord>("products");
  const { items: costRecords, error: costsError } =
    useFirestoreCollection<ProductCostRecord>("productCosts");
  const {
    items: inventoryRecords,
    loading: inventoryLoading,
    error: inventoryError,
  } = useFirestoreCollection<InventoryRecord>("inventory");
  const { items: lossRecords, error: lossesError } =
    useFirestoreCollection<YardLossRecord>("yardLossReports");
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editQuantity, setEditQuantity] = useState("");
  const [moistureEditingId, setMoistureEditingId] = useState<string | null>(null);
  const [editMoisture, setEditMoisture] = useState("");
  const [savingMoisture, setSavingMoisture] = useState(false);
  const [moistureError, setMoistureError] = useState("");
  const [moistureMessage, setMoistureMessage] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [addingInventory, setAddingInventory] = useState(false);
  const costsBySku = useMemo(
    () => new Map(costRecords.map((record) => [record.id, record.cost])),
    [costRecords],
  );
  const inventoryBySku = useMemo(
    () => new Map(inventoryRecords.map((record) => [record.id, record])),
    [inventoryRecords],
  );
  const products: AdminProduct[] = useMemo(
    () =>
      productRecords.map((product) => ({
        id: product.id,
        sku: product.id,
        name: product.name,
        price: product.price,
        cost: costsBySku.get(product.id) ?? null,
        quantity: inventoryBySku.get(product.id)?.quantity ?? 0,
      })),
    [costsBySku, inventoryBySku, productRecords],
  );
  const reports: AdminLossReport[] = useMemo(
    () =>
      lossRecords.map((report) => ({
        id: report.id,
        sku: report.stockId,
        product:
          productRecords.find((product) => product.id === report.stockId)
            ?.name ?? report.stockId,
        quantity: report.quantity,
        reason: report.notes,
        status: report.status === "Pending review" ? "Pending" : report.status,
      })),
    [lossRecords, productRecords],
  );

  const { totalUnits, inventoryValue, lowStockCount, pendingReports } =
    useMemo(() => {
      let units = 0;
      let value = 0;
      let lowStock = 0;

      for (const product of products) {
        units += product.quantity;
        value += product.quantity * (product.cost ?? 0);

        const minimum =
          inventoryBySku.get(product.id)?.minimum ?? Number.POSITIVE_INFINITY;
        if (product.quantity < minimum) lowStock += 1;
      }

      return {
        totalUnits: units,
        inventoryValue: value,
        lowStockCount: lowStock,
        pendingReports: reports.filter((report) => report.status === "Pending")
          .length,
      };
    }, [products, inventoryBySku, reports]);

  const filteredProducts = useMemo(() => {
    const term = search.trim().toLowerCase();

    return products.filter(
      (product) =>
        product.name.toLowerCase().includes(term) ||
        product.sku.toLowerCase().includes(term),
    );
  }, [products, search]);

  async function saveQuantity(id: string) {
    const nextQuantity = Number(editQuantity);

    if (
      editQuantity.trim() === "" ||
      !Number.isSafeInteger(nextQuantity) ||
      nextQuantity < 0
    ) {
      setActionError("Enter a valid whole-number quantity.");
      return;
    }

    setSaving(true);
    setActionError("");
    try {
      await updateDoc(doc(db, "inventory", id), { quantity: nextQuantity });
      setEditingId(null);
      setEditQuantity("");
      setActionMessage(`Stock for ${id} was updated.`);
    } catch (error) {
      console.error("Could not update inventory.", error);
      setActionError(
        "Inventory could not be updated. Check your connection and try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function saveTargetMoisture(id: string) {
    const targetMoistureContent = Number(editMoisture);
    setMoistureError("");
    setMoistureMessage("");

    if (editMoisture.trim() === "" || !Number.isFinite(targetMoistureContent) || targetMoistureContent < 0) {
      setMoistureError("Enter a finite, nonnegative target moisture percentage.");
      return;
    }

    if (!navigator.onLine) {
      setMoistureError("Connect to the internet before saving target moisture.");
      return;
    }

    setSavingMoisture(true);
    try {
      await updateDoc(doc(db, "products", id), { targetMoistureContent });
      setMoistureEditingId(null);
      setEditMoisture("");
      setMoistureMessage(`Target moisture for ${id} was saved.`);
    } catch (error) {
      console.error("Could not update target moisture.", error);
      const code = typeof error === "object" && error !== null && "code" in error ? error.code : "";
      setMoistureError(
        code === "permission-denied"
          ? "Permission denied. Check your administrator role and the deployed Firestore rules."
          : code === "not-found"
            ? "This product no longer exists. Refresh the page and try again."
            : "Target moisture could not be saved. Check your connection and try again.",
      );
    } finally {
      setSavingMoisture(false);
    }
  }

  async function updateReport(
    id: string,
    status: "Approved" | "Rejected"
  ) {
    const report = reports.find((item) => item.id === id);
    const user = auth.currentUser;

    if (!report || report.status !== "Pending") return;
    if (!user) {
      setActionError("Sign in again before reviewing a loss report.");
      return;
    }

    setSaving(true);
    setActionError("");
    setActionMessage("");
    try {
      await runTransaction(db, async (transaction) => {
        const reportRef = doc(db, "yardLossReports", id);
        const reportSnapshot = await transaction.get(reportRef);
        if (!reportSnapshot.exists()) {
          throw new Error("This loss report no longer exists.");
        }

        const currentReport = reportSnapshot.data() as YardLossRecord;
        if (currentReport.status !== "Pending review") {
          throw new Error("This loss report has already been reviewed.");
        }

        if (status === "Approved") {
          const inventoryRef = doc(db, "inventory", currentReport.stockId);
          const inventorySnapshot = await transaction.get(inventoryRef);
          if (!inventorySnapshot.exists()) {
            throw new Error("The reported inventory item could not be found.");
          }

          const quantity = inventorySnapshot.data().quantity;
          if (
            typeof quantity !== "number" ||
            quantity < currentReport.quantity
          ) {
            throw new Error(
              "There is not enough inventory to approve this report.",
            );
          }
          transaction.update(inventoryRef, {
            quantity: quantity - currentReport.quantity,
          });
        }

        transaction.update(reportRef, {
          status,
          reviewedBy: user.uid,
          reviewedAt: serverTimestamp(),
        });
      });
      setActionMessage(`Loss report ${id} was ${status.toLowerCase()}.`);
    } catch (error) {
      console.error("Could not review loss report.", error);
      setActionError(
        error instanceof Error
          ? error.message
          : "The loss report could not be updated.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="workspace-page flex-1 space-y-7 text-[var(--text-primary)]">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Admin Dashboard</h1>
      </header>

      {actionError && (
        <p role="alert" className="text-sm text-[var(--danger)]">
          {actionError}
        </p>
      )}
      {actionMessage && (
        <p role="status" className="text-sm text-[var(--success)]">
          {actionMessage}
        </p>
      )}
      {(productsError || costsError || lossesError || inventoryError) && (
        <p role="alert" className="text-sm text-[var(--danger)]">
          {productsError || costsError || lossesError || inventoryError}
        </p>
      )}
      {!productsLoading &&
        !inventoryLoading &&
        productRecords.length === 0 &&
        inventoryRecords.length === 0 && (
          <section className={cardClass}>
            <h2 className="text-lg font-semibold">No inventory records</h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Add a product and its opening stock to start the inventory.
            </p>
          </section>
        )}

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className={cardClass}>
          <p className="text-sm text-[var(--text-muted)]">Lumber Products</p>
          <p className="mt-2 text-3xl font-bold">{products.length}</p>
        </div>

        <div className={cardClass}>
          <p className="text-sm text-[var(--text-muted)]">Available Units</p>
          <p className="mt-2 text-3xl font-bold">
            {totalUnits.toLocaleString()}
          </p>
        </div>

        <div className={cardClass}>
          <p className="text-sm text-[var(--text-muted)]">
            Inventory Cost Value
          </p>
          <p className="mt-2 text-3xl font-bold">{money(inventoryValue)}</p>
        </div>

        <div className={cardClass}>
          <p className="text-sm text-[var(--text-muted)]">
            Pending Loss Reports
          </p>
          <p className="mt-2 text-3xl font-bold">{pendingReports}</p>
        </div>
      </section>

      <section className={cardClass}>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">Inventory Management</h2>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-sm font-semibold text-[var(--warning)]">
              {lowStockCount} low-stock product(s)
            </span>
            <button
              type="button"
              onClick={() => setAddingInventory(true)}
              className={primaryButton}
            >
              Add inventory
            </button>
          </div>
        </div>

        <label
          htmlFor="admin-inventory-search"
          className="mb-2 block text-sm font-semibold"
        >
          Search Inventory
        </label>
        <input
          id="admin-inventory-search"
          type="search"
          placeholder="Search by product name or SKU..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className={inputClass}
        />

        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[800px] text-left text-sm">
            <thead className="bg-[var(--surface-muted)] text-[var(--text-secondary)]">
              <tr>
                <th className="p-3">SKU</th>
                <th className="p-3">Product</th>
                <th className="p-3">Sale Price</th>
                <th className="p-3">Unit Cost</th>
                <th className="p-3">Available</th>
                <th className="p-3">Action</th>
              </tr>
            </thead>

            <tbody>
              {filteredProducts.map((product) => (
                <tr
                  key={product.id}
                  className="border-t border-[var(--border)]"
                >
                  <td className="p-3 font-medium">{product.sku}</td>
                  <td className="p-3">{product.name}</td>
                  <td className="p-3">{money(product.price)}</td>
                  <td className="p-3">
                    {product.cost === null ? "—" : money(product.cost)}
                  </td>
                  <td className="p-3">
                    {editingId === product.id ? (
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={editQuantity}
                        onChange={(event) =>
                          setEditQuantity(event.target.value)
                        }
                        aria-label={`New stock quantity for ${product.name}`}
                        className="w-24 rounded-lg border border-[var(--border-hover)] bg-[var(--surface-muted)] px-2 py-2 text-[var(--text-primary)]"
                      />
                    ) : (
                      <span
                        className={
                          product.quantity <
                          (inventoryBySku.get(product.id)?.minimum ??
                            Number.POSITIVE_INFINITY)
                            ? "font-semibold text-[var(--warning)]"
                            : "font-semibold text-[var(--accent)]"
                        }
                      >
                        {product.quantity.toLocaleString()}
                      </span>
                    )}
                  </td>
                  <td className="p-3">
                    {editingId === product.id ? (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => saveQuantity(product.id)}
                          disabled={saving}
                          className={`${primaryButton} disabled:opacity-50`}
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(null);
                            setEditQuantity("");
                          }}
                          className="rounded-lg border border-[var(--border-hover)] px-3 py-2 text-sm hover:bg-[var(--surface-raised)]"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : inventoryBySku.has(product.id) ? (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(product.id);
                          setEditQuantity(product.quantity.toString());
                        }}
                        className={primaryButton}
                      >
                        Edit Stock
                      </button>
                    ) : (
                        <span className="text-[var(--text-muted)]">
                          No stock record
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {filteredProducts.length === 0 && (
              <p className="py-8 text-center text-sm text-[var(--text-muted)]">
                No matching products found.
              </p>
            )}
          </div>
        </section>

        <section className={cardClass}>
          <h2 className="text-xl font-bold">Product Target Moisture</h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Configure the target moisture percentage for each product on a dry-weight basis.
          </p>
          {moistureError && <p role="alert" className="mt-3 text-sm text-red-500">{moistureError}</p>}
          {moistureMessage && <p role="status" className="mt-3 text-sm text-green-600">{moistureMessage}</p>}
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead className="bg-[var(--surface-muted)] text-[var(--text-secondary)]">
                <tr><th className="p-3">SKU</th><th className="p-3">Product</th><th className="p-3">Target moisture</th><th className="p-3">Action</th></tr>
              </thead>
              <tbody>
                {productRecords.map((product) => (
                  <tr key={product.id} className="border-t border-[var(--border)]">
                    <td className="p-3 font-medium">{product.id}</td>
                    <td className="p-3">{product.name}</td>
                    <td className="p-3">
                      {moistureEditingId === product.id ? (
                        <input type="number" min="0" step="any" value={editMoisture}
                          onChange={(event) => setEditMoisture(event.target.value)}
                          aria-label={`Target moisture percentage for ${product.name}`}
                          className="w-28 rounded-lg border border-[var(--border-hover)] bg-[var(--surface-muted)] px-2 py-2 text-[var(--text-primary)]" />
                      ) : typeof product.targetMoistureContent === "number" && Number.isFinite(product.targetMoistureContent) && product.targetMoistureContent >= 0 ? (
                        `${product.targetMoistureContent}%`
                      ) : "Not configured"}
                    </td>
                    <td className="p-3">
                      {moistureEditingId === product.id ? (
                        <div className="flex gap-2">
                          <button type="button" disabled={savingMoisture} onClick={() => saveTargetMoisture(product.id)} className={`${primaryButton} disabled:opacity-50`}>{savingMoisture ? "Saving…" : "Save"}</button>
                          <button type="button" disabled={savingMoisture} onClick={() => { setMoistureEditingId(null); setEditMoisture(""); setMoistureError(""); }} className="rounded-lg border border-[var(--border-hover)] px-3 py-2 text-sm hover:bg-[var(--surface-raised)] disabled:opacity-50">Cancel</button>
                        </div>
                      ) : (
                        <button type="button" disabled={savingMoisture} onClick={() => { setMoistureEditingId(product.id); setEditMoisture(typeof product.targetMoistureContent === "number" && Number.isFinite(product.targetMoistureContent) && product.targetMoistureContent >= 0 ? String(product.targetMoistureContent) : ""); setMoistureError(""); setMoistureMessage(""); }} className={`${primaryButton} disabled:opacity-50`}>Edit target</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!productsLoading && productRecords.length === 0 && <p className="py-8 text-center text-sm text-[var(--text-muted)]">No products available.</p>}
          </div>
        </section>

        <section className={cardClass}>
          <h2 className="text-xl font-bold">
            Loss Report Approval Queue
          </h2>
          <p className="mb-5 mt-1 text-sm text-[var(--text-secondary)]">
            Review damaged or missing lumber. Approving a report deducts the
            reported quantity from inventory.
          </p>

          <div className="space-y-3">
            {productsLoading && (
              <p role="status" className="text-sm text-[var(--text-muted)]">
                Loading inventory…
              </p>
            )}
            {reports.map((report) => (
              <div
                key={report.id}
                className="flex flex-col gap-4 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] p-4 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="space-y-1">
                  <p className="font-semibold">
                    {report.product}
                  </p>
                  <p className="text-sm text-[var(--text-secondary)]">
                    {report.sku} · {report.quantity} unit(s)
                  </p>
                  <p className="text-sm text-[var(--text-secondary)]">
                    Reason: {report.reason}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <span
                    className={
                      report.status === "Approved"
                        ? "text-sm font-semibold text-[var(--accent)]"
                        : report.status === "Rejected"
                          ? "text-sm font-semibold text-red-500"
                          : "text-sm font-semibold text-amber-500"
                    }
                  >
                    {report.status}
                  </span>

                  {report.status === "Pending" && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          updateReport(report.id, "Approved");
                        }}
                        disabled={saving}
                        className={`${primaryButton} disabled:opacity-50`}
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => updateReport(report.id, "Rejected")}
                        disabled={saving}
                        className="rounded-lg bg-[var(--danger-strong)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--danger-strong)] disabled:opacity-50"
                      >
                        Reject
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      {addingInventory && (
        <AddInventoryDialog
          products={productRecords}
          inventory={inventoryRecords}
          onClose={() => setAddingInventory(false)}
          onSaved={(message) => {
            setAddingInventory(false);
            setActionError("");
            setActionMessage(message);
          }}
        />
      )}
    </main>
  );
}
