This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Firebase Firestore rules

The app stores user profiles, operational data, and compressed loss-report
photos in Firestore. Before using authentication and workflows, deploy the
Firestore rules to the `cedarshoplms` Firebase project:

```bash
firebase deploy --only firestore:rules --project cedarshoplms
```

Access is restricted by the collection-specific rules: customer records
are owner-scoped, inventory costs are administrator-only, and drivers can
update only permitted delivery fields. Live driver coordinates are limited to
the assigned in-progress delivery. Loss-report photos are resized and
compressed in the browser before being saved directly in their Firestore report
document. Staff roles must be assigned through a trusted Firebase Admin SDK
environment, never from client code.

This app is statically exported, so page guards provide navigation and UI
protection rather than server-side authorization. Firestore rules are the
security boundary for persisted data and must be deployed before using the
workflows.

Existing workspaces use these collections:

- `products`: public catalog names and prices.
- `inventory`: quantities and yard locations, accessible to yard, sales, and
  administrator roles.
- `productCosts`: administrator-only unit costs.
- `orders`, `deliveries`, and `salesQuotes`: customer-owned orders/deliveries
  and staff-authored quotes.
- `yardWorkOrders`, `yardLossReports`, and `yardActivity`: yard operations.
- `weightCalculations`: saved manual measurements and informational weight estimates.
- `system/demoFixturesV1`: one-time demo seed marker.

Administrators and yard staff can receive stock for existing catalog products
or create a new product with its initial inventory from the Admin or Yard
inventory page. New catalog products include a sale price; inventory costs
remain administrator-only.

## Lumber weight calculations

An administrator can set a target moisture percentage for each product on the
Admin dashboard. Floor staff can then open **Yard operations → Weight calculator**,
select that product, and enter a measured weight and current moisture percentage.
Products without a configured target cannot be calculated until an administrator
sets one. Moisture percentages use the dry-weight basis and can exceed 100%.

The calculator estimates dry weight, water weight, and weight at the product's
target moisture. All weights use the selected unit (`kg` or `lb`); display values
are rounded, while saved values retain calculation precision. Use the actual
measured weight for physical handling and transportation.

**Save calculation** stores the inputs, results, unit, product ID, formula
version, staff ID, and server timestamp in Firestore. The target is stored with
each record, so changing a product's target does not change previous records.
These client-generated estimates are informational; authoritative pricing or
inventory decisions require trusted backend validation. Hardware integration,
and report generation are not implemented yet. **Weight history** in the yard
workspace shows the latest 50 saved calculations, including the target used.

## Live delivery tracking

The driver dashboard writes GPS updates to the assigned in-progress delivery.
Customers can open **Track Delivery** in the portal to see the driver's
location, route, and estimated arrival. Address geocoding and route calculation
run in the `updateDeliveryRoute` Firebase callable function so the
OpenRouteService key is never included in the static web or Tauri bundle.

Set the `ORS_API_KEY` Firebase Functions secret before deployment, then deploy
the backend and Firestore rules:

```bash
firebase functions:secrets:set ORS_API_KEY --project cedarshoplms
firebase deploy --only functions,firestore:rules --project cedarshoplms
```

For local development, create the ignored `functions/.secret.local` file with
an `ORS_API_KEY` entry, enable `NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true`, and
run `npm run emulators`. The Functions emulator uses port `5001`.

To run the calculation tests:

```bash
node --test utils/weightCalculation.test.mjs
```

To run Firestore rules tests against an isolated emulator, install a supported
Java runtime and make `java` available on your PATH, then run:

```bash
npm run test:rules
```

The emulator tests use a demo project and do not modify the live database.

## Quote email drafts

Sales staff and administrators can save a quote with an optional customer email.
After saving a quote with an email, **Open email draft** opens a prepared message
in the device's configured email app. Staff must review and send the message
themselves. The sender depends on the email app, and Cedar Shop cannot confirm
whether the message was sent or delivered.

An administrator can explicitly load clearly marked demonstration inventory,
yard records, and route records from the Admin page. The seeder only runs when
all corresponding collections are empty and never creates orders for another
customer. To seed again, remove the demo documents and the
`system/demoFixturesV1` marker from Firestore.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
