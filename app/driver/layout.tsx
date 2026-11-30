import type { Metadata, Viewport } from "next";

import DriverAccess from "@/components/driver/DriverAccess";
import type { ChildrenProps } from "@/types/types";
import "@/styles/driver.css";

export const metadata: Metadata = {
  title: "Driver | The Cedar Shop",
  manifest: "/driver.webmanifest",
  icons: {
    apple: "/driver/icon-256.png",
  },
  appleWebApp: {
    capable: true,
    title: "Cedar Driver",
    statusBarStyle: "black-translucent",
  },
};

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
