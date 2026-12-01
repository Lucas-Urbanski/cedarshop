"use client";

import RouteGuard from "@/components/auth/routeGuard";
import WorkspaceShell from "@/components/workspace/WorkspaceShell";
import type {
  ChildrenProps,
  WorkspaceNavigationItem,
} from "@/types/types";
import "@/styles/driver.css";

const driverRoles = ["Driver", "Administrator"] as const;

const navigation: readonly WorkspaceNavigationItem[] = [
  {
    href: "/driver",
    label: "Delivery",
    icon: "dashboard",
  },
  {
    href: "/driver#stops",
    label: "Route stops",
    icon: "mapPin",
  },
  {
    href: "/downloads",
    label: "Install app",
    icon: "mobile",
  },
];

export default function DriverLayout({ children }: ChildrenProps) {
  return (
    <RouteGuard allowedRoles={driverRoles}>
      <WorkspaceShell
        workspaceName="Driver"
        navigation={navigation}
        className="driver-app"
        contentClassName="driver-workspace-main"
      >
        <main id="driver-main" className="driver-main">
          {children}
        </main>
      </WorkspaceShell>
    </RouteGuard>
  );
}