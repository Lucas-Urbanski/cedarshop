import type { Metadata } from "next";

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

export default function DriverLayout({ children }: ChildrenProps) {
  return <DriverAccess>{children}</DriverAccess>;
}
