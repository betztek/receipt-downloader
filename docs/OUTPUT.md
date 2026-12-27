# Output

One file per receipt, in `Downloads/Receipts/` or the folder the user picked. This is the contract for whatever reads the files.

**Name:** `YYYY-MM-DD Merchant Receipt 123.45.json`, or `Refund` for a negative total. Letters, digits, spaces, `-` and `.` only. A second receipt with the same name gets ` 2`.

**Same receipt, same bytes.** The file holds no download time, so a repeated download has the same checksum. A change to the format changes `schema`.

| Field | Meaning |
|---|---|
| `schema` | `receipt-downloader/1` |
| `store`, `id` | Together the receipt's identity. Costco: the receipt's barcode number |
| `date` | Local date at the store |
| `merchant`, `location`, `store_type` | Store name, warehouse, the store's own receipt type |
| `fulfilment` | `in-store`; later also `shipped`, `pickup`, `digital` |
| `subtotal`, `tax`, `total` | Dollars; negative on a refund |
| `items_check` | `ok`: items + tax = total. `mismatch`: they don't. `na`: no items |
| `items[]` | `sku`, `description`, `quantity`, `amount`; discounts are their own negative lines; `fuel` on gas |
| `payments[]` | `method`, `amount`, `card_last4` (or null) |

Unreadable id, date or amount: no file, an error on screen.
