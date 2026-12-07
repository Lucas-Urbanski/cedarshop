# Local Firebase demo data

The seed script fills every collection currently matched in `firestore.rules`
with mock data. It writes only to the Firebase emulators and creates verified
demo accounts in the Auth emulator.

## Start the emulators

Install the Firebase CLI if it is not already available, then run from the
repository root:

```powershell
npm run emulators
```

The configured emulator ports are Firestore `8089` and Auth `9098`. Keep this
terminal running.

In a second terminal, populate the demo data:

```powershell
npm run seed:emulator
```

In a third terminal, point the app to the emulators and start Next.js:

```powershell
$env:NEXT_PUBLIC_USE_FIREBASE_EMULATORS = "true"
npm run dev
```

The app changes its Firebase project ID to `demo-cedarshop` only when that
environment variable is set. The seeder also rejects non-local emulator hosts
and uses the fixed `demo-cedarshop` project ID.

## Demo sign-in accounts

All accounts use the password `CedarDemo!2026`:

| Role | Email |
| --- | --- |
| Administrator | `admin@cedarshop.test` |
| Sales staff | `sales@cedarshop.test` |
| Floor staff | `yard@cedarshop.test` |
| Driver | `driver@cedarshop.test` |
| Customer | `customer@cedarshop.test` |

The seed is repeatable: it reuses those Auth accounts and overwrites only the
fixed demo document IDs. It does not clear other emulator data.

## Seeded collections

The script seeds users, products, inventory, product costs, vendors, yard work
orders, yard loss reports, yard activity, customer orders, deliveries, sales quotes, and an inventory report snapshot. Its
Firestore emulator writes use the emulator's owner bypass; the mock documents
follow the expected data shapes but this does not test client authorization
rules.
