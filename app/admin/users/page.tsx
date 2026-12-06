"use client";

import { useState } from "react";
import { doc, updateDoc } from "firebase/firestore";

import useFirestoreCollection from "@/hooks/useFirestoreCollection";
import type { AccountDraft, AccountRecord, AccountRole } from "@/utils/types/types";
import { accountRoles } from "@/utils/types/types";
import { auth, db } from "@/utils/firebase";
import SearchField from "@/components/SearchField";

function normalizedRole(role: string): AccountRole {
  const normalized = role.toLowerCase().replace(/\s+/g, "");
  return accountRoles.find((option) => option === normalized) ?? "customer";
}

function accountDraft(account: AccountRecord): AccountDraft {
  return {
    role: normalizedRole(account.role),
    authorized: account.authorized !== false,
  };
}

export default function AdminUsersPage() {
  const {
    items: accounts,
    loading,
    error: loadError,
  } = useFirestoreCollection<AccountRecord>("users");
  const [drafts, setDrafts] = useState<Record<string, AccountDraft>>({});
  const [savingUid, setSavingUid] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");

  const searchTerm = search.trim().toLowerCase();
  const filteredAccounts = accounts.filter((account) =>
    `${account.fullName ?? ""} ${account.email ?? ""} ${account.id} ${account.role}`
      .toLowerCase()
      .includes(searchTerm),
  );

  function updateDraft(
    uid: string,
    account: AccountRecord,
    changes: Partial<AccountDraft>,
  ) {
    setDrafts((current) => ({
      ...current,
      [uid]: { ...(current[uid] ?? accountDraft(account)), ...changes },
    }));
    setActionError("");
    setNotice("");
  }

  async function saveAccount(uid: string, account: AccountRecord) {
    const draft = drafts[uid] ?? accountDraft(account);
    const current = accountDraft(account);

    if (uid === auth.currentUser?.uid) {
      setActionError("Use another administrator account to change your own access.");
      return;
    }

    const activeAdmins = accounts.filter(
      (item) =>
        normalizedRole(item.role) === "administrator" &&
        item.authorized !== false,
    ).length;
    const removesActiveAdmin =
      current.role === "administrator" &&
      current.authorized &&
      (draft.role !== "administrator" || !draft.authorized);
    if (removesActiveAdmin && activeAdmins <= 1) {
      setActionError("Authorize another administrator before removing this access.");
      return;
    }

    setSavingUid(uid);
    setActionError("");
    setNotice("");
    try {
      await updateDoc(doc(db, "users", uid), {
        role: draft.role,
        authorized: draft.authorized,
      });
      setDrafts((currentDrafts) => {
        const next = { ...currentDrafts };
        delete next[uid];
        return next;
      });
      setNotice(`Access updated for ${account.fullName || account.email || uid}.`);
    } catch (caughtError: unknown) {
      console.error("Could not update account access.", caughtError);
      setActionError(
        caughtError instanceof Error
          ? caughtError.message
          : "Account access could not be updated.",
      );
    } finally {
      setSavingUid(null);
    }
  }

  return (
    <main className="workspace-page flex-1 space-y-7 text-[var(--text-primary)]">
      <header>
        <h1 className="text-3xl font-bold tracking-tight">Users & access</h1>
      </header>

      {loadError && <p role="alert">{loadError}</p>}
      {actionError && <p role="alert">{actionError}</p>}
      {notice && <p role="status">{notice}</p>}

      <section
        className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm"
        aria-label="User accounts"
      >
        <div className="mb-4">
          <label className="sr-only" htmlFor="admin-user-search">
            Search users
          </label>
          <SearchField
            id="admin-user-search"
            value={search}
            onChange={setSearch}
            placeholder="Search name, email, role or user ID"
            ariaLabel="Search users"
            className="max-w-md"
          />
        </div>
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="text-[var(--text-muted)]">
            <tr>
              <th className="py-2 pr-4 font-medium">Account</th>
              <th className="py-2 pr-4 font-medium">Role</th>
              <th className="py-2 pr-4 font-medium">Access</th>
              <th className="py-2 font-medium">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {filteredAccounts.map((account) => {
              const draft = drafts[account.id] ?? accountDraft(account);
              const isCurrentUser = account.id === auth.currentUser?.uid;

              return (
                <tr key={account.id} className="border-t border-[var(--border)]">
                  <td className="py-3 pr-4">
                    <p className="font-semibold">
                      {account.fullName || "Unnamed account"}
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {account.email || account.id}
                    </p>
                  </td>
                  <td className="py-3 pr-4">
                    <label className="sr-only" htmlFor={`role-${account.id}`}>
                      Role for {account.fullName || account.email || account.id}
                    </label>
                    <select
                      id={`role-${account.id}`}
                      className="rounded-lg border border-[var(--border-hover)] bg-[var(--surface-muted)] px-3 py-2"
                      value={draft.role}
                      disabled={isCurrentUser || savingUid === account.id}
                      onChange={(event) => {
                        const selectedRole = accountRoles.find(
                          (role) => role === event.target.value,
                        );
                        if (selectedRole) {
                          updateDraft(account.id, account, {
                            role: selectedRole,
                          });
                        }
                      }}
                    >
                      {accountRoles.map((role) => (
                        <option key={role} value={role}>
                          {role}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-3 pr-4">
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={draft.authorized}
                        disabled={isCurrentUser || savingUid === account.id}
                        onChange={(event) =>
                          updateDraft(account.id, account, {
                            authorized: event.target.checked,
                          })
                        }
                      />
                      {draft.authorized ? "Authorized" : "Pending approval"}
                    </label>
                  </td>
                  <td className="py-3 text-right">
                    <button
                      type="button"
                      className="rounded-lg bg-[var(--accent-strong)] px-4 py-2 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
                      disabled={isCurrentUser || savingUid === account.id}
                      onClick={() => saveAccount(account.id, account)}
                    >
                      {savingUid === account.id ? "Saving…" : "Save"}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {loading && <p role="status" className="py-4">Loading accounts…</p>}
        {!loading && !loadError && accounts.length === 0 && (
          <p className="py-4 text-sm text-[var(--text-muted)]">
            No accounts were found.
          </p>
        )}
        {!loading && !loadError && accounts.length > 0 && filteredAccounts.length === 0 && (
          <p className="py-4 text-sm text-[var(--text-muted)]">
            No users match this search.
          </p>
        )}
      </section>
    </main>
  );
}
