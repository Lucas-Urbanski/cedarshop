import { after, before, beforeEach, test } from "node:test";
import { readFile } from "node:fs/promises";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, deleteDoc, deleteField, doc, getDoc, getDocs, limit, orderBy, query, runTransaction, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { calculateWeight } from "../weightCalculation.ts";

let environment;
const user = (uid) => environment.authenticatedContext(uid, { email_verified: true }).firestore();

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
      setDoc(doc(db, "users", "admin"), { role: "administrator", authorized: true }),
      setDoc(doc(db, "users", "floor"), { role: "floorstaff", authorized: true }),
      setDoc(doc(db, "users", "sales"), { role: "salesstaff", authorized: true }),
      setDoc(doc(db, "users", "customer"), { role: "customer", authorized: true }),
      setDoc(doc(db, "users", "driver"), { role: "driver", authorized: true }),
      setDoc(doc(db, "products", "CED-001"), { name: "Cedar", price: 12, targetMoistureContent: 12, isDemo: true }),
      setDoc(doc(db, "yardWorkOrders", "WO-001"), { title: "Cut", status: "Queued", quantity: 1, createdBy: "floor", updatedAt: "2026-12-01" }),
    ]);
  });
});

after(async () => { await environment?.cleanup(); });

function record(createdBy = "floor") {
  const inputs = { measuredWeight: 500, moistureContent: 25, targetMoistureContent: 12 };
  return {
    productId: "CED-001", ...inputs, ...calculateWeight(inputs), weightUnit: "kg",
    inputSource: "manual", formulaVersion: "dry-basis-v1", createdBy, createdAt: serverTimestamp(),
  };
}

function delivery(overrides = {}) {
  return {
    orderId: "CS-ORDER-1",
    orderDocId: "order-1",
    customer: "Customer",
    phone: "",
    address: "1 Main Street",
    city: "Calgary",
    scheduledTime: "9:00 AM",
    status: "In Progress",
    items: [{ name: "Cedar", quantity: 3, unit: "pieces" }],
    customerUid: "customer",
    driverUid: "driver",
    driverName: "Driver",
    deliveryDate: "2026-12-06",
    itemsSummary: "3 pieces Cedar",
    trackingNote: "Your driver is on the way.",
    createdAt: "2026-12-06T12:00:00.000Z",
    updatedAt: "2026-12-06T12:00:00.000Z",
    ...overrides,
  };
}

test("yard staff can save and read an estimate and its results match the formula", async () => {
  const db = user("floor");
  const ref = doc(db, "weightCalculations", "calc-1");
  await assertSucceeds(setDoc(ref, record()));
  const snapshot = await assertSucceeds(getDoc(ref));
  const saved = snapshot.data();
  if (saved.dryWeight !== 400 || saved.waterWeight !== 100 || Math.abs(saved.adjustedWeight - 448) > 1e-10) throw new Error("Saved calculation does not match the formula");
  const history = await assertSucceeds(getDocs(query(collection(db, "weightCalculations"), orderBy("createdAt", "desc"), limit(50))));
  if (history.size !== 1 || history.docs[0].id !== "calc-1") throw new Error("Saved calculation was not returned in history");
});

test("records reject unauthorized users, invalid targets, and later edits", async () => {
  const db = user("floor");
  const ref = doc(db, "weightCalculations", "calc-1");
  await assertFails(setDoc(doc(user("customer"), "weightCalculations", "denied"), record("customer")));
  await assertFails(setDoc(doc(db, "weightCalculations", "wrong-target"), { ...record(), targetMoistureContent: 10 }));
  await assertFails(setDoc(doc(db, "weightCalculations", "wrong-user"), record("admin")));
  await assertSucceeds(setDoc(ref, record()));
  await assertFails(updateDoc(ref, { measuredWeight: 1 }));
  await assertFails(deleteDoc(doc(user("admin"), "weightCalculations", "calc-1")));
  await assertFails(getDocs(collection(user("customer"), "weightCalculations")));
});

test("records retain the original target when a product target changes", async () => {
  const floor = user("floor");
  const ref = doc(floor, "weightCalculations", "historic");
  await assertSucceeds(setDoc(ref, record()));
  await assertSucceeds(updateDoc(doc(user("admin"), "products", "CED-001"), { targetMoistureContent: 8 }));
  const snapshot = await assertSucceeds(getDoc(ref));
  if (snapshot.data().targetMoistureContent !== 12) throw new Error("Historical target changed");
  await assertFails(setDoc(doc(floor, "weightCalculations", "stale"), record()));
});

test("work-order access follows yard roles", async () => {
  const floor = user("floor");
  const admin = user("admin");
  await assertSucceeds(getDocs(collection(floor, "yardWorkOrders")));
  await assertSucceeds(setDoc(doc(floor, "yardWorkOrders", "WO-NEW"), { title: "Cut", status: "Queued", quantity: 2, createdBy: "floor" }));
  await assertSucceeds(updateDoc(doc(floor, "yardWorkOrders", "WO-001"), { status: "In progress", updatedAt: "2026-12-02" }));
  await assertFails(updateDoc(doc(floor, "yardWorkOrders", "WO-001"), { quantity: 99 }));
  await assertFails(getDocs(collection(user("customer"), "yardWorkOrders")));
  await assertSucceeds(deleteDoc(doc(admin, "yardWorkOrders", "WO-001")));
});

test("sales staff and administrators can create their own quotes with optional email", async () => {
  const quote = (uid) => ({
    customerName: "Customer", createdBy: uid, createdAt: "2026-12-03",
    items: [{ sku: "CED-001", name: "Cedar", unitPrice: 12, quantity: 1 }],
    subtotal: 12, discountPercent: 0, total: 12,
  });
  await assertSucceeds(setDoc(doc(user("sales"), "salesQuotes", "sales-quote"), { ...quote("sales"), customerEmail: "customer@example.com" }));
  await assertSucceeds(setDoc(doc(user("admin"), "salesQuotes", "admin-quote"), quote("admin")));
  await assertFails(setDoc(doc(user("customer"), "salesQuotes", "customer-quote"), quote("customer")));
  await assertFails(setDoc(doc(user("admin"), "salesQuotes", "wrong-author"), quote("sales")));
});

test("assigned drivers may share only valid locations on their own active stops", async () => {
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all([
      setDoc(doc(db, "deliveries", "driver-stop"), delivery()),
      setDoc(
        doc(db, "deliveries", "other-stop"),
        delivery({ driverUid: "another-driver" }),
      ),
    ]);
  });

  const db = user("driver");
  const ownStop = doc(db, "deliveries", "driver-stop");
  await assertSucceeds(
    updateDoc(ownStop, {
      driverLocation: {
        lat: 51.05,
        lng: -114.07,
        accuracy: 10,
        at: "2026-12-06T12:05:00.000Z",
      },
    }),
  );
  await assertSucceeds(
    updateDoc(ownStop, {
      driverLocation: {
        lat: 51.05,
        lng: -114.07,
        heading: 90,
        speed: 5,
        updatedAt: serverTimestamp(),
      },
    }),
  );
  await assertFails(
    updateDoc(ownStop, {
      driverLocation: {
        lat: 91,
        lng: -114.07,
        accuracy: 10,
        at: "2026-12-06T12:06:00.000Z",
      },
    }),
  );
  await assertFails(
    updateDoc(doc(db, "deliveries", "other-stop"), {
      driverLocation: {
        lat: 51.05,
        lng: -114.07,
        accuracy: 10,
        at: "2026-12-06T12:06:00.000Z",
      },
    }),
  );
});

test("driver completion deducts linked stock once in the same transaction", async () => {
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all([
      setDoc(doc(db, "orders", "order-1"), {
        customerUid: "customer",
        deliveryId: "delivery-1",
        status: "In Progress",
      }),
      setDoc(
        doc(db, "deliveries", "delivery-1"),
        delivery({
          orderDocId: "order-1",
          stockId: "CED-001",
          stockQuantity: 3,
          driverLocation: {
            lat: 51.05,
            lng: -114.07,
            accuracy: 10,
            at: "2026-12-06T12:05:00.000Z",
          },
        }),
      ),
      setDoc(doc(db, "inventory", "CED-001"), {
        name: "Cedar",
        location: "Warehouse",
        quantity: 2,
        minimum: 0,
      }),
    ]);
  });

  const db = user("driver");
  const orderRef = doc(db, "orders", "order-1");
  const deliveryRef = doc(db, "deliveries", "delivery-1");
  const stockRef = doc(db, "inventory", "CED-001");
  await assertSucceeds(getDoc(orderRef));

  await assertSucceeds(
    runTransaction(db, async (transaction) => {
      const deliverySnapshot = await transaction.get(deliveryRef);
      const orderSnapshot = await transaction.get(orderRef);
      const stockSnapshot = await transaction.get(stockRef);
      if (
        !deliverySnapshot.exists() ||
        !orderSnapshot.exists() ||
        !stockSnapshot.exists()
      ) {
        throw new Error("Seed records are missing.");
      }

      const now = "2026-12-06T12:10:00.000Z";
      transaction.update(deliveryRef, {
        status: "Delivered",
        updatedAt: now,
        deliveredAt: now,
        proofPhoto: "data:image/jpeg;base64,AA==",
        proofReceivedBy: "Customer",
        proofNote: "",
        trackingNote: "Delivered and received by Customer.",
        driverLocation: deleteField(),
        stockDeducted: 2,
      });
      transaction.update(orderRef, {
        status: "Delivered",
        updatedAt: now,
        deliveredAt: now,
      });
      transaction.update(stockRef, {
        quantity: 0,
        lastDeliveryId: "delivery-1",
      });
    }),
  );

  await assertFails(
    updateDoc(stockRef, { quantity: 0, lastDeliveryId: "delivery-1" }),
  );
});
