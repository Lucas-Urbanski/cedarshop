"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import type {
  ChildrenProps,
  YardBadgeProps,
  YardDialogProps,
  YardHeadingProps,
} from "@/utils/types/types";

export function YardHeading({
  title,
  eyebrow,
  description,
  children,
}: YardHeadingProps) {
  return (
    <div className="yard-heading">
      <div>
        {eyebrow && (
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            {eyebrow}
          </p>
        )}
        <h1>{title}</h1>
        {description && (
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {description}
          </p>
        )}
      </div>

      <div className="yard-heading-actions">{children}</div>
    </div>
  );
}

export function YardBadge({
  children,
  tone = "green",
}: YardBadgeProps) {
  return <span className={`yard-badge ${tone}`}>{children}</span>;
}

export function YardDialog({
  title,
  children,
  onClose,
}: YardDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();

    return () => element?.close();
  }, []);

  return (
    <dialog
      className="yard-dialog"
      ref={dialog}
      onCancel={onClose}
      aria-labelledby="yard-dialog-title"
    >
      <div className="yard-dialog-head">
        <h2 id="yard-dialog-title">{title}</h2>

        <button
          type="button"
          className="yard-icon-button"
          aria-label="Close dialog"
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </div>

      {children}
    </dialog>
  );
}

export function EmptyState({ children }: ChildrenProps) {
  return <div className="yard-empty">{children}</div>;
}

export function shortDate(value: string) {
  return new Date(
    value.includes("T") ? value : `${value}T12:00:00`,
  ).toLocaleDateString("en-CA", {
    month: "short",
    day: "numeric",
  });
}