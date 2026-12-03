"use client";

import type { LucideIcon } from "lucide-react";
import {
  AlertTriangle,
  ClipboardList,
  LayoutDashboard,
  MapPin,
  Package,
  PackagePlus,
  Settings,
  Smartphone,
  Store,
  Truck,
  UserRoundCog,
} from "lucide-react";

import { LogoutButton } from "@/components/auth/logoutButton";
import SiteHeader from "@/components/siteHeader";
import SiteNav from "@/components/siteNav";
import useAuthDisplayName from "@/hooks/useAuthDisplayName";
import type { WorkspaceIcon, WorkspaceShellProps } from "@/utils/types/types";

const navigationIcons: Record<WorkspaceIcon, LucideIcon> = {
  account: UserRoundCog,
  alert: AlertTriangle,
  dashboard: LayoutDashboard,
  inventory: Package,
  mapPin: MapPin,
  mobile: Smartphone,
  newOrder: PackagePlus,
  orders: ClipboardList,
  settings: Settings,
  store: Store,
  truck: Truck,
};

export default function WorkspaceShell({
  children,
  workspaceName,
  navigation,
  className = "",
  contentClassName = "",
}: WorkspaceShellProps) {
  const displayName = useAuthDisplayName("Team member");
  const items = navigation.map(({ label, href, icon }) => ({
    label,
    href,
    Icon: navigationIcons[icon],
  }));
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  return (
    <div className={`workspace-app ${className}`.trim()}>
      <a className="workspace-skip" href="#workspace-content">
        Skip to content
      </a>
      <aside className="workspace-sidebar">
        <SiteNav items={items} label={`${workspaceName} navigation`} />

        <div className="workspace-sidebar-bottom">
          <div className="workspace-sidebar-profile">
            <span className="workspace-avatar" aria-hidden="true">
              {initials}
            </span>
            <span className="workspace-sidebar-profile-copy">
              <strong>{displayName}</strong>
              <small>{workspaceName}</small>
            </span>
          </div>
          <LogoutButton className="workspace-logout" />
        </div>
      </aside>

      <div className="workspace-body">
        <SiteHeader displayName={displayName} />

        <div
          id="workspace-content"
          className={`workspace-main ${contentClassName}`.trim()}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
