# Uitgaven

Live: https://uitgaven-one.vercel.app

Snap a receipt or upload an invoice; it lands in the Notion database "Uitgaven" (under Pieter Kleijnstraat 19).

Flow: take a photo (opens the camera on mobile) or pick a file. While you look at the review screen, the file is uploaded to Notion and Claude (Sonnet 5.5) reads description, vendor, date, total, VAT and category. Check or edit, pick the payment method, save.

Vendor, category and payment method are Notion selects: the app lists the existing options live, and anything new (marked "nieuw") becomes a new option in Notion.

"Nog toe te voegen" is a list of expenses you know about but don't have the invoice of yet. They're rows in the same database with the checkbox "Nog toe te voegen" ticked (the column is created on first use) and are left out of the overview. Tap "📎 Factuur" on an item when the invoice arrives: it is read like any other receipt, and saving fills in that same row and unticks it.

"Werfuren" is a second tab that tracks contractors visiting the site. A visit has a contractor, the work done, a date, start and end time and a break. Leave the end time empty when someone arrives: they show up under "Nu op de werf" until you tap "Vertrek". Finished visits are grouped by month, with total hours per month and per contractor.

Under "Aannemers" you see what each contractor is still owed. Tap one to open their ledger: every finished visit adds its hours × the hourly rate, every payment is deducted, and each line shows the balance after it. A payment can be any amount, so you can pay in parts or in advance (the balance then shows as "tegoed"), and takes an optional note. "Bijtelling" adds an amount that isn't hours, such as materials. Tap a line to change it.

The hourly rate is set in the ledger too. Booking a payment fixes the rate of the visits up to then, so a new rate only applies to visits since the last payment. Visits marked as paid before the ledger existed stay settled and don't count towards the balance.

The app adds what it needs to Notion on first use, all in the visits database: the data sources "Aannemers" (Naam, Uurtarief) and "Boekingen" (Notitie, Aannemer, Type, Datum, Bedrag), and the column "Uurtarief" on the visits.

## Setup

1. Create an internal integration at https://www.notion.so/profile/integrations and copy its token.
2. In Notion, open the "Uitgaven" database → `•••` → Connections → add the integration.
3. `cp .env.example .env.local` and fill in the values.
4. For "Werfuren": create a Notion database with these columns, add the integration to it, and put its data source id in `NOTION_VISITS_DATA_SOURCE_ID`. Without it the tab shows a setup note.

   | Column | Type |
   | --- | --- |
   | Omschrijving | Title |
   | Aannemer | Select |
   | Tijd | Date |
   | Pauze (min) | Number |
   | Uren | Number |

5. `pnpm install && pnpm dev`

Deploys to Vercel automatically on every push to `main`.
