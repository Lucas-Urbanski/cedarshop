"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

import RouteGuard from "@/components/auth/routeGuard";
import WorkspaceShell from "@/components/workspace/WorkspaceShell";
import type {
  ChildrenProps,
  WorkspaceNavigationItem,
} from "@/utils/types/types";

const driverRoles = ["Driver", "Administrator"] as const;

const navigation: readonly WorkspaceNavigationItem[] = [
  {
    href: "/driver/dashboard",
    label: "Delivery board",
    icon: "dashboard",
  },
  {
    href: "/driver/dashboard#stops",
    label: "Route stops",
    icon: "mapPin",
  },
  {
    href: "/driver",
    label: "Delivery tracking",
    icon: "truck",
  },
  {
    href: "/downloads",
    label: "Install app",
    icon: "mobile",
  },
];

function DriverShell({ children }: ChildrenProps) {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    const updateConnection = () => setOnline(navigator.onLine);
    const frame = window.requestAnimationFrame(updateConnection);
    window.addEventListener("online", updateConnection);
    window.addEventListener("offline", updateConnection);

    if (
      process.env.NODE_ENV === "production" &&
      "serviceWorker" in navigator
    ) {
      navigator.serviceWorker
        .register("/driver/driverServiceWorker.js", { scope: "/driver/" })
        .catch((error: unknown) => {
          console.error("Could not register the driver service worker.", error);
        });
    }

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("online", updateConnection);
      window.removeEventListener("offline", updateConnection);
    };
  }, []);

  return (
    <WorkspaceShell
      workspaceName="Driver"
      navigation={navigation}
      className="driver-app"
      contentClassName="driver-workspace-main"
    >
      <main id="driver-main" className="driver-main">
        <div className="driver-prototype-note">
          <span aria-hidden="true" />
          Driver workspace
          <span>{online ? "Live delivery updates" : "Offline · reconnect to update stops"}</span>
        </div>
        {!online && (
          <p className="driver-offline-banner" role="status">
            You&apos;re offline. Your route stays on screen, but status
            changes and delivery photos need a connection to save.
          </p>
        )}
        {children}
        <footer className="driver-footer">
          THE CEDAR SHOP <span>Driver workspace · Live operations</span>
        </footer>
      </main>
    </WorkspaceShell>
  );
}

export default function DriverAccess({ children }: ChildrenProps) {
  const pathname = usePathname();

  if (pathname.replace(/\/$/, "") === "/driver/offline") {
    return children;
  }

  return (
    <RouteGuard allowedRoles={driverRoles}>
      <DriverShell>{children}</DriverShell>
    </RouteGuard>
  );
}
