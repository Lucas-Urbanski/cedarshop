import type { Metadata, Viewport } from "next";

import DriverAccess from "@/components/driver/DriverAccess";
import type { ChildrenProps } from "@/utils/types/types";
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

export const viewport: Viewport = {
  themeColor: "#102b25",
};

export default function DriverLayout({ children }: ChildrenProps) {
  return <DriverAccess>{children}</DriverAccess>;
}