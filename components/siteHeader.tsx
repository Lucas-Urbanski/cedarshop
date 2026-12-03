"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";

import { LogoutButton } from "@/components/auth/logoutButton";
import logo from "@/images/CedarShopLogo.png";

export interface SiteHeaderProps {
  /** Storefront pages centre the search box; workspaces leave the middle empty. */
  children?: ReactNode;
  /** First name shown in the greeting; omitted when the name is unknown. */
  displayName?: string | null;
  /** null while the session is still resolving. */
  signedIn?: boolean | null;
  variant?: "storefront" | "workspace";
}

export default function SiteHeader({
  children,
  displayName,
  signedIn = true,
  variant = "workspace",
}: SiteHeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const isSettingsPage =
    pathname === "/settings" || pathname.startsWith("/settings/");
  const storefront = variant === "storefront";

  const brand = (
    <Link
      href="/"
      className={storefront ? "headerBrand" : "workspace-header-brand"}
      aria-label="Cedar Shop home"
    >
      <Image
        src={logo}
        alt="Cedar Shop"
        width={120}
        height={120}
        priority
        className={storefront ? "headerLogo" : "workspace-header-logo"}
      />
    </Link>
  );

  const actions = (
    <div className={storefront ? "headerActions" : "workspace-top-actions"}>
      {signedIn === false ? (
        <>
          <Link href="/auth/login" className="button buttonSettings">
            Sign In
          </Link>
          <Link href="/auth/signup" className="button buttonPrimary">
            Sign Up
          </Link>
        </>
      ) : signedIn === true ? (
        <>
          {displayName ? (
            <span
              className={storefront ? "headerGreeting" : "workspace-user-name"}
            >
              {storefront ? (
                <>
                  <strong className="headerUserName">
                    Hello,{" "}
                    {displayName.split(" ")[0]}
                  </strong>
                </>
              ) : (
                displayName
              )}
            </span>
          ) : null}
          {isSettingsPage ? (
            <button
              type="button"
              className={storefront ? "button buttonSettings" : "workspace-back-button"}
              onClick={() => router.back()}
            >
              Back
            </button>
          ) : (
            <Link
              href="/settings"
              className={storefront ? "button buttonSettings" : "workspace-theme-button"}
            >
              Settings
            </Link>
          )}
          <LogoutButton
            className={storefront ? "button buttonSettings" : "workspace-top-logout"}
          />
        </>
      ) : null}
    </div>
  );

  if (storefront) {
    return (
      <header className="siteHeader">
        <div className="headerInner">
          {brand}
          {children}
          {actions}
        </div>
      </header>
    );
  }

  return (
    <header className="workspace-topbar">
      <div className="workspace-topbar-heading">{brand}</div>
      {actions}
    </header>
  );
}
