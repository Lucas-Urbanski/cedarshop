"use client";

import { useState, type FormEvent } from "react";
import {
  deleteDoc,
  doc,
  runTransaction,
} from "firebase/firestore";

import useFirestoreCollection from "@/hooks/useFirestoreCollection";
import type { VendorRecord } from "@/types/types";
import { db } from "@/utils/firebase";

const cardClass =
  "rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm";
const inputClass =
  "w-full rounded-lg border border-[var(--border-hover)] bg-[var(--surface-muted)] px-3 py-2.5 text-[var(--text-primary)] outline-none focus:border-[var(--accent)]";
const buttonClass =
  "rounded-lg bg-[var(--accent-strong)] px-4 py-2 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50";

function generateVendorCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(3));

  return `ven-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

const emptyVendor = {
  code: "",
  name: "",
  contactName: "",
  email: "",
  phone: "",
  address: "",
  city: "",
  province: "",
  postalCode: "",
  terms: "",
  leadTimeDays: "",
};

function optionalValues(values: FormData) {
  const text = (key: string) => String(values.get(key) ?? "").trim();
  const leadTimeText = text("leadTimeDays");
  const leadTimeDays = leadTimeText ? Number(leadTimeText) : undefined;

  if (
    leadTimeDays !== undefined &&
    (!Number.isSafeInteger(leadTimeDays) ||
      leadTimeDays < 0 ||
      leadTimeDays > 3650)
  ) {
    throw new Error("Lead time must be a whole number between 0 and 3,650 days.");
  }

  return {
    contactName: text("contactName"),
    email: text("email"),
    phone: text("phone"),
    address: text("address"),
    city: text("city"),
    province: text("province"),
    postalCode: text("postalCode"),
    terms: text("terms"),
    ...(leadTimeDays === undefined ? {} : { leadTimeDays }),
  };
}

function orderEmailHref(
  vendor: VendorRecord,
  description: string,
  quantity: number,
  unit: string,
  neededBy: string,
  notes: string,
) {
  const recipient = vendor.email?.trim();
  if (!recipient) return null;

  const subject = `Wood order request - Cedar Shop - ${vendor.code}`;
  const body = [
    `Hello ${vendor.contactName?.trim() || vendor.name},`,
    "",
    "Please provide availability and pricing for the following wood order:",
    `Item / specifications: ${description}`,
    `Quantity: ${quantity} ${unit}`,
    `Requested by: ${neededBy || "Please advise on the earliest availability"}`,
    ...(notes ? ["", `Additional details: ${notes}`] : []),
    "",
    "Please confirm pricing, lead time, and delivery options.",
    "",
    "Thank you,",
    "Cedar Shop",
  ].join("\n");

  return `mailto:${encodeURIComponent(recipient)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export default function VendorsPage() {
  const { items: vendors, loading, error: vendorsError } =
    useFirestoreCollection<VendorRecord>("vendors");
  const [formValues, setFormValues] = useState(() => ({ ...emptyVendor }));
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState("");
  const [notice, setNotice] = useState("");
  const [requestVendor, setRequestVendor] = useState<VendorRecord | null>(null);
  const [requestFailure, setRequestFailure] = useState("");
  const [emailHref, setEmailHref] = useState("");
  const [search, setSearch] = useState("");

  const filteredVendors = vendors.filter((vendor) =>
    `${vendor.code} ${vendor.name} ${vendor.contactName ?? ""}`
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );

  function resetForm() {
    setFormValues({ ...emptyVendor, code: generateVendorCode() });
    setEditingCode(null);
    setFailure("");
  }

  async function saveVendor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFailure("");
    setNotice("");
    setSaving(true);

    try {
      const values = new FormData(event.currentTarget);
      const code =
        String(values.get("code") ?? "").trim() || generateVendorCode();
      const name = String(values.get("name") ?? "").trim();
      const email = String(values.get("email") ?? "").trim();

      if (!/^[A-Za-z0-9][A-Za-z0-9_-]{2,39}$/.test(code)) {
        throw new Error("Use a vendor code with 3-40 letters, numbers, underscores or hyphens.");
      }
      if (!name || name.length > 200) {
        throw new Error("Enter a vendor name of 1-200 characters.");
      }
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new Error("Enter a valid vendor email address.");
      }
      if (editingCode && editingCode !== code) {
        throw new Error("Vendor codes cannot be changed after creation.");
      }

      const vendor = { code, name, ...optionalValues(values) };
      const vendorRef = doc(db, "vendors", code);

      await runTransaction(db, async (transaction) => {
        const existing = await transaction.get(vendorRef);
        if (editingCode && !existing.exists()) {
          throw new Error("This vendor no longer exists. Reload the page and try again.");
        }
        if (!editingCode && existing.exists()) {
          throw new Error("That vendor code is already in use.");
        }
        transaction.set(vendorRef, vendor);
      });

      resetForm();
      setNotice(editingCode ? "Vendor updated." : "Vendor added.");
    } catch (caughtError) {
      console.error("Could not save vendor.", caughtError);
      setFailure(
        caughtError instanceof Error
          ? caughtError.message
          : "Vendor could not be saved. Check your connection and try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  function editVendor(vendor: VendorRecord) {
    setEditingCode(vendor.code);
    setFormValues({
      code: vendor.code,
      name: vendor.name,
      contactName: vendor.contactName ?? "",
      email: vendor.email ?? "",
      phone: vendor.phone ?? "",
      address: vendor.address ?? "",
      city: vendor.city ?? "",
      province: vendor.province ?? "",
      postalCode: vendor.postalCode ?? "",
      terms: vendor.terms ?? "",
      leadTimeDays:
        vendor.leadTimeDays === undefined
          ? ""
          : String(vendor.leadTimeDays),
    });
    setFailure("");
    setNotice("");
  }

  async function removeVendor(vendor: VendorRecord) {
    if (!window.confirm(`Delete vendor ${vendor.name} (${vendor.code})?`)) {
      return;
    }

    setFailure("");
    setNotice("");
    try {
      await deleteDoc(doc(db, "vendors", vendor.id));
      setNotice("Vendor deleted.");
      if (editingCode === vendor.code) resetForm();
    } catch (caughtError) {
      console.error("Could not delete vendor.", caughtError);
      setFailure("Vendor could not be deleted. Check your access and connection.");
    }
  }

  function prepareOrderEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRequestFailure("");
    setEmailHref("");
    if (!requestVendor?.email) {
      setRequestFailure("Add an email address to this vendor before preparing an order.");
      return;
    }

    const values = new FormData(event.currentTarget);
    const description = String(values.get("description") ?? "").trim();
    const quantity = Number(values.get("quantity"));
    const unit = String(values.get("unit") ?? "").trim();
    const neededBy = String(values.get("neededBy") ?? "");
    const notes = String(values.get("notes") ?? "").trim();

    if (
      !description ||
      description.length > 240 ||
      !Number.isSafeInteger(quantity) ||
      quantity <= 0 ||
      quantity > 1_000_000 ||
      !unit ||
      unit.length > 40 ||
      notes.length > 1000
    ) {
      setRequestFailure("Enter an item description, a valid whole quantity, and a unit.");
      return;
    }

    const href = orderEmailHref(
      requestVendor,
      description,
      quantity,
      unit,
      neededBy,
      notes,
    );
    if (!href) {
      setRequestFailure("This vendor does not have an email address.");
      return;
    }
    setEmailHref(href);
  }

  return (
    <main className="workspace-page flex-1 space-y-7 text-[var(--text-primary)]">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Vendors</h1>
        </div>
      </header>

      {(vendorsError || failure) && (
        <p role="alert" className="text-sm text-red-500">
          {vendorsError || failure}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm text-green-600">
          {notice}
        </p>
      )}

      <section className={cardClass}>
        <h2 className="mb-4 text-xl font-bold">
          {editingCode ? `Edit vendor ${editingCode}` : "Add a vendor"}
        </h2>
        <form className="space-y-4" onSubmit={saveVendor}>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="space-y-1 text-sm font-medium">
              Vendor code
              <input
                className={inputClass}
                name="code"
                required
                minLength={3}
                maxLength={40}
                pattern="[A-Za-z0-9_-]{3,40}"
                value={formValues.code}
                disabled={Boolean(editingCode) || saving}
                onChange={(event) =>
                  setFormValues((current) => ({
                    ...current,
                    code: event.target.value,
                  }))
                }
              />
            </label>
            <label className="space-y-1 text-sm font-medium">
              Vendor name
              <input
                className={inputClass}
                name="name"
                required
                maxLength={200}
                value={formValues.name}
                disabled={saving}
                onChange={(event) =>
                  setFormValues((current) => ({
                    ...current,
                    name: event.target.value,
                    code: current.code || generateVendorCode(),
                  }))
                }
              />
            </label>
            <label className="space-y-1 text-sm font-medium">
              Contact name
              <input
                className={inputClass}
                name="contactName"
                maxLength={120}
                value={formValues.contactName}
                disabled={saving}
                onChange={(event) =>
                  setFormValues((current) => ({
                    ...current,
                    contactName: event.target.value,
                  }))
                }
              />
            </label>
            <label className="space-y-1 text-sm font-medium">
              Email
              <input
                className={inputClass}
                name="email"
                type="email"
                maxLength={200}
                value={formValues.email}
                disabled={saving}
                onChange={(event) =>
                  setFormValues((current) => ({
                    ...current,
                    email: event.target.value,
                  }))
                }
              />
            </label>
            <label className="space-y-1 text-sm font-medium">
              Phone
              <input
                className={inputClass}
                name="phone"
                type="tel"
                maxLength={40}
                value={formValues.phone}
                disabled={saving}
                onChange={(event) =>
                  setFormValues((current) => ({
                    ...current,
                    phone: event.target.value,
                  }))
                }
              />
            </label>
            <label className="space-y-1 text-sm font-medium">
              Lead time (days)
              <input
                className={inputClass}
                name="leadTimeDays"
                type="number"
                min="0"
                max="3650"
                step="1"
                value={formValues.leadTimeDays}
                disabled={saving}
                onChange={(event) =>
                  setFormValues((current) => ({
                    ...current,
                    leadTimeDays: event.target.value,
                  }))
                }
              />
            </label>
            <label className="space-y-1 text-sm font-medium">
              Street address
              <input
                className={inputClass}
                name="address"
                maxLength={200}
                value={formValues.address}
                disabled={saving}
                onChange={(event) =>
                  setFormValues((current) => ({
                    ...current,
                    address: event.target.value,
                  }))
                }
              />
            </label>
            <label className="space-y-1 text-sm font-medium">
              City
              <input
                className={inputClass}
                name="city"
                maxLength={100}
                value={formValues.city}
                disabled={saving}
                onChange={(event) =>
                  setFormValues((current) => ({
                    ...current,
                    city: event.target.value,
                  }))
                }
              />
            </label>
            <label className="space-y-1 text-sm font-medium">
              Province / state
              <input
                className={inputClass}
                name="province"
                maxLength={100}
                value={formValues.province}
                disabled={saving}
                onChange={(event) =>
                  setFormValues((current) => ({
                    ...current,
                    province: event.target.value,
                  }))
                }
              />
            </label>
            <label className="space-y-1 text-sm font-medium">
              Postal code
              <input
                className={inputClass}
                name="postalCode"
                maxLength={20}
                value={formValues.postalCode}
                disabled={saving}
                onChange={(event) =>
                  setFormValues((current) => ({
                    ...current,
                    postalCode: event.target.value,
                  }))
                }
              />
            </label>
            <label className="space-y-1 text-sm font-medium sm:col-span-2 lg:col-span-3">
              Payment terms / notes
              <input
                className={inputClass}
                name="terms"
                maxLength={120}
                value={formValues.terms}
                disabled={saving}
                onChange={(event) =>
                  setFormValues((current) => ({
                    ...current,
                    terms: event.target.value,
                  }))
                }
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="submit" className={buttonClass} disabled={saving}>
              {saving ? "Saving…" : editingCode ? "Save vendor" : "Add vendor"}
            </button>
            {editingCode && (
              <button
                type="button"
                className="rounded-lg border border-[var(--border-hover)] px-4 py-2 text-sm font-semibold hover:bg-[var(--surface-raised)]"
                disabled={saving}
                onClick={resetForm}
              >
                Cancel edit
              </button>
            )}
          </div>
        </form>
      </section>

      <section className={cardClass}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold">Supplier directory</h2>
          <input
            type="search"
            className={`${inputClass} max-w-sm`}
            aria-label="Search vendors"
            placeholder="Search code, name or contact"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        {vendorsError && (
          <p className="text-sm text-[var(--text-muted)]">
            Vendor data could not be loaded.
          </p>
        )}
        {loading && (
          <p role="status" className="text-sm text-[var(--text-muted)]">
            Loading vendors…
          </p>
        )}
        {!loading && !vendorsError && filteredVendors.length === 0 && (
          <p className="text-sm text-[var(--text-muted)]">
            {vendors.length ? "No vendors match this search." : "No vendors have been added."}
          </p>
        )}
        <div className="grid gap-4 md:grid-cols-2">
          {filteredVendors.map((vendor) => (
            <article
              key={vendor.id}
              className="rounded-lg border border-[var(--border)] p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-bold">{vendor.name}</h3>
                  <p className="text-sm text-[var(--text-muted)]">
                    {vendor.code}
                    {vendor.contactName ? ` · ${vendor.contactName}` : ""}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="rounded-lg border border-[var(--border-hover)] px-3 py-2 text-sm font-semibold hover:bg-[var(--surface-raised)]"
                    onClick={() => editVendor(vendor)}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="rounded-lg border border-red-300 px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50"
                    onClick={() => void removeVendor(vendor)}
                  >
                    Delete
                  </button>
                </div>
              </div>
              <div className="mt-3 space-y-1 text-sm text-[var(--text-secondary)]">
                {vendor.email && <p>{vendor.email}</p>}
                {vendor.phone && <p>{vendor.phone}</p>}
                {(vendor.city || vendor.province) && (
                  <p>{[vendor.city, vendor.province].filter(Boolean).join(", ")}</p>
                )}
                {vendor.leadTimeDays !== undefined && (
                  <p>Lead time: {vendor.leadTimeDays} days</p>
                )}
              </div>
              <button
                type="button"
                className={`${buttonClass} mt-4`}
                disabled={!vendor.email}
                onClick={() => {
                  setRequestVendor(vendor);
                  setRequestFailure("");
                  setEmailHref("");
                }}
              >
                Prepare wood order email
              </button>
              {!vendor.email && (
                <p className="mt-2 text-xs text-[var(--text-muted)]">
                  Add an email address to enable order requests.
                </p>
              )}
            </article>
          ))}
        </div>
      </section>

      {requestVendor && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setRequestVendor(null);
          }}
        >
          <section
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl bg-[var(--surface)] p-6 text-[var(--text-primary)] shadow-xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="vendor-order-title"
          >
            <h2 id="vendor-order-title" className="text-xl font-bold">
              Order request · {requestVendor.name}
            </h2>
            <form className="mt-5 space-y-4" onSubmit={prepareOrderEmail}>
              <label className="block space-y-1 text-sm font-medium">
                Wood / specifications
                <input
                  className={inputClass}
                  name="description"
                  required
                  maxLength={240}
                  placeholder="Species, grade, dimensions, finish…"
                  onChange={() => setEmailHref("")}
                />
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-1 text-sm font-medium">
                  Quantity
                  <input
                    className={inputClass}
                    name="quantity"
                    type="number"
                    min="1"
                    max="1000000"
                    step="1"
                    required
                    onChange={() => setEmailHref("")}
                  />
                </label>
                <label className="block space-y-1 text-sm font-medium">
                  Unit
                  <input
                    className={inputClass}
                    name="unit"
                    required
                    maxLength={40}
                    defaultValue="pieces"
                    onChange={() => setEmailHref("")}
                  />
                </label>
              </div>
              <label className="block space-y-1 text-sm font-medium">
                Needed by
                <input
                  className={inputClass}
                  name="neededBy"
                  type="date"
                  onChange={() => setEmailHref("")}
                />
              </label>
              <label className="block space-y-1 text-sm font-medium">
                Additional details
                <textarea
                  className={inputClass}
                  name="notes"
                  maxLength={1000}
                  rows={3}
                  onChange={() => setEmailHref("")}
                />
              </label>
              {requestFailure && (
                <p role="alert" className="text-sm text-red-500">
                  {requestFailure}
                </p>
              )}
              <div className="flex flex-wrap justify-end gap-3">
                <button
                  type="button"
                  className="rounded-lg border border-[var(--border-hover)] px-4 py-2 text-sm font-semibold"
                  onClick={() => setRequestVendor(null)}
                >
                  Close
                </button>
                <button type="submit" className={buttonClass}>
                  Prepare email
                </button>
              </div>
              {emailHref && (
                <a
                  className={`${buttonClass} inline-block`}
                  href={emailHref}
                  onClick={() => setRequestVendor(null)}
                >
                  Open email draft
                </a>
              )}
            </form>
          </section>
        </div>
      )}
    </main>
  );
}
