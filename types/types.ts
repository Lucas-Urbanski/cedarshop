import type { ReactNode } from "react";
import type { YardData } from "@/types/yard";

export type Identified<T> = T & { id: string };

export type UserRole =
  | "Customer"
  | "Driver"
  | "FloorStaff"
  | "SalesStaff"
  | "Administrator";

export interface ChildrenProps {
  readonly children: ReactNode;
}

export interface UserProfile {
  name: string;
  role: UserRole;
  email: string;
}

export interface NavbarProps {
  user: UserProfile | null;
  children?: ReactNode;
}

export interface WorkflowNavigationItem {
  label: string;
  href: string;
  role: UserRole;
  icon: ReactNode;
}

export interface ProductCardData {
  name: string;
  sku: string;
  price: string;
  lowStock?: boolean;
}

export interface ProductCardProps {
  product: ProductCardData;
}

export interface LogoutButtonProps {
  className?: string;
  children?: ReactNode;
}

export interface RouteGuardProps extends ChildrenProps {
  allowedRoles?: readonly UserRole[];
}

export interface AuthPageShellProps {
  title: string;
  description: string;
  children: ReactNode;
}

export type WorkspaceIcon =
  | "account"
  | "alert"
  | "dashboard"
  | "mapPin"
  | "inventory"
  | "newOrder"
  | "orders"
  | "settings"
  | "store"
  | "mobile"
  | "truck";

export interface WorkspaceNavigationItem {
  label: string;
  href: string;
  icon: WorkspaceIcon;
}

export interface WorkspaceShellProps extends ChildrenProps {
  workspaceName: string;
  navigation: readonly WorkspaceNavigationItem[];
  className?: string;
  contentClassName?: string;
}

export interface FirestoreCollectionState<T> {
  items: T[];
  loading: boolean;
  error: string | null;
}

export type DriverStopStatus = "Ready" | "In Progress" | "Delivered";

export interface DriverDeliveryItem {
  name: string;
  quantity: number;
  unit: string;
}

/**
 * The driver's last shared position, written to a delivery while it is
 * In Progress and removed when it is delivered.
 */
export interface DriverLocation {
  lat: number;
  lng: number;
  /** Accuracy radius in metres, as reported by the device. */
  accuracy: number;
  /** ISO timestamp of the reading. */
  at: string;
}

export type LocationSharingStatus =
  | "idle"
  | "paused"
  | "locating"
  | "sharing"
  | "denied"
  | "unavailable"
  | "error";

export interface DriverDelivery {
  id: string;
  orderId: string;
  customer: string;
  phone: string;
  address: string;
  city: string;
  scheduledTime: string;
  status: DriverStopStatus;
  items: DriverDeliveryItem[];
  instructions?: string;
  /** Firestore ID of the customer order this stop fulfils, when linked. */
  orderDocId?: string;
  startedAt?: string;
  deliveredAt?: string;
  /** Compressed JPEG data URL captured by the driver at hand-off. */
  proofPhoto?: string;
  proofReceivedBy?: string;
  proofNote?: string;
  driverLocation?: DriverLocation;
  /** Inventory SKU taken out of stock when this stop is delivered. */
  stockId?: string;
  /** Pieces to take out of stock on delivery. */
  stockQuantity?: number;
  /**
   * Pieces actually taken out of stock, written once when the stop is
   * delivered. Lower than stockQuantity if stock ran out.
   */
  stockDeducted?: number;
}

export type DriverStatusFilter = "All stops" | DriverStopStatus;

export interface DeliveryProofInput {
  photo: string;
  receivedBy: string;
  note: string;
}

export interface DeliveryStopCardProps {
  delivery: DriverDelivery;
  onStartDelivery: (delivery: DriverDelivery) => void;
  onCompleteDelivery: (delivery: DriverDelivery) => void;
  onViewProof: (delivery: DriverDelivery) => void;
  disabled?: boolean;
}

export interface DeliveryProofDialogProps {
  delivery: DriverDelivery;
  saving: boolean;
  error: string;
  onCancel: () => void;
  onSubmit: (proof: DeliveryProofInput) => void;
}

export interface DeliveryProofViewerProps {
  delivery: DriverDelivery;
  onClose: () => void;
}

export interface CustomerProfile {
  firstName: string;
  lastName: string;
  phone: string;
  company: string;
  address: string;
  city: string;
  province: string;
  postalCode: string;
}

export interface AdminProduct {
  id: string;
  sku: string;
  name: string;
  price: number;
  cost: number | null;
  quantity: number;
}

export type AdminLossReportStatus = "Pending" | "Approved" | "Rejected";

export interface AdminLossReport {
  id: string;
  sku: string;
  product: string;
  quantity: number;
  reason: string;
  status: AdminLossReportStatus;
}

export interface SalesProduct {
  id: string;
  sku: string;
  name: string;
  price: number;
  quantity: number;
}

export interface SalesQuoteItem {
  product: SalesProduct;
  quantity: number;
}

export interface SummaryCardProps {
  title: string;
  value: string;
  description: string;
}

export interface YardHeadingProps {
  eyebrow: string;
  title: string;
  description: string;
  children?: ReactNode;
}

export type YardBadgeTone = "green" | "amber" | "muted";

export interface YardBadgeProps extends ChildrenProps {
  tone?: YardBadgeTone;
}

export interface YardDialogProps extends ChildrenProps {
  title: string;
  onClose: () => void;
}

export interface YardContextValue {
  data: YardData;
  ready: boolean;
  notice: string;
  update: (
    change: (current: YardData) => YardData,
    message: string,
  ) => Promise<boolean>;
}

export interface YardInstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<YardInstallPromptOutcome>;
}

export interface YardInstallPromptOutcome {
  outcome: "accepted" | "dismissed";
}

export type OrderStatus = "Pending" | "In Progress" | "Delivered" | "Cancelled";

export interface Order {
  id: string;
  date: string;
  items: string;
  quantity: number;
  unit: string;
  total: number;
  status: OrderStatus;
}

export type DeliveryStatus =
  | "Scheduled"
  | "In Transit"
  | "Delivered"
  | "Delayed";

export interface Delivery {
  id: string;
  orderId: string;
  date: string;
  address: string;
  items: string;
  status: DeliveryStatus;
  driver: string;
  trackingNote: string;
  scheduledTime: string;
  startedAt?: string;
  deliveredAt?: string;
  proofPhoto?: string;
  proofReceivedBy?: string;
  proofNote?: string;
  driverLocation?: DriverLocation;
}

export interface SignInFormValues {
  email: string;
  password: string;
}

export interface SignUpFormValues {
  fullName: string;
  email: string;
  password: string;
}

export type Theme = "light" | "dark";

export type ThemeContextValue = {
  theme: Theme;
  toggleTheme: () => void;
};