# ECI Spruce to Firestore mapping (guessed)

Status: **unverified**. The client data is still held by the outgoing vendor, so
every source column below is a guess built from how lumber ERPs name things.
The mapping lives in code at `utils/mapping.mjs`; when the real export arrives,
correct the `source` arrays there and re-check the documents against
`firestore.rules`.

`mapRecord(family, row)` in that module turns one export row into the Firestore
documents it would produce, and reports the columns it could not place. It writes
nothing itself.

Confidence: `high` = near-certain, `medium` = plausible and worth checking first,
`guess` = invented, expect to change it.

## Target collections

| Family | Target collection | Status | Document id from |
| --- | --- | --- | --- |
| items | `inventory` | ready | `ItemCode`, `ItemID`, `ItemNo`, `SKU`, `ProductCode` |
| customers | `users` | ready | `Email`, `EmailAddress`, `BillToEmail` |
| vendors | `vendors` | planned | `VendorCode`, `VendorNo`, `SupplierCode`, `VendorID` |
| sales | `salesQuotes` | ready | `InvoiceNumber`, `InvoiceNo`, `DocumentNo`, `OrderNumber` |
| accounts | none yet | planned | `AccountNumber`, `AccountNo`, `GLAccount` |

`ready` means a target collection and rules exist today; it does not mean the
source fields have been verified against ECI Spruce. `planned` means `mapRecord`
keeps that family disabled because its target or source identity/document shape
is not ready for import. No mapping here should be treated as authoritative
until checked against a real export.

## Inventory master (stock, cost, retail price) (`items`)

Target: `inventory` plus `products`, `productCosts` (ready)

| Firestore field | Guessed Spruce column(s) | Confidence | Note |
| --- | --- | --- | --- |
| `name` | `Description`, `ItemDescription`, `LongDescription`, `Name` | high |  |
| `dimensions` | `Dimensions`, `Size`, `NominalSize` | guess |  |
| `quantity` | `OnHand`, `OnHandQty`, `QtyOnHand`, `QuantityOnHand`, `Stock` | high | Must be a whole number or firestore.rules rejects the write. |
| `minimum` | `ReorderPoint`, `MinStock`, `Minimum`, `ReorderLevel` | medium |  |
| `location` | `Location`, `Warehouse`, `YardCode`, `StockLocation` | medium | Mapped onto Outdoor yard / Warehouse / Kiln. |
| `bay` | `BinLocation`, `Bin`, `Bay`, `Rack` | medium |  |
| `productCosts/cost` | `StandardCost`, `AverageCost`, `LastCost`, `UnitCost` | medium |  |
| `products/price` | `RetailPrice`, `SellPrice`, `ListPrice`, `Price1`, `Price` | high |  |
| `species` | `Species`, `SpeciesCode`, `WoodSpecies` | medium |  |
| `grade` | `Grade`, `GradeCode` | medium |  |
| `unit` | `StockingUnit`, `UOM`, `UnitOfMeasure`, `SellUnit` | medium |  |
| `vendorCode` | `VendorCode`, `PrimaryVendor`, `Vendor`, `SupplierCode` | medium |  |
| `weightPerUnitLbs` | `WeightPerUnit`, `LbsPerUnit`, `UnitWeight` | guess | Candidate import field only; confirm units and basis before use. |
| `moisturePercent` | `MoisturePercent`, `MoistureContent`, `MCPercent`, `Moisture` | guess | Candidate import field only; the rule accepts non-negative values and does not assume a 0-100 cap. |
| `dryWeightLbs` | `DryWeight`, `DryWeightLbs`, `KilnDryWeight` | guess | Only present when the export carries a kiln-dry weight. |
| `isGreenStock` | `GreenFlag`, `IsGreen`, `MoistureCode` | guess |  |
| `active` | `ActiveFlag`, `Active`, `Discontinued`, `Status` | medium |  |

The yard UI's estimated-weight profile uses the explicitly entered
`dryWeightPerUnitLbs` and `moisturePercent` fields. The formula assumes moisture
content is stated on an oven-dry basis. The candidate ECI fields above do not
populate `dryWeightPerUnitLbs`; confirm the real export's units and basis first.
Storage locations also have no configured weight capacity, so estimates are
informational and do not claim to enforce safe capacity.

## Accounts receivable / customers (`customers`)

Target: `users` (ready)

User documents are keyed by Firebase Auth uid, not by customer code. A future
import must resolve each account to an Auth UID and create a valid profile;
email alone is not a safe document key.

This is only a field hypothesis: `mapRecord("customers", row)` does not
provision an Auth account or resolve an email to a Firebase Auth UID. Do not
import customer rows directly into `users`.

| Firestore field | Guessed Spruce column(s) | Confidence | Note |
| --- | --- | --- | --- |
| `fullName` | `Name`, `CustomerName`, `BillToName`, `ContactName` | high |  |
| `company` | `Company`, `CompanyName`, `TradeName` | medium |  |
| `email` | `Email`, `EmailAddress`, `BillToEmail` | high |  |
| `phone` | `Phone`, `PhoneNumber`, `BillToPhone` | high |  |
| `shippingAddress.street` | `Address1`, `ShipToAddress1`, `BillToAddress1` | medium |  |
| `shippingAddress.city` | `City`, `ShipToCity`, `BillToCity` | medium |  |
| `shippingAddress.province` | `Province`, `State`, `ShipToProvince` | medium |  |
| `shippingAddress.postalCode` | `PostalCode`, `Zip`, `ZipCode`, `ShipToPostalCode` | medium |  |
| `role` | constant | high |  |

## Vendors / timber suppliers (`vendors`)

Target: `vendors` (collection, rules, and admin directory now exist; ECI import
is still disabled)

The source columns below are guesses only. `mapRecord("vendors", row)` remains
disabled until a real export verifies the source fields and confirms that the
vendor identifier can be used as the app's normalized vendor code.

| Firestore field | Guessed Spruce column(s) | Confidence | Note |
| --- | --- | --- | --- |
| `name` | `Name`, `VendorName`, `SupplierName` | high |  |
| `contactName` | `Contact`, `ContactName`, `BuyerName` | medium |  |
| `email` | `Email`, `EmailAddress`, `OrderEmail` | high |  |
| `phone` | `Phone`, `PhoneNumber` | high |  |
| `address` | `Address1`, `Address` | medium |  |
| `city` | `City` | medium |  |
| `province` | `Province`, `State` | medium |  |
| `postalCode` | `PostalCode`, `Zip`, `ZipCode` | medium |  |
| `terms` | `Terms`, `TermsCode`, `PaymentTerms` | medium |  |
| `leadTimeDays` | `LeadTimeDays`, `LeadTime`, `DaysToDeliver` | guess |  |

The app requires a normalized `code` field that matches the vendor document ID.
The current candidate mapper does not emit that field, so the mapping is
intentionally not enabled for imports.

## Sales history / invoices (`sales`)

Target: `salesQuotes` (collection exists; this mapping is not import-ready)

This candidate is not an import-ready invoice schema. `salesQuotes` requires
authenticated ownership and quote line items; the current mapping only lists
invoice-level totals and cannot produce those required fields. Do not import
historical invoices as quotes. A dedicated invoice collection and a real export
are needed before reverse-engineering this workflow.

| Firestore field | Guessed Spruce column(s) | Confidence | Note |
| --- | --- | --- | --- |
| `customerName` | `CustomerName`, `BillToName`, `Customer` | high |  |
| `subtotal` | `Subtotal`, `NetAmount`, `GoodsAmount` | high |  |
| `discountAmount` | `DiscountAmount`, `Discount` | medium |  |
| `taxableSubtotal` | `TaxableAmount`, `TaxableSubtotal` | medium |  |
| `tax` | `TaxTotal`, `TaxAmount`, `GSTAmount`, `Tax` | high |  |
| `total` | `Total`, `InvoiceTotal`, `DocumentTotal`, `GrossAmount` | high |  |
| `taxRate` | constant | high |  |
| `createdAt` | `InvoiceDate`, `Date`, `DocumentDate` | high |  |

## General ledger accounts (`accounts`)

Target: none yet (planned)

The app has no accounting collection yet, so there is nowhere to import these rows. Mapping kept for the field names only.

| Firestore field | Guessed Spruce column(s) | Confidence | Note |
| --- | --- | --- | --- |
| `name` | `Description`, `AccountDescription`, `AccountName` | high |  |
| `type` | `Type`, `AccountType`, `Category` | medium |  |
| `balance` | `Balance`, `CurrentBalance`, `Amount` | medium |  |
| `asOf` | `AsOfDate`, `BalanceDate`, `PeriodEnd` | guess |  |
