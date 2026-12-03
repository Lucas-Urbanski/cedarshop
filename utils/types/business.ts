import type {
  DriverDelivery,
  Order,
  YardLoss,
  YardStock,
} from "@/utils/types/types";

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

export interface CustomerOrderRecord extends Order {
  customerUid: string;
  productType: string;
  dimensions: string;
  deliveryDate: string;
  deliveryAddress: string;
  notes: string;
  createdAt: string;
}

export interface DeliveryRecord extends DriverDelivery {
  customerUid: string;
  driverUid: string | null;
  deliveryDate: string;
  driverName: string;
  itemsSummary: string;
  trackingNote: string;
  isDemo?: boolean;
}

export interface YardWorkOrderRecord {
  id: string;
  title: string;
  status: "Queued" | "In progress" | "Completed";
  quantity: number;
  createdBy: string;
  updatedAt?: string;
}

export interface YardLossRecord extends YardLoss {
  createdBy: string;
}

export interface SalesQuoteRecord {
  id: string;
  customerName: string;
  createdBy: string;
  createdAt: string;
  items: {
    sku: string;
    name: string;
    unitPrice: number;
    quantity: number;
  }[];
  subtotal: number;
  discountPercent: number;
  total: number;
}

export interface YardActivityRecord {
  id: string;
  text: string;
  at: string;
  createdBy: string;
}
