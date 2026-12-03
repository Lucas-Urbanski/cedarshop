import RouteGuard from "@/components/auth/routeGuard";
import WorkspaceShell from "@/components/workspace/WorkspaceShell";
import type { ChildrenProps, WorkspaceNavigationItem } from "@/utils/types/types";

const staffRoles = [
  "FloorStaff",
  "SalesStaff",
  "Driver",
  "Administrator",
] as const;

const navigation: readonly WorkspaceNavigationItem[] = [
  { label: "Downloads", href: "/downloads", icon: "mobile" },
];

export default function DownloadsLayout({ children }: ChildrenProps) {
  return (
    <RouteGuard allowedRoles={staffRoles}>
      <WorkspaceShell workspaceName="App install" navigation={navigation}>
        {children}
      </WorkspaceShell>
    </RouteGuard>
  );
}
