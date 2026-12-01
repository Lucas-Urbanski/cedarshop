import RouteGuard from "@/components/auth/routeGuard";
import WorkspaceShell from "@/components/workspace/WorkspaceShell";
import type { ChildrenProps, WorkspaceNavigationItem } from "@/types/types";

const adminRoles = ["Administrator"] as const;
const navigation: readonly WorkspaceNavigationItem[] = [
  { label: "Admin dashboard", href: "/admin", icon: "dashboard" },
  { label: "Users & access", href: "/admin/users", icon: "account" },
  { label: "Deliveries", href: "/admin/deliveries", icon: "truck" },
  { label: "Vendors", href: "/admin/vendors", icon: "store" },
  { label: "Reports", href: "/admin/reports", icon: "orders" },
  { label: "Downloads", href: "/admin/download", icon: "settings" },
  { label: "Sales", href: "/sales", icon: "orders" },
  { label: "Inventory", href: "/yard", icon: "store" },
];

export default function AdminLayout({ children }: ChildrenProps) {
  return (
    <RouteGuard allowedRoles={adminRoles}>
      <WorkspaceShell workspaceName="Administrator" navigation={navigation}>
        {children}
      </WorkspaceShell>
    </RouteGuard>
  );
}
