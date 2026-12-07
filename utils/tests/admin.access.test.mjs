import { after, before, beforeEach, test } from "node:test";
import { readFile } from "node:fs/promises";
import {
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  addDoc,
  collection,
  doc,
  getDocs,
  runTransaction,
  setDoc,
  updateDoc,
} from "firebase/firestore";

// An administrator runs every workflow, so no page they can open may be
// refused by the rules. These tests mirror the writes each page performs.
let environment;
const collections = [
  "products",
  "inventory",
  "productCosts",
  "orders",
  "deliveries",
  "salesQuotes",
  "yardLossReports",
  "vendors",
  "reports",
  "users",
  "yardActivity",
  "weightCalculations",
];
const now = new Date().toISOString();

const admin = () =>
  environment.authenticatedContext("admin", { email_verified: true }).firestore();

before(async () => {
  environment = await initializeTestEnvironment({
    projectId: "demo-cedarshop-rules",
    firestore: { rules: await readFile("firestore.rules", "utf8") },
  });
});

beforeEach(async () => {
  await environment.clearFirestore();
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all([
      setDoc(doc(db, "users", "admin"), {
        uid: "admin",
        email: "admin@cedarshop.ca",
        fullName: "Admin",
        role: "administrator",
        authorized: true,
        createdAt: "2026-01-01",
      }),
      setDoc(doc(db, "users", "driver"), {
        uid: "driver",
        email: "driver@cedarshop.ca",
        fullName: "Driver",
        role: "driver",
        authorized: true,
        createdAt: "2026-01-01",
      }),
      setDoc(doc(db, "users", "customer"), {
        uid: "customer",
        email: "customer@cedarshop.ca",
        fullName: "Customer",
        role: "customer",
        authorized: true,
        createdAt: "2026-01-01",
      }),
      setDoc(doc(db, "products", "CED-001"), {
        name: "Cedar",
        price: 12,
        targetMoistureContent: 12,
      }),
      setDoc(doc(db, "inventory", "CED-001"), {
        name: "Cedar",
        location: "Outdoor yard",
        quantity: 100,
        minimum: 10,
        bay: "A1",
        reserved: 2,
      }),
      setDoc(doc(db, "orders", "order-1"), {
        customerUid: "customer",
        status: "Ready",
        items: "Cedar",
        quantity: 3,
        unit: "pieces",
        date: "2026-12-06",
        deliveryDate: "2026-12-07",
        deliveryAddress: "1 Main Street",
        notes: "",
        createdAt: now,
        sku: "CED-001",
        total: 0,
        deliveryId: "del-1",
      }),
      setDoc(doc(db, "deliveries", "del-1"), {
        orderId: "CS-1",
        orderDocId: "order-1",
        customer: "Customer",
        phone: "",
        address: "1 Main Street",
        city: "Calgary",
        scheduledTime: "9:00 AM",
        status: "Ready",
        items: [{ name: "Cedar", quantity: 3, unit: "pieces" }],
        customerUid: "customer",
        driverUid: "driver",
        driverName: "Driver",
        deliveryDate: "2026-12-07",
        itemsSummary: "3 pieces Cedar",
        trackingNote: "Scheduled",
        createdAt: now,
        updatedAt: now,
        sku: "CED-001",
        stockId: "CED-001",
        stockQuantity: 3,
      }),
      setDoc(doc(db, "yardLossReports", "loss-1"), {
        stockId: "CED-001",
        quantity: 1,
        reason: "Other",
        notes: "",
        created: now,
        status: "Pending review",
        createdBy: "driver",
        photo: "",
      }),
      setDoc(doc(db, "vendors", "VEN-01"), {
        code: "VEN-01",
        name: "Vendor",
        contactName: "",
        email: "",
        phone: "",
        address: "",
        city: "",
        province: "",
        postalCode: "",
        terms: "",
        leadTimeDays: 3,
      }),
    ]);
  });
});

after(async () => {
  await environment?.cleanup();
});

test("an administrator can read every collection a page subscribes to", async () => {
  const db = admin();

  for (const name of collections) {
    await assertSucceeds(getDocs(collection(db, name)));
  }
});

test("an administrator can mark an order ready and schedule its delivery", async () => {
  const db = admin();

  await assertSucceeds(
    runTransaction(db, async (transaction) => {
      const orderRef = doc(db, "orders", "order-1");
      await transaction.get(orderRef);
      transaction.update(orderRef, {
        status: "Ready",
        readyAt: now,
        readyBy: "admin",
      });
    }),
  );

  await assertSucceeds(
    runTransaction(db, async (transaction) => {
      const orderRef = doc(db, "orders", "order-1");
      const snapshot = await transaction.get(orderRef);
      const deliveryRef = doc(collection(db, "deliveries"));

      transaction.set(deliveryRef, {
        orderId: "CS-2",
        orderDocId: "order-1",
        customer: "Customer",
        phone: "",
        address: "1 Main Street",
        city: "Calgary",
        scheduledTime: "9:00 AM",
        status: "Ready",
        items: [{ name: "Cedar", quantity: 3, unit: "pieces" }],
        customerUid: snapshot.data().customerUid,
        driverUid: "driver",
        driverName: "Driver",
        deliveryDate: "2026-12-08",
        itemsSummary: "3 pieces Cedar",
        trackingNote: "Scheduled",
        createdAt: now,
        updatedAt: now,
        stockId: "CED-001",
        stockQuantity: 3,
      });
      transaction.update(orderRef, {
        deliveryId: deliveryRef.id,
        updatedAt: now,
      });
    }),
  );
});

test("an administrator can price an order with a discount", async () => {
  const db = admin();

  await assertSucceeds(
    updateDoc(doc(db, "orders", "order-1"), {
      subtotal: 20,
      discount: 2,
      tax: 0.9,
      taxRate: 0.05,
      total: 18.9,
      status: "In Progress",
      pricedAt: now,
      pricedBy: "admin",
    }),
  );
});

test("an administrator can complete a delivery and draw its stock down", async () => {
  const db = admin();

  await assertSucceeds(
    updateDoc(doc(db, "deliveries", "del-1"), {
      status: "In Progress",
      startedAt: now,
      updatedAt: now,
      trackingNote: "On the way",
    }),
  );

  await assertSucceeds(
    runTransaction(db, async (transaction) => {
      const deliveryRef = doc(db, "deliveries", "del-1");
      const stockRef = doc(db, "inventory", "CED-001");
      const delivery = await transaction.get(deliveryRef);
      const stock = await transaction.get(stockRef);
      const onHand = Number(stock.data().quantity) || 0;
      const deducted = Math.min(delivery.data().stockQuantity, onHand);

      transaction.update(deliveryRef, {
        status: "Delivered",
        deliveredAt: now,
        updatedAt: now,
        proofPhoto: "data:image/jpeg;base64,AA",
        proofReceivedBy: "Customer",
        proofNote: "",
        trackingNote: "Delivered",
        stockDeducted: deducted,
      });
      transaction.update(stockRef, {
        quantity: onHand - deducted,
        lastDeliveryId: "del-1",
      });
    }),
  );
});

test("an administrator can review a loss and edit stock, products and vendors", async () => {
  const db = admin();

  await assertSucceeds(
    runTransaction(db, async (transaction) => {
      const stockRef = doc(db, "inventory", "CED-001");
      const stock = await transaction.get(stockRef);
      transaction.update(stockRef, {
        quantity: Number(stock.data().quantity) - 1,
      });
      transaction.update(doc(db, "yardLossReports", "loss-1"), {
        status: "Approved",
        reviewedBy: "admin",
        reviewedAt: new Date(),
      });
    }),
  );

  await assertSucceeds(
    updateDoc(doc(db, "inventory", "CED-001"), {
      name: "Cedar 2x4",
      quantity: 98,
    }),
  );

  await assertSucceeds(
    updateDoc(doc(db, "products", "CED-001"), {
      name: "Cedar 2x4",
      price: 13,
      targetMoistureContent: 14,
    }),
  );

  await assertSucceeds(
    updateDoc(doc(db, "vendors", "VEN-01"), {
      name: "Vendor Two",
      contactName: "Alex",
      email: "alex@vendor.ca",
      phone: "",
      address: "",
      city: "",
      province: "",
      postalCode: "",
      terms: "",
      leadTimeDays: 4,
    }),
  );
});

test("an administrator can save a report, adjust access and write a quote", async () => {
  const db = admin();

  await assertSucceeds(
    addDoc(collection(db, "reports"), {
      category: "orders",
      title: "Customer orders",
      filename: "cedarshop-orders-2026-12.csv",
      headers: ["A"],
      rows: [{ A: 1 }],
      recordCount: 1,
      createdAt: now,
      createdBy: "admin",
      periodType: "monthly",
      period: "2026-12",
      reason: "Monthly review",
      adjustedBy: "admin",
      adjustedByName: "Admin",
    }),
  );

  await assertSucceeds(
    updateDoc(doc(db, "users", "customer"), {
      role: "customer",
      authorized: false,
    }),
  );

  await assertSucceeds(
    addDoc(collection(db, "salesQuotes"), {
      customerName: "Customer",
      createdBy: "admin",
      createdAt: now,
      items: [{ sku: "CED-001", name: "Cedar", unitPrice: 12, quantity: 2 }],
      subtotal: 24,
      discountPercent: 0,
      total: 25.2,
    }),
  );
});
