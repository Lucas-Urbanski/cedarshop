import type { DocumentData, Timestamp } from "firebase/firestore";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

export type Identified<T> = T & { id: string };

export type UserRole =
  | "Customer"
  | "Driver"
  | "FloorStaff"
  | "SalesStaff"
  | "Administrator";

export type AccountRole =
  | "customer"
  | "driver"
  | "floorstaff"
  | "salesstaff"
  | "administrator";

export const accountRoles: readonly AccountRole[] = [
  "customer",
  "driver",
  "floorstaff",
  "salesstaff",
  "administrator",
];

export interface ChildrenProps {
  readonly children: ReactNode;
}

export interface UserProfile {
  name: string;
  role: UserRole;
  email: string;
}

export interface SignedInAccount {
  role: UserRole;
  fullName: string;
  email: string;
  profile: DocumentData;
}

export interface AccountRecord extends DocumentData {
  email?: string;
  fullName?: string;
  role: string;
  authorized?: boolean;
}

export interface AccountDraft {
  role: AccountRole;
  authorized: boolean;
}

export interface WorkflowNavigationItem {
  label: string;
  href: string;
  role: UserRole;
  icon: ReactNode;
}

export interface SiteHeaderProps {
  /** Storefront pages centre the search box; workspaces leave the middle empty. */
  children?: ReactNode;
  /** First name shown in the greeting; omitted when the name is unknown. */
  displayName?: string | null;
  /** null while the session is still resolving. */
  signedIn?: boolean | null;
  variant?: "storefront" | "workspace";
}

export interface SiteNavItem {
  label: string;
  href: string;
  icon?: ReactNode;
  Icon?: LucideIcon;
}

export interface SiteNavProps {
  items: readonly SiteNavItem[];
  label: string;
  variant?: "storefront" | "workspace";
  /** Applied to the element that holds the links, e.g. to open a mobile menu. */
  listClassName?: string;
  listId?: string;
  onNavigate?: () => void;
}

export interface CameraCaptureDialogProps {
  onCapture: (file: File) => void;
  onClose: () => void;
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
  stockId?: string;
  stockQuantity?: number;
  stockDeducted?: number;
}

export interface DriverLocation {
  lat: number;
  lng: number;
  accuracy: number;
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

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface TrackingOptions {
  deliveryId: string;
  isActive: boolean;
}

export interface TrackingError {
  deliveryId: string;
  message: string;
}

export interface DeliveryRouteRequest {
  deliveryId: string;
  origin: Coordinates;
}

export interface CustomerDeliveryMapProps {
  deliveryId: string;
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

export interface YardCustomerProfile extends DocumentData {
  fullName?: string;
  email?: string;
}

export interface SalesCustomerProfile extends DocumentData {
  email?: string;
  fullName?: string;
  role?: string;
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

export interface YardHeadingProps {
  title: string;
  eyebrow?: string;
  description?: string;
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

export interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<InstallPromptOutcome>;
}

export interface InstallPromptOutcome {
  outcome: "accepted" | "dismissed";
}

export type OrderStatus =
  | "Pending"
  | "Awaiting Approval"
  | "Awaiting Demo Payment"
  | "Quote Rejected"
  | "In Progress"
  | "Ready"
  | "Delivered"
  | "Cancelled";

export interface Order {
  discount?: number;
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
}

export type DriverProfile = {
  fullName?: string;
  email?: string;
};

export interface ScheduleForm {
  driverUid: string;
  deliveryDate: string;
  scheduledTime: string;
  customer: string;
  phone: string;
  address: string;
  city: string;
  instructions: string;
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

export type YardLocation = "Outdoor yard" | "Warehouse" | "Kiln";

export interface YardStock {
  id: string;
  name: string;
  dimensions: string;
  location: YardLocation;
  bay: string;
  quantity: number;
  minimum: number;
  /** Pieces promised to orders that have been priced but not delivered. */
  reserved?: number;
  dryWeightPerUnitLbs?: number;
  moisturePercent?: number;
}

export interface YardLoss {
  id: string;
  stockId: string;
  quantity: number;
  reason: "Yard damage" | "Transport damage" | "Other";
  notes: string;
  photo: string;
  created: string;
  status: "Pending review" | "Approved" | "Rejected";
  createdBy?: string;
}

export interface YardData {
  version: 1;
  inventory: YardStock[];
  losses: YardLoss[];
  activity: {
    id: string;
    text: string;
    at: string;
  }[];
}

export interface YardWorkOrderRecord {
  id: string;
  title: string;
  status: "Queued" | "In progress" | "Completed";
  quantity: number;
  createdBy: string;
  updatedAt?: string;
}

export interface HardwareTicket {
  stock: string;
  weight: string;
  time: string;
}

export interface AddInventoryDialogProps {
  products: ProductRecord[];
  inventory: InventoryRecord[];
  onClose: () => void;
  onSaved: (message: string) => void;
}

export type AddMode = "existing" | "new";

export interface NewInventoryProduct {
  sku: string;
  name: string;
  price: number;
  dimensions: string;
  location: YardLocation;
  bay: string;
  quantity: number;
  minimum: number;
  dryWeightPerUnitLbs?: number;
  moisturePercent?: number;
}

export interface InventoryDetails {
  dimensions: string;
  location: YardLocation;
  bay: string;
  minimum: number;
  dryWeightPerUnitLbs?: number;
  moisturePercent?: number;
}

/** Moisture percentages use the dry-weight basis. All weights use one unit. */
export interface WeightCalculationInput {
  measuredWeight: number;
  moistureContent: number;
  targetMoistureContent: number;
}

export interface WeightCalculationResult {
  dryWeight: number;
  waterWeight: number;
  adjustedWeight: number;
}

export type WeightUnit = "kg" | "lb";

export interface NewWeightCalculation extends WeightCalculationInput {
  productId: string;
  bundleId?: string;
  weightUnit: WeightUnit;
}

export interface WeightCalculationRecord
  extends WeightCalculationInput,
    WeightCalculationResult {
  id: string;
  productId: string;
  bundleId?: string;
  weightUnit: WeightUnit;
  inputSource: "manual";
  formulaVersion: "dry-basis-v1";
  createdBy: string;
  createdAt: Timestamp;
}

export interface ProductRecord {
  id: string;
  name: string;
  price: number;
  /** Dry-basis moisture percentage; absent until configured by an administrator. */
  targetMoistureContent?: number;
}

export type InventoryRecord = YardStock;

export interface ProductCostRecord {
  cost: number;
}

export interface VendorRecord {
  id: string;
  code: string;
  name: string;
  contactName?: string;
  email?: string;
  phone?: string;
  address?: string;
  city?: string;
  province?: string;
  postalCode?: string;
  terms?: string;
  leadTimeDays?: number;
}

export interface CustomerOrderRecord extends Order {
  customerUid: string;
  requestType?: "Order" | "Quote";
  productType: string;
  dimensions: string;
  deliveryDate: string;
  deliveryAddress: string;
  notes: string;
  createdAt: string;
  deliveryId?: string;
  reservedQuantity?: number;
  quoteRejectionReason?: string;
  paymentMode?: "demo";
  /** Catalogue product the request is for, when one was chosen. */
  sku?: string;
}

export interface DeliveryRecord extends DriverDelivery {
  customerUid: string;
  driverUid: string | null;
  deliveryDate: string;
  driverName: string;
  itemsSummary: string;
  trackingNote: string;
  isDemo?: boolean;
  /** Carried from the order so delivery can move the stock counts. */
  sku?: string;
}

export interface YardLossRecord extends YardLoss {
  createdBy: string;
}

export interface SalesQuoteItemRecord {
  sku: string;
  name: string;
  unitPrice: number;
  quantity: number;
  /** Line total after the quote discount. */
  lineTotal?: number;
  /** GST charged on this line. */
  tax?: number;
}

export interface SalesQuoteRecord {
  id: string;
  customerName: string;
  customerEmail?: string;
  createdBy: string;
  createdAt: string;
  items: SalesQuoteItemRecord[];
  subtotal: number;
  discountPercent: number;
  discountAmount?: number;
  /** Subtotal after discount; the amount GST is charged on. */
  taxableSubtotal?: number;
  taxRate?: number;
  tax?: number;
  total: number;
}

export type CsvValue = string | number | boolean | null | undefined;

export interface ReportCardProps {
  category: string;
  title: string;
  description: string;
  filename: string;
  /** Human readable period the rows cover, e.g. "November 2026". */
  periodLabel: string;
  headers: string[];
  rows: CsvValue[][];
  loading: boolean;
  error: string | null;
}

export interface ReportCardActions extends ReportCardProps {
  onSaveSnapshot: (report: ReportCardProps) => void;
  savingSnapshot: boolean;
}

export type ReportPeriodType = "monthly" | "yearly";

export interface SavedReportSnapshot extends DocumentData {
  category: string;
  title: string;
  filename: string;
  headers: string[];
  rows: Record<string, CsvValue>[];
  recordCount: number;
  createdAt: string;
  createdBy: string;
  /** Reports cover one month or one year. */
  periodType?: ReportPeriodType;
  /** "2026" for yearly reports, "2026-11" for monthly ones. */
  period?: string;
  /** Why the report was saved or adjusted; required for new snapshots. */
  reason?: string;
  adjustedBy?: string;
  adjustedByName?: string;
}

export interface YardActivityRecord {
  id: string;
  text: string;
  at: string;
  createdBy: string;
}
