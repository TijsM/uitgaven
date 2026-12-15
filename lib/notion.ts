import { Client, isFullPage, type PageObjectResponse } from "@notionhq/client";
import { visitHours, type EntryType, type LedgerEntry } from "@/lib/visits";

export const notion = new Client({ auth: process.env.NOTION_TOKEN });

const dataSourceId = () => process.env.NOTION_DATA_SOURCE_ID!;

// Existing options of a select property, read live so options added in Notion show up too.
export async function selectOptions(property: string): Promise<string[]> {
  const ds = await notion.dataSources.retrieve({ data_source_id: dataSourceId() });
  const prop = ds.properties[property];
  return prop?.type === "select" ? prop.select.options.map((o) => o.name) : [];
}

export type ExpenseRow = {
  id: string;
  url: string;
  description: string;
  vendor: string | null;
  date: string | null;
  amount: number | null;
  category: string | null;
  paymentMethod: string | null;
};

type Prop = PageObjectResponse["properties"][string];
const plain = (p?: Prop) =>
  p?.type === "title" ? p.title.map((t) => t.plain_text).join("") : p?.type === "rich_text" ? p.rich_text.map((t) => t.plain_text).join("") : "";
const select = (p?: Prop) => (p?.type === "select" ? (p.select?.name ?? null) : null);

// Checkbox marking a row as "still to add": an expense we know about but don't have the invoice of yet.
// Those rows are kept out of the expense overview until the invoice is attached.
const TODO = "Nog toe te voegen";

export type TodoRow = {
  id: string;
  url: string;
  description: string;
  vendor: string | null;
  amount: number | null;
  notes: string | null;
};

const toRow = (page: PageObjectResponse) => {
  const p = page.properties;
  return {
    id: page.id,
    url: page.url,
    description: plain(p.Omschrijving),
    vendor: select(p.Leverancier),
    date: p.Datum?.type === "date" ? (p.Datum.date?.start ?? null) : null,
    amount: p.Bedrag?.type === "number" ? p.Bedrag.number : null,
    category: select(p.Categorie),
    paymentMethod: select(p.Betaalmethode),
    notes: plain(p.Notities) || null,
  };
};

// Latest expenses (newest date first), the items still to add, and a link to the database itself.
export async function listExpenses(): Promise<{ expenses: ExpenseRow[]; todos: TodoRow[]; databaseUrl: string | null }> {
  const ds = await notion.dataSources.retrieve({ data_source_id: dataSourceId() });
  const hasTodo = ds.properties[TODO]?.type === "checkbox";

  const [res, todoRes] = await Promise.all([
    notion.dataSources.query({
      data_source_id: dataSourceId(),
      ...(hasTodo && { filter: { property: TODO, checkbox: { equals: false } } }),
      sorts: [
        { property: "Datum", direction: "descending" },
        { timestamp: "created_time", direction: "descending" },
      ],
      page_size: 50,
    }),
    hasTodo
      ? notion.dataSources.query({
          data_source_id: dataSourceId(),
          filter: { property: TODO, checkbox: { equals: true } },
          sorts: [{ timestamp: "created_time", direction: "ascending" }],
          page_size: 100,
        })
      : null,
  ]);

  const expenses = res.results.filter(isFullPage).map((page) => {
    const { notes, ...row } = toRow(page);
    return row;
  });
  const todos = (todoRes?.results ?? [])
    .filter(isFullPage)
    .map(toRow)
    .map(({ id, url, description, vendor, amount, notes }) => ({ id, url, description, vendor, amount, notes }));

  return { expenses, todos, databaseUrl: databaseUrl(ds) };
}

const databaseUrl = (ds: Awaited<ReturnType<typeof notion.dataSources.retrieve>>) =>
  "parent" in ds && ds.parent.type === "database_id" ? `https://www.notion.so/${ds.parent.database_id.replace(/-/g, "")}` : null;

// Adds the checkbox to the database the first time an item is put on the list.
async function ensureTodoProperty() {
  const ds = await notion.dataSources.retrieve({ data_source_id: dataSourceId() });
  if (ds.properties[TODO]?.type === "checkbox") return;
  await notion.dataSources.update({ data_source_id: dataSourceId(), properties: { [TODO]: { checkbox: {} } } });
}

export async function createTodo(t: { description: string; vendor?: string | null; amount?: number | null }) {
  await ensureTodoProperty();
  await notion.pages.create({
    parent: { type: "data_source_id", data_source_id: dataSourceId() },
    properties: {
      Omschrijving: { title: text(t.description) },
      ...(t.vendor && { Leverancier: { select: { name: t.vendor.slice(0, 100) } } }),
      ...(t.amount != null && { Bedrag: { number: t.amount } }),
      [TODO]: { checkbox: true },
    },
  });
}

export async function deleteTodo(id: string) {
  await notion.pages.update({ page_id: id, in_trash: true });
}

export async function uploadFile(file: Blob, filename: string): Promise<string> {
  const upload = await notion.fileUploads.create({
    mode: "single_part",
    filename,
    content_type: file.type,
  });
  await notion.fileUploads.send({ file_upload_id: upload.id, file: { filename, data: file } });
  return upload.id;
}

const text = (content: string) => [{ text: { content: content.slice(0, 2000) } }];

export type Expense = {
  description: string;
  vendor?: string | null;
  date?: string | null;
  amount?: number | null;
  vat?: number | null;
  category?: string | null;
  notes?: string | null;
  paidBy?: string | null;
  paymentMethod?: string | null;
  fileUploadId?: string | null;
  filename: string;
  // Set when this expense fills in an item from the "nog toe te voegen" list: that row is completed instead.
  todoId?: string | null;
};

// Select values that don't exist yet are created by Notion automatically.
export async function createExpense(e: Expense) {
  const properties = {
    Omschrijving: { title: text(e.description) },
    ...(e.vendor && { Leverancier: { select: { name: e.vendor.slice(0, 100) } } }),
    ...(e.date && { Datum: { date: { start: e.date } } }),
    ...(e.amount != null && { Bedrag: { number: e.amount } }),
    ...(e.vat != null && { BTW: { number: e.vat } }),
    ...(e.category && { Categorie: { select: { name: e.category } } }),
    ...(e.notes && { Notities: { rich_text: text(e.notes) } }),
    ...(e.paidBy && { "Betaald door": { select: { name: e.paidBy } } }),
    ...(e.paymentMethod && { Betaalmethode: { select: { name: e.paymentMethod } } }),
    ...(e.fileUploadId && {
      Bon: { files: [{ type: "file_upload" as const, file_upload: { id: e.fileUploadId }, name: e.filename }] },
    }),
  };
  if (e.todoId) {
    await notion.pages.update({ page_id: e.todoId, properties: { ...properties, [TODO]: { checkbox: false } } });
  } else {
    await notion.pages.create({ parent: { type: "data_source_id", data_source_id: dataSourceId() }, properties });
  }
}

// Contractor visits to the site live in their own database, see the README for its columns.
const visitsSourceId = () => process.env.NOTION_VISITS_DATA_SOURCE_ID;

export type VisitRow = {
  id: string;
  url: string;
  contractor: string;
  work: string;
  start: string;
  end: string | null; // null while the contractor is still on site
  pause: number;
  hours: number | null;
  paid: boolean; // settled in full before the ledger existed, so it doesn't count towards the balance
  rate: number | null; // hourly rate fixed by a payment, null while the contractor's current rate applies
};

export type Visit = {
  id?: string | null;
  contractor: string;
  work?: string | null;
  start: string;
  end?: string | null;
  pause?: number | null;
};

// PAID was set per visit before the ledger existed and is only read now.
// RATE is added to the visits database the first time a payment fixes the rate of earlier visits.
const PAID = "Betaald";
const RATE = "Uurtarief";

const toVisit = (page: PageObjectResponse): VisitRow | null => {
  const p = page.properties;
  const when = p.Tijd?.type === "date" ? p.Tijd.date : null;
  if (!when) return null;
  const contractor = select(p.Aannemer) ?? "";
  const work = plain(p.Omschrijving);
  return {
    id: page.id,
    url: page.url,
    contractor,
    // The title falls back to the contractor's name when no work was noted down
    work: work === contractor ? "" : work,
    start: when.start,
    end: when.end,
    pause: p["Pauze (min)"]?.type === "number" ? (p["Pauze (min)"].number ?? 0) : 0,
    hours: p.Uren?.type === "number" ? p.Uren.number : null,
    paid: p[PAID]?.type === "checkbox" && p[PAID].checkbox,
    rate: p[RATE]?.type === "number" ? p[RATE].number : null,
  };
};

// Current hourly rates live in a second data source, "Aannemers", inside the visits database.
// It is created the first time a rate is set.
const CONTRACTORS = "Aannemers";
// Payments and manual additions live in a third one, created with the first entry.
const LEDGER = "Boekingen";

async function visitsDatabase() {
  const id = visitsSourceId();
  if (!id) throw new Error("NOTION_VISITS_DATA_SOURCE_ID is not set");
  const ds = await notion.dataSources.retrieve({ data_source_id: id });
  if (!("parent" in ds) || ds.parent.type !== "database_id") throw new Error("Visits data source has no database");
  const databaseId = ds.parent.database_id;
  const db = await notion.databases.retrieve({ database_id: databaseId });
  const sources = "data_sources" in db ? db.data_sources : [];
  const sourceId = (name: string) => sources.find((s) => s.name === name)?.id ?? null;
  return { ds, databaseId, contractorsId: sourceId(CONTRACTORS), ledgerId: sourceId(LEDGER) };
}

// Reads every page of results, so totals and balances are always complete.
async function queryAll(id: string, sortBy: string) {
  const pages: PageObjectResponse[] = [];
  let cursor: string | undefined;
  do {
    const res = await notion.dataSources.query({
      data_source_id: id,
      sorts: [{ property: sortBy, direction: "descending" }],
      page_size: 100,
      start_cursor: cursor,
    });
    pages.push(...res.results.filter(isFullPage));
    cursor = res.has_more ? (res.next_cursor ?? undefined) : undefined;
  } while (cursor);
  return pages;
}

async function listRates(contractorsId: string | null) {
  if (!contractorsId) return [];
  const res = await notion.dataSources.query({ data_source_id: contractorsId, page_size: 100 });
  return res.results.filter(isFullPage).map((page) => {
    const rate = page.properties[RATE];
    return { id: page.id, name: plain(page.properties.Naam), rate: rate?.type === "number" ? rate.number : null };
  });
}

// Notion doesn't allow commas in select options
const contractorName = (name: string) => name.replace(/,/g, " ").trim().slice(0, 100);

export async function saveRate(contractor: string, rate: number | null) {
  const name = contractorName(contractor);
  const { databaseId, contractorsId } = await visitsDatabase();
  const existing = (await listRates(contractorsId)).find((r) => r.name === name);
  if (existing) {
    await notion.pages.update({ page_id: existing.id, properties: { [RATE]: { number: rate } } });
    return;
  }
  const sourceId =
    contractorsId ??
    (
      await notion.dataSources.create({
        parent: { type: "database_id", database_id: databaseId },
        title: text(CONTRACTORS),
        properties: { Naam: { title: {} }, [RATE]: { number: { format: "euro" } } },
      })
    ).id;
  await notion.pages.create({
    parent: { type: "data_source_id", data_source_id: sourceId },
    properties: { Naam: { title: text(name) }, [RATE]: { number: rate } },
  });
}

const toEntry = (page: PageObjectResponse): LedgerEntry | null => {
  const p = page.properties;
  const contractor = select(p.Aannemer);
  const date = p.Datum?.type === "date" ? p.Datum.date?.start : null;
  const amount = p.Bedrag?.type === "number" ? p.Bedrag.number : null;
  const type = select(p.Type);
  if (!contractor || !date || amount == null || (type !== "Betaling" && type !== "Bijtelling")) return null;
  return { id: page.id, contractor, type, date: date.slice(0, 10), amount, note: plain(p.Notitie) };
};

export type NewEntry = {
  id?: string | null;
  contractor: string;
  type: EntryType;
  date: string;
  amount: number;
  note?: string | null;
};

// Books a payment (lowers what the contractor is owed) or an addition (raises it), or updates one when an id is given.
export async function saveEntry(e: NewEntry) {
  const contractor = contractorName(e.contractor);
  const properties = {
    Notitie: { title: text(e.note?.trim() ?? "") },
    Aannemer: { select: { name: contractor } },
    Type: { select: { name: e.type } },
    Datum: { date: { start: e.date } },
    Bedrag: { number: e.amount },
  };
  if (e.id) {
    await notion.pages.update({ page_id: e.id, properties });
    return;
  }

  if (e.type === "Betaling") await fixRates(contractor);
  const { databaseId, ledgerId } = await visitsDatabase();
  const sourceId =
    ledgerId ??
    (
      await notion.dataSources.create({
        parent: { type: "database_id", database_id: databaseId },
        title: text(LEDGER),
        properties: {
          Notitie: { title: {} },
          Aannemer: { select: {} },
          Type: { select: { options: [{ name: "Betaling" }, { name: "Bijtelling" }] } },
          Datum: { date: {} },
          Bedrag: { number: { format: "euro" } },
        },
      })
    ).id;
  await notion.pages.create({ parent: { type: "data_source_id", data_source_id: sourceId }, properties });
}

// Writes the current rate onto the finished visits that don't have one yet, so that changing the
// rate after a payment doesn't change what was already owed at that moment.
async function fixRates(contractor: string) {
  const { visits, rates } = await listVisits();
  const rate = rates[contractor];
  const loose = visits.filter((v) => v.contractor === contractor && v.end && !v.paid && v.rate == null);
  if (rate == null || !loose.length) return;

  await notion.dataSources.update({
    data_source_id: visitsSourceId()!,
    properties: { [RATE]: { number: { format: "euro" } } },
  });
  // One by one: Notion allows about three requests per second
  for (const v of loose) await notion.pages.update({ page_id: v.id, properties: { [RATE]: { number: rate } } });
}

export async function deleteEntry(id: string) {
  await notion.pages.update({ page_id: id, in_trash: true });
}

// All visits, newest first, with everything needed to work out what each contractor is owed.
export async function listVisits() {
  const id = visitsSourceId();
  if (!id) {
    return {
      configured: false,
      visits: [] as VisitRow[],
      contractors: [] as string[],
      rates: {} as Record<string, number>,
      entries: [] as LedgerEntry[],
      databaseUrl: null,
    };
  }

  const { ds, contractorsId, ledgerId } = await visitsDatabase();
  const [contractorRates, pages, entryPages] = await Promise.all([
    listRates(contractorsId),
    queryAll(id, "Tijd"),
    ledgerId ? queryAll(ledgerId, "Datum") : [],
  ]);

  const rates: Record<string, number> = {};
  for (const r of contractorRates) if (r.rate != null) rates[r.name] = r.rate;

  const prop = ds.properties.Aannemer;
  return {
    configured: true,
    visits: pages.map(toVisit).filter((v) => v !== null),
    contractors: prop?.type === "select" ? prop.select.options.map((o) => o.name) : [],
    rates,
    entries: entryPages.map(toEntry).filter((e) => e !== null),
    databaseUrl: databaseUrl(ds),
  };
}

export async function saveVisit(v: Visit) {
  const id = visitsSourceId();
  if (!id) throw new Error("NOTION_VISITS_DATA_SOURCE_ID is not set");

  const pause = Math.max(0, Number(v.pause) || 0);
  const contractor = contractorName(v.contractor);
  const properties = {
    Omschrijving: { title: text(v.work?.trim() || contractor) },
    Aannemer: { select: { name: contractor } },
    Tijd: { date: { start: v.start, end: v.end || null } },
    "Pauze (min)": { number: pause },
    Uren: { number: v.end ? visitHours(v.start, v.end, pause) : null },
  };
  if (v.id) {
    // A fixed rate belongs to the contractor it was agreed with
    const page = await notion.pages.retrieve({ page_id: v.id });
    const before = isFullPage(page) ? toVisit(page) : null;
    const resetRate = before?.rate != null && before.contractor !== contractor;
    await notion.pages.update({
      page_id: v.id,
      properties: { ...properties, ...(resetRate && { [RATE]: { number: null } }) },
    });
  }
  else await notion.pages.create({ parent: { type: "data_source_id", data_source_id: id }, properties });
}

export async function deleteVisit(id: string) {
  await notion.pages.update({ page_id: id, in_trash: true });
}
