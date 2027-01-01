# Output

Two files per receipt with the same name, `.pdf` (to print) and `.json` (to process), in `Downloads/Receipts/` or the folder the user picked. This is the contract for whatever reads the files.

**Name:** `YYYY-MM-DD Merchant Receipt 123.45`, or `Refund` for a negative total. Letters, digits, spaces, `-` and `.` only. A second receipt with the same name gets ` 2`.

**Same receipt, same bytes.** Neither file holds a download time, so a repeated download has the same checksum. A change to the format changes `schema`.

The PDF follows the store's own receipt, barcode included. It also holds what the JSON leaves out on purpose: the membership number, and on gas receipts the authorization and transaction numbers. Don't parse it; its layout can change. The table describes the JSON.

| Field | Meaning |
|---|---|
| `schema` | `receipt-downloader/1` |
| `store`, `id` | Together the receipt's identity. Costco: the receipt's barcode number (23 digits), or the online order number (10 digits) |
| `date`, `time` | Local at the store; `time` is `HH:MM` or null |
| `merchant`, `location`, `address`, `store_type` | Store name, warehouse, its street address, the store's own receipt type |
| `store_reference` | Costco: warehouse, register, transaction and operator, as printed |
| `barcode` | `type` and `text` of the barcode the store shows, or null |
| `fulfilment` | `in-store`, `shipped`, `pickup` (sent to a warehouse) or `digital` (everything by electronic delivery) |
| `ship_to[]` | Online orders only: `name` and `address` (`street, unit, town, ST ZIP`) per destination; never the billing address. Empty for `digital`, no name for `pickup` |
| `subtotal`, `tax`, `total` | Dollars; negative on a refund |
| `items_sold`, `instant_savings` | As the store reports them; savings are already in the item lines |
| `items_check` | `ok`: items + tax = total. `mismatch`: they don't. `na`: no items |
| `items[]` | `sku`, `description`, `quantity`, `amount`, `tax_flag` (as the store prints it), `unit_price` (can differ from `amount`; `amount` counts), `discount_for` (the `sku` a discount belongs to); discounts are their own negative lines, and an online order's shipping and surcharges are lines too, without `sku`; `fuel` on gas |
| `payments[]` | `method`, `amount`, `card_last4` (or null) |

Online orders: `store_type` is `OnlineOrder`, `time` is null (its zone is unknown) and `location` is `Online` or the pickup warehouse. Status, delivery days and tracking are not in the JSON: they change, and the file of an order must not. Costco gives no amount per parcel, while it may charge per parcel.

Unreadable id, date or amount: no file, an error on screen.
