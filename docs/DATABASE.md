# Database

PostgreSQL 16. Migrations live in `src/Velkora.Workshop.Core/Data/Migrations` (one set for garage
databases, one for the control database) and run automatically at start up.

## Garage database tables

| Table | What it holds |
|---|---|
| profile | One row: garage name, address, phones, default customer share on OA lines |
| users, sessions | Staff logins and their sign in sessions (token stored only as a SHA-256 hash) |
| audit_log | Every change with user, time, before and after. A trigger blocks update and delete |
| counters | Number series for job and estimate numbers |
| customers, vehicles, insurers | Master data. Vehicles are unique by plate (letters and digits only) |
| jobs | Job cards with accident date, claim details, work before approval |
| estimates | Main estimate (number 0) and supplementaries (1, 2 ...) per job |
| estimate_lines | Lines by section with estimate amount |
| revisions | Assessor visits. One open at a time (partial unique index) |
| revision_decisions, revision_groups | The assessor's decision per line, and group amounts |
| panel_marks | Car diagram panels on the work order |

## Guards in the database

- Check constraints: amounts not negative, quantity above zero, insurance jobs need an insurer, one profile row.
- Triggers: audit rows can't change; a locked revision, its decisions and groups can't change;
  an estimate line that has been through the assessor can't change or be deleted.
- Foreign keys use restrict, except decisions and groups which go with their (unlocked) revision.

## Adding a migration

```bash
dotnet ef migrations add <Name> -p src/Velkora.Workshop.Core -s src/Velkora.Workshop.Api -c WorkshopDb -o Data/Migrations/Workshop
```

Before deploying a migration: back up every garage database, test the migration on a copy of a real
database, and check it on a large table if it adds an index.

## Purchasing and ledger (0.5.0)

- `suppliers`, `part_quotes` (one price per part line and shop), `part_purchases` (assessor's price check and the bill line a part was bought on).
- `supplier_bills` with `ux_bill_once_per_supplier` on (supplier, bill number without spaces or dashes) for bills that are not cancelled. `paid` can never pass `total` (check constraint).
- `supplier_payments`; paying locks the bill row (`FOR UPDATE`) and checks the version the user saw.
- `accounts` (chart, seeded), `journal_entries` and `journal_lines`. Lines are debit or credit, never both. Triggers refuse updates and deletes, and a deferred trigger refuses an entry whose debits and credits differ at commit.

## Money (0.7.0)

- `invoices`: one insurer invoice and one customer bill per job at most (unique on job and kind). `received + deducted + credited` can never pass `total` (check constraint). Numbers come from gapless yearly counters (`INV`, `CB`). `invoice_lines` keep the text and amount as invoiced, so later estimate changes don't alter an issued invoice.
- `receipts`: cash, cheque, bank or card, with cheque number, bank, date and state (in hand, deposited, returned). Advances are receipts with no invoice until the customer bill is made. Every change checks the version the user saw.
- `insurer_deductions` and `credit_notes` reduce what is owed and post to the ledger. Invoices are never edited.
- `expenses`: daily expenses with a category, worker payments (set against `worker_earnings`, oldest first, never more than owed) and salaries, paid from cash or bank.
- Owner's money in or out and cash banked or drawn are journal entries with source `cash_move`. A move takes an advisory lock and can't take cash or bank below zero.

## Bills, painting and salvage (1.5.0)

- `estimate_lines` carry a row version (`xmin`). Adding, changing or removing a line locks its estimate (`FOR UPDATE`), and a change must name the version the user saw.
- `labour_lines` gain `claim_estimate_id` (the claim the labour is billed with, empty for the customer's bill) and `employee_id` (the person paid, empty for the section's team).
- `paint_panel_counts`: the panels a paint line counts for the painter when it is not the usual (one, or half for a touch-up). Halves from 0 to 10 (check constraint). Removed with its line.
- `jobs.paint_rate_per_panel` (empty for the garage's rate) and `garage_profile.paint_rate_per_panel` (2,500).
- `salvage_items`: old parts kept after a repair, in stock, sold or scrapped. A sold part must have a price above zero and how it was paid; a part in stock has no closing date (check constraints). Selling and scrapping lock the row and check its version.
- Account 4300, Salvage parts sold. A sale posts Cash or Bank against it with no job.

## Repaints (1.6.0)

- `repaint_sheets`: one per repaint job. When it was entered and by whom, the material cost, and the amount the painters bear once decided (from 0 to the material cost, check constraint). The quantities themselves are the job's stock movements, so stock and the sheet can't disagree.
- `worker_deductions`: what one painter bears for one repaint (unique per repaint and painter), and how much has come off his pay. Recovered can't exceed the amount (check constraint). Taking it off marks his unpaid earnings as paid and posts Wages owed against Job and panel pay on the repaint.
- `garage_logo` allows slot 5, the parts dealer's logo for quotations.

