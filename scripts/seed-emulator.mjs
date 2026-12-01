const projectId = "demo-cedarshop";
const demoPassword = "CedarDemo!2026";
const apiKey = "demo-api-key";

function getLocalEmulatorUrl(environmentName, defaultValue) {
  const host = process.env[environmentName] ?? defaultValue;
  if (!/^(localhost|127\.0\.0\.1):\d{1,5}$/.test(host)) {
    throw new Error(
      `${environmentName} must be a local emulator host in host:port form.`,
    );
  }

  const port = Number(host.slice(host.lastIndexOf(":") + 1));
  if (port < 1 || port > 65535) {
    throw new Error(`${environmentName} must use a valid TCP port.`);
  }

  return `http://${host}`;
}

const firestoreEmulatorUrl = getLocalEmulatorUrl(
  "FIRESTORE_EMULATOR_HOST",
  "127.0.0.1:8089",
);
const authEmulatorUrl = getLocalEmulatorUrl(
  "FIREBASE_AUTH_EMULATOR_HOST",
  "127.0.0.1:9098",
);

async function responseJson(response) {
  const body = await response.text();
  if (!body) return {};

  try {
    return JSON.parse(body);
  } catch {
    return { message: body };
  }
}

async function authRequest(action, data) {
  const response = await fetch(
    `${authEmulatorUrl}/identitytoolkit.googleapis.com/v1/${action}?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    },
  );
  const result = await responseJson(response);

  if (!response.ok) {
    const message = result.error?.message ?? result.message ?? response.statusText;
    const error = new Error(message);
    error.code = message;
    throw error;
  }

  return result;
}

async function createVerifiedDemoUser(user) {
  let account;
  try {
    account = await authRequest("accounts:signUp", {
      email: user.email,
      password: demoPassword,
      returnSecureToken: true,
    });
  } catch (error) {
    if (error.code !== "EMAIL_EXISTS") throw error;
    account = await authRequest("accounts:signInWithPassword", {
      email: user.email,
      password: demoPassword,
      returnSecureToken: true,
    });
  }

  const verifiedAccount = await authRequest("accounts:update", {
    idToken: account.idToken,
    displayName: user.fullName,
    emailVerified: true,
    returnSecureToken: true,
  });

  return {
    ...user,
    uid: verifiedAccount.localId ?? account.localId,
    createdAt: new Date(),
  };
}

function toFirestoreValue(value) {
  if (value instanceof Date) {
    return { timestampValue: value.toISOString() };
  }
  if (value === null) return { nullValue: null };
  if (typeof value === "string") return { stringValue: value };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") {
    return Number.isInteger(value)
      ? { integerValue: String(value) }
      : { doubleValue: value };
  }
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map(toFirestoreValue) } };
  }
  if (typeof value === "object") {
    return {
      mapValue: {
        fields: Object.fromEntries(
          Object.entries(value)
            .filter(([, child]) => child !== undefined)
            .map(([key, child]) => [key, toFirestoreValue(child)]),
        ),
      },
    };
  }

  throw new Error(`Unsupported Firestore seed value: ${String(value)}`);
}

async function writeDocument(collection, id, data) {
  const path = `${collection}/${encodeURIComponent(id)}`;
  const response = await fetch(
    `${firestoreEmulatorUrl}/v1/projects/${projectId}/databases/(default)/documents/${path}`,
    {
      method: "PATCH",
      headers: {
        Authorization: "Bearer owner",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        fields: Object.fromEntries(
          Object.entries(data)
            .filter(([, value]) => value !== undefined)
            .map(([key, value]) => [key, toFirestoreValue(value)]),
        ),
      }),
    },
  );
  const result = await responseJson(response);

  if (!response.ok) {
    throw new Error(
      `Could not seed ${collection}/${id}: ${
        result.error?.message ?? result.message ?? response.statusText
      }`,
    );
  }
}

function dayFromNow(offset) {
  const day = new Date();
  day.setDate(day.getDate() + offset);
  return day.toISOString().slice(0, 10);
}

const demoUsers = [
  {
    key: "admin",
    email: "admin@cedarshop.test",
    fullName: "Demo Administrator",
    role: "administrator",
    phone: "403-555-0101",
  },
  {
    key: "sales",
    email: "sales@cedarshop.test",
    fullName: "Demo Sales",
    role: "salesstaff",
    phone: "403-555-0102",
  },
  {
    key: "yard",
    email: "yard@cedarshop.test",
    fullName: "Demo Yard Staff",
    role: "floorstaff",
    phone: "403-555-0103",
  },
  {
    key: "driver",
    email: "driver@cedarshop.test",
    fullName: "Demo Driver",
    role: "driver",
    phone: "403-555-0104",
  },
  {
    key: "customer",
    email: "customer@cedarshop.test",
    fullName: "Demo Customer",
    role: "customer",
    phone: "403-555-0105",
  },
];

const users = await Promise.all(demoUsers.map(createVerifiedDemoUser));
const usersByKey = Object.fromEntries(users.map((user) => [user.key, user]));
const today = dayFromNow(0);
const timestamp = new Date();

const seededDocuments = [
  ...users.map((user) => ({
    collection: "users",
    id: user.uid,
    data: {
      uid: user.uid,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      authorized: true,
      createdAt: user.createdAt,
      phone: user.phone,
      company: user.key === "customer" ? "Demo Construction Co." : "",
      shippingAddress: {
        street: user.key === "customer" ? "123 Example Trail" : "",
        city: "Calgary",
        province: "Alberta",
        postalCode: user.key === "customer" ? "T2P 0A1" : "",
      },
    },
  })),
  {
    collection: "products",
    id: "SPRUCE-2X4-8FT",
    data: {
      sku: "SPRUCE-2X4-8FT",
      name: "Spruce 2 × 4 × 8 ft",
      price: 8.5,
      species: "Spruce",
      dimensions: "2 × 4 · 8 ft",
      unit: "pieces",
      grade: "Construction",
      vendorCode: "PRAIRIE-LUMBER",
      active: true,
    },
  },
  {
    collection: "products",
    id: "CEDAR-1X6-8FT",
    data: {
      sku: "CEDAR-1X6-8FT",
      name: "Cedar 1 × 6 × 8 ft",
      price: 18.75,
      species: "Cedar",
      dimensions: "1 × 6 · 8 ft",
      unit: "pieces",
      grade: "Select",
      vendorCode: "NORTH-WOOD",
      active: true,
    },
  },
  {
    collection: "products",
    id: "PINE-2X6-10FT",
    data: {
      sku: "PINE-2X6-10FT",
      name: "Pine 2 × 6 × 10 ft",
      price: 15.25,
      species: "Pine",
      dimensions: "2 × 6 · 10 ft",
      unit: "pieces",
      grade: "Standard",
      vendorCode: "PRAIRIE-LUMBER",
      active: true,
    },
  },
  {
    collection: "inventory",
    id: "SPRUCE-2X4-8FT",
    data: {
      sku: "SPRUCE-2X4-8FT",
      name: "Spruce 2 × 4 × 8 ft",
      dimensions: "2 × 4 · 8 ft",
      location: "Outdoor yard",
      bay: "A-01",
      quantity: 240,
      minimum: 40,
      species: "Spruce",
      grade: "Construction",
      unit: "pieces",
      vendorCode: "PRAIRIE-LUMBER",
      dryWeightPerUnitLbs: 8.2,
      moisturePercent: 19,
      isGreenStock: true,
      active: true,
    },
  },
  {
    collection: "inventory",
    id: "CEDAR-1X6-8FT",
    data: {
      sku: "CEDAR-1X6-8FT",
      name: "Cedar 1 × 6 × 8 ft",
      dimensions: "1 × 6 · 8 ft",
      location: "Warehouse",
      bay: "B-04",
      quantity: 68,
      minimum: 20,
      species: "Cedar",
      grade: "Select",
      unit: "pieces",
      vendorCode: "NORTH-WOOD",
      dryWeightPerUnitLbs: 4.1,
      moisturePercent: 12,
      isGreenStock: false,
      active: true,
    },
  },
  {
    collection: "inventory",
    id: "PINE-2X6-10FT",
    data: {
      sku: "PINE-2X6-10FT",
      name: "Pine 2 × 6 × 10 ft",
      dimensions: "2 × 6 · 10 ft",
      location: "Kiln",
      bay: "K-02",
      quantity: 16,
      minimum: 24,
      species: "Pine",
      grade: "Standard",
      unit: "pieces",
      vendorCode: "PRAIRIE-LUMBER",
      dryWeightPerUnitLbs: 11.6,
      moisturePercent: 8,
      isGreenStock: false,
      active: true,
    },
  },
  {
    collection: "productCosts",
    id: "SPRUCE-2X4-8FT",
    data: { cost: 5.1 },
  },
  {
    collection: "productCosts",
    id: "CEDAR-1X6-8FT",
    data: { cost: 12.25 },
  },
  {
    collection: "productCosts",
    id: "PINE-2X6-10FT",
    data: { cost: 9.4 },
  },
  {
    collection: "vendors",
    id: "PRAIRIE-LUMBER",
    data: {
      code: "PRAIRIE-LUMBER",
      name: "Prairie Lumber Supply (Demo)",
      contactName: "Morgan Lee",
      email: "orders@prairie-lumber.example.test",
      phone: "403-555-0201",
      address: "100 Sample Road",
      city: "Calgary",
      province: "Alberta",
      postalCode: "T2P 0A1",
      terms: "Net 30",
      leadTimeDays: 5,
    },
  },
  {
    collection: "vendors",
    id: "NORTH-WOOD",
    data: {
      code: "NORTH-WOOD",
      name: "North Wood Products (Demo)",
      contactName: "Riley Chen",
      email: "sales@north-wood.example.test",
      phone: "403-555-0202",
      address: "200 Sample Avenue",
      city: "Calgary",
      province: "Alberta",
      postalCode: "T2P 0B2",
      terms: "Prepaid",
      leadTimeDays: 8,
    },
  },
  {
    collection: "yardWorkOrders",
    id: "demo-work-order-1",
    data: {
      title: "Cut spruce to project lengths",
      stockId: "SPRUCE-2X4-8FT",
      quantity: 24,
      cutLength: 6,
      dropCut: 0.125,
      due: dayFromNow(2),
      priority: "High",
      status: "Queued",
      notes: "Demo work order for the customer pickup.",
      createdBy: usersByKey.yard.uid,
      updatedAt: timestamp.toISOString(),
    },
  },
  {
    collection: "yardWorkOrders",
    id: "demo-work-order-2",
    data: {
      title: "Prepare cedar trim bundle",
      stockId: "CEDAR-1X6-8FT",
      quantity: 12,
      cutLength: 8,
      dropCut: 0,
      due: dayFromNow(4),
      priority: "Normal",
      status: "In progress",
      notes: "Demo order in progress.",
      createdBy: usersByKey.yard.uid,
      updatedAt: timestamp.toISOString(),
    },
  },
  {
    collection: "yardLossReports",
    id: "demo-loss-pending",
    data: {
      stockId: "SPRUCE-2X4-8FT",
      quantity: 2,
      reason: "Yard damage",
      notes: "Two pieces damaged during unloading (demo report).",
      photo: "",
      created: timestamp.toISOString(),
      status: "Pending review",
      createdBy: usersByKey.yard.uid,
    },
  },
  {
    collection: "yardLossReports",
    id: "demo-loss-approved",
    data: {
      stockId: "PINE-2X6-10FT",
      quantity: 1,
      reason: "Transport damage",
      notes: "One piece split in transit (demo report).",
      photo: "",
      created: timestamp.toISOString(),
      status: "Approved",
      createdBy: usersByKey.yard.uid,
      reviewedBy: usersByKey.admin.uid,
      reviewedAt: timestamp,
    },
  },
  {
    collection: "yardActivity",
    id: "demo-yard-activity-1",
    data: {
      text: "Demo stock count completed for the outdoor yard.",
      at: timestamp.toISOString(),
      createdBy: usersByKey.yard.uid,
    },
  },
  {
    collection: "yardActivity",
    id: "demo-yard-activity-2",
    data: {
      text: "Demo cedar bundle moved to warehouse bay B-04.",
      at: new Date(timestamp.getTime() - 60 * 60 * 1000).toISOString(),
      createdBy: usersByKey.yard.uid,
    },
  },
  {
    collection: "orders",
    id: "demo-order-1001",
    data: {
      customerUid: usersByKey.customer.uid,
      date: today,
      items: "Spruce 2 × 4 × 8 ft (12 pieces)",
      quantity: 12,
      unit: "pieces",
      total: 0,
      status: "Pending",
      productType: "Spruce",
      dimensions: "2 × 4 × 8 ft",
      deliveryDate: dayFromNow(2),
      deliveryAddress: "123 Example Trail, Calgary, Alberta",
      notes: "Demo delivery order.",
      createdAt: timestamp.toISOString(),
      deliveryId: "demo-delivery-1001",
    },
  },
  {
    collection: "orders",
    id: "demo-order-1002",
    data: {
      customerUid: usersByKey.customer.uid,
      date: today,
      items: "Cedar 1 × 6 × 8 ft (6 pieces)",
      quantity: 6,
      unit: "pieces",
      total: 0,
      status: "Pending",
      productType: "Cedar",
      dimensions: "1 × 6 × 8 ft",
      deliveryDate: dayFromNow(5),
      deliveryAddress: "123 Example Trail, Calgary, Alberta",
      notes: "Second demo order, not yet scheduled.",
      createdAt: timestamp.toISOString(),
    },
  },
  {
    collection: "deliveries",
    id: "demo-delivery-1001",
    data: {
      orderId: "CS-1001",
      orderDocId: "demo-order-1001",
      customer: "Demo Customer",
      phone: "403-555-0105",
      address: "123 Example Trail",
      city: "Calgary",
      scheduledTime: "10:00 AM",
      status: "Ready",
      items: [{ name: "Spruce 2 × 4 × 8 ft", quantity: 12, unit: "pieces" }],
      customerUid: usersByKey.customer.uid,
      driverUid: usersByKey.driver.uid,
      driverName: "Demo Driver",
      deliveryDate: dayFromNow(2),
      itemsSummary: "12 pieces · Spruce 2 × 4 × 8 ft",
      trackingNote: "Demo delivery awaiting dispatch.",
      createdAt: timestamp.toISOString(),
      updatedAt: timestamp.toISOString(),
      isDemo: false,
    },
  },
  {
    collection: "salesQuotes",
    id: "demo-quote-1001",
    data: {
      customerName: "Demo Customer",
      customerEmail: "customer@cedarshop.test",
      createdBy: usersByKey.sales.uid,
      createdAt: timestamp.toISOString(),
      items: [
        {
          sku: "SPRUCE-2X4-8FT",
          name: "Spruce 2 × 4 × 8 ft",
          unitPrice: 8.5,
          quantity: 12,
          lineTotal: 96.9,
          tax: 4.85,
        },
      ],
      subtotal: 102,
      discountPercent: 5,
      discountAmount: 5.1,
      taxableSubtotal: 96.9,
      taxRate: 0.05,
      tax: 4.85,
      total: 101.75,
    },
  },
  {
    collection: "reports",
    id: "demo-inventory-snapshot",
    data: {
      category: "inventory",
      title: "Inventory and valuation",
      filename: "cedarshop-inventory.csv",
      headers: ["SKU", "Product", "Quantity"],
      rows: [
        {
          SKU: "SPRUCE-2X4-8FT",
          Product: "Spruce 2 × 4 × 8 ft",
          Quantity: 24,
        },
      ],
      recordCount: 1,
      createdAt: timestamp.toISOString(),
      createdBy: usersByKey.admin.uid,
    },
  },
];

for (const document of seededDocuments) {
  await writeDocument(document.collection, document.id, document.data);
}

const seededCollections = new Set(
  seededDocuments.map((document) => document.collection),
);
console.log(
  `Seeded ${seededDocuments.length} Firestore documents across ${seededCollections.size} collections in ${projectId}.`,
);
console.log(`Demo password for all accounts: ${demoPassword}`);
for (const user of users) {
  console.log(`  ${user.role.padEnd(14)} ${user.email}`);
}
