# Uitgaven

Live: https://uitgaven-one.vercel.app

Snap a receipt or upload an invoice; it lands in the Notion database "Uitgaven" (under Pieter Kleijnstraat 19).

Flow: take a photo (opens the camera on mobile) or pick a file. While you look at the review screen, the file is uploaded to Notion and Claude (Sonnet 5.5) reads description, vendor, date, total, VAT and category. Check or edit, pick the payment method, save.

Vendor, category and payment method are Notion selects: the app lists the existing options live, and anything new (marked "nieuw") becomes a new option in Notion.

"Nog toe te voegen" is a list of expenses you know about but don't have the invoice of yet. They're rows in the same database with the checkbox "Nog toe te voegen" ticked (the column is created on first use) and are left out of the overview. Tap "📎 Factuur" on an item when the invoice arrives: it is read like any other receipt, and saving fills in that same row and unticks it.

"Werfuren" is a second tab that tracks contractors visiting the site. A visit has a contractor, the work done, a date, start and end time and a break. Leave the end time empty when someone arrives: they show up under "Nu op de werf" until you tap "Vertrek". Finished visits are grouped by month, with total hours per month and per contractor.

Under "Aannemers" you set each contractor's hourly rate and see which hours are still open and which are paid. Mark a single visit as paid with its "Open" button, or everything that's open with "Betaald" next to the contractor. A paid visit keeps the rate it was paid at, so a new rate only applies to open hours. The app adds what it needs to Notion on first use: a data source "Aannemers" (Naam, Uurtarief) in the visits database, and the columns "Betaald" and "Uurtarief" on the visits.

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
