"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import type { SiteNavProps } from "@/utils/types/types";

function useCurrentHash() {
  const [hash, setHash] = useState("");

  useEffect(() => {
    const update = () => setHash(window.location.hash);
    update();
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);

  return hash;
}

function matchesRoute(pathname: string, href: string) {
  const [path] = href.split("#");
  if (path === "/") return pathname === path;
  return pathname === path || pathname.startsWith(`${path}/`);
}

export default function SiteNav({
  items,
  label,
  variant = "workspace",
  listClassName = "",
  listId,
  onNavigate,
}: SiteNavProps) {
  const pathname = usePathname();
  const hash = useCurrentHash();

  // The longest matching href wins, so /yard/losses highlights "Loss reports"
  // rather than the parent "Inventory" entry.
  const candidates = items
    .filter(({ href }) => matchesRoute(pathname, href))
    .sort((left, right) => right.href.length - left.href.length);
  const activeItem =
    candidates.find(
      ({ href }) => href.includes("#") && hash !== "" && href.endsWith(hash),
    ) ??
    candidates.find(({ href }) => !href.includes("#")) ??
    candidates[0];

  if (variant === "storefront") {
    return (
      <div
        id={listId}
        className={`storeNavigationLinks${listClassName ? ` ${listClassName}` : ""}`}
      >
        {items.map(({ label: text, href, icon }) => (
          <Link href={href} key={href} onClick={onNavigate}>
            {icon}
            <span>{text}</span>
          </Link>
        ))}
      </div>
    );
  }

  return (
    <nav className="workspace-nav" aria-label={label}>
      {items.map(({ label: text, href, Icon }) => {
        const active = activeItem?.href === href;
        const Glyph = Icon;

        return (
          <Link
            href={href}
            key={href}
            className={active ? "active" : ""}
            aria-current={active ? "page" : undefined}
          >
            {Glyph ? (
              <span className="workspace-nav-icon">
                <Glyph size={18} aria-hidden="true" />
              </span>
            ) : null}
            <span className="workspace-nav-label">{text}</span>
            {active ? (
              <ChevronRight
                className="workspace-nav-chevron"
                size={16}
                aria-hidden="true"
              />
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
