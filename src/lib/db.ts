/**
 * The vault's SQLite database. Everything stays on the phone.
 *
 * - receipts: one row per payment. `dedupe_key` is UNIQUE (provider + reference number), so the same
 *   screenshot imported twice is skipped instead of counted twice.
 * - rules: what the user taught the app about a payee (a friendlier name, a category). Keyed by
 *   `payee_key`, so the next payment to them is named and tagged on import.
 * - seen_assets: gallery photos already read, receipt or not, so a rescan never runs OCR on them again.
 * - groups: the user's own folders ('Rent', 'Kuya Ben allowance'). A payee's rule can name a group, so their
 *   next payments land in it on import.
 *
 * Search is a LIKE over a prepared `search` column. With a few thousand rows that's a few milliseconds, and
 * unlike FTS5 it finds '1500' inside '1,500.00' and part of a ref ('9012').
 */
import { openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';
import Storage from 'expo-sqlite/kv-store';
import { PROVIDER_NAMES, payeeKey, searchText, type ParsedReceipt, type Provider } from './parse';

export interface Receipt {
  id: number;
  provider: Provider;
  ref: string | null;
  /** Centavos. */
  amount: number;
  fee: number;
  direction: 'out' | 'in';
  kind: string | null;
  /** As printed on the receipt. */
  counterparty: string | null;
  account: string | null;
  /** The user's own name for the payee ('Kuya Ben'). Shown instead of `counterparty` when set. */
  name: string | null;
  category: string | null;
  note: string | null;
  /** Local 'YYYY-MM-DD HH:mm'. */
  paid_at: string;
  /** 1 when the date came from the receipt, 0 when it is the screenshot's own time. */
  date_read: number;
  /** File name inside the vault folder. */
  image: string;
  asset_id: string | null;
  /** 1 once the original screenshot was deleted from the gallery. */
  asset_gone: number;
  source: 'gallery' | 'share' | 'pick';
  payee_key: string | null;
  raw_text: string;
  created_at: string;
  group_id: number | null;
  /** Joined from groups when read. */
  group_name: string | null;
}

/** The user's name for the payee, else the name on the receipt, else the wallet. */
export const titleOf = (r: Pick<Receipt, 'name' | 'counterparty' | 'provider'>) => r.name ?? r.counterparty ?? PROVIDER_NAMES[r.provider];

export const CATEGORIES = ['Food', 'Groceries', 'Bills', 'Rent', 'Transport', 'Shopping', 'Family', 'Load', 'Health', 'Others'] as const;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS receipts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider TEXT NOT NULL,
  ref TEXT,
  dedupe_key TEXT NOT NULL UNIQUE,
  amount INTEGER NOT NULL,
  fee INTEGER NOT NULL DEFAULT 0,
  direction TEXT NOT NULL DEFAULT 'out',
  kind TEXT,
  counterparty TEXT,
  account TEXT,
  name TEXT,
  category TEXT,
  note TEXT,
  paid_at TEXT NOT NULL,
  date_read INTEGER NOT NULL DEFAULT 1,
  image TEXT NOT NULL,
  asset_id TEXT,
  asset_gone INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL,
  payee_key TEXT,
  raw_text TEXT NOT NULL,
  search TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS receipts_paid_at ON receipts (paid_at DESC);
CREATE INDEX IF NOT EXISTS receipts_payee ON receipts (payee_key);

CREATE TABLE IF NOT EXISTS rules (
  payee_key TEXT PRIMARY KEY,
  name TEXT,
  category TEXT
);

CREATE TABLE IF NOT EXISTS seen_assets (
  asset_id TEXT PRIMARY KEY,
  receipt_id INTEGER
);
`;

const GROUPS = `
CREATE TABLE IF NOT EXISTS groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
ALTER TABLE receipts ADD COLUMN group_id INTEGER;
ALTER TABLE rules ADD COLUMN group_id INTEGER;
CREATE INDEX IF NOT EXISTS receipts_group ON receipts (group_id);
`;

let db: SQLiteDatabase | null = null;

export function getDb(): SQLiteDatabase {
  if (db) return db;
  db = openDatabaseSync('vault.db');
  db.execSync('PRAGMA journal_mode = WAL;');
  const { user_version } = db.getFirstSync<{ user_version: number }>('PRAGMA user_version') ?? { user_version: 0 };
  if (user_version < 1) {
    db.execSync(SCHEMA);
    db.execSync('PRAGMA user_version = 1');
  }
  if (user_version < 2) {
    db.withTransactionSync(() => {
      db!.execSync(GROUPS);
      db!.execSync('PRAGMA user_version = 2');
    });
  }
  return db;
}

/* ------------------------------------------------------------------ change notices */

type Listener = () => void;
const listeners = new Set<Listener>();

/** Screens subscribe to reload when a receipt is added, edited or removed. */
export function onVaultChange(fn: Listener) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
export function vaultChanged() {
  listeners.forEach((fn) => fn());
}

/* ------------------------------------------------------------------ reads */

const SELECT = 'SELECT r.*, g.name AS group_name FROM receipts r LEFT JOIN groups g ON g.id = r.group_id';

export interface ReceiptFilter {
  /** Every word must match ('ben 2500'), in the receipt or its group's name. Commas are ignored so '1,500' finds 1500. */
  query?: string;
  /** 'YYYY-MM' */
  month?: string;
  /** 'YYYY-MM-DD'; wins over `month`. */
  day?: string;
}

export async function listReceipts({ query = '', month, day }: ReceiptFilter, limit = 2000): Promise<Receipt[]> {
  const words = query
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/,/g, ''))
    .filter(Boolean)
    .slice(0, 6);
  const conds = words.map(() => `(REPLACE(r.search, ',', '') LIKE ? ESCAPE '\\' OR LOWER(COALESCE(g.name, '')) LIKE ? ESCAPE '\\')`);
  const params: string[] = words.flatMap((w) => {
    const like = `%${w.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    return [like, like];
  });
  if (day) {
    conds.push('substr(r.paid_at, 1, 10) = ?');
    params.push(day);
  } else if (month) {
    conds.push('substr(r.paid_at, 1, 7) = ?');
    params.push(month);
  }
  const where = conds.join(' AND ');
  return getDb().getAllAsync<Receipt>(`${SELECT} ${where ? `WHERE ${where}` : ''} ORDER BY r.paid_at DESC, r.id DESC LIMIT ${limit}`, params);
}

export function getReceipt(id: number) {
  return getDb().getFirstAsync<Receipt>(`${SELECT} WHERE r.id = ?`, [id]);
}

export function findByKey(key: string) {
  return getDb().getFirstAsync<Pick<Receipt, 'id' | 'asset_id'>>('SELECT id, asset_id FROM receipts WHERE dedupe_key = ?', [key]);
}

/** Every receipt's id and image, newest first ("Read all receipts again"). */
export function allReceiptImages() {
  return getDb().getAllAsync<{ id: number; image: string }>('SELECT id, image FROM receipts ORDER BY paid_at DESC, id DESC');
}

/** For the calendar: how many receipts on each day of a month ('YYYY-MM-DD' → count). */
export async function dayCounts(month: string): Promise<Record<string, number>> {
  const rows = await getDb().getAllAsync<{ day: string; n: number }>(
    'SELECT substr(paid_at, 1, 10) AS day, COUNT(*) AS n FROM receipts WHERE substr(paid_at, 1, 7) = ? GROUP BY day',
    [month],
  );
  return Object.fromEntries(rows.map((r) => [r.day, r.n]));
}

/** For the calendar's year view: how many receipts in each month of a year ('YYYY-MM' → count). */
export async function monthCounts(year: number): Promise<Record<string, number>> {
  const rows = await getDb().getAllAsync<{ month: string; n: number }>(
    'SELECT substr(paid_at, 1, 7) AS month, COUNT(*) AS n FROM receipts WHERE substr(paid_at, 1, 4) = ? GROUP BY month',
    [String(year)],
  );
  return Object.fromEntries(rows.map((r) => [r.month, r.n]));
}

/** Receipts whose original screenshot is still in the gallery (safe to delete there: the vault has a copy). */
export function cleanupCandidates() {
  return getDb().getAllAsync<{ id: number; asset_id: string }>(
    'SELECT id, asset_id FROM receipts WHERE asset_id IS NOT NULL AND asset_gone = 0',
  );
}

export async function markAssetsGone(assetIds: string[]) {
  if (!assetIds.length) return;
  await getDb().runAsync(
    `UPDATE receipts SET asset_gone = 1 WHERE asset_id IN (${assetIds.map(() => '?').join(',')})`,
    assetIds,
  );
  vaultChanged();
}

/* ------------------------------------------------------------------ gallery bookkeeping */

export async function seenAssets(ids: string[]): Promise<Set<string>> {
  const seen = new Set<string>();
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    const rows = await getDb().getAllAsync<{ asset_id: string }>(
      `SELECT asset_id FROM seen_assets WHERE asset_id IN (${chunk.map(() => '?').join(',')})`,
      chunk,
    );
    rows.forEach((r) => seen.add(r.asset_id));
  }
  return seen;
}

export async function markSeen(assetId: string, receiptId: number | null) {
  await getDb().runAsync('INSERT OR REPLACE INTO seen_assets (asset_id, receipt_id) VALUES (?, ?)', [assetId, receiptId]);
}

/* ------------------------------------------------------------------ writes */

export type NewReceipt = Omit<Receipt, 'id' | 'name' | 'category' | 'note' | 'asset_gone' | 'payee_key' | 'created_at' | 'group_id' | 'group_name'> & {
  dedupe_key: string;
};

/** Saves a receipt, named, tagged and grouped by the payee's rule. Null when it's already in the vault. */
export async function insertReceipt(r: NewReceipt): Promise<Receipt | null> {
  const d = getDb();
  const key = payeeKey(r.counterparty, r.account);
  const rule = key
    ? await d.getFirstAsync<{ name: string | null; category: string | null; group_id: number | null }>(
        'SELECT name, category, group_id FROM rules WHERE payee_key = ?',
        [key],
      )
    : null;
  const name = rule?.name ?? null;
  const category = rule?.category ?? null;
  const search = searchText({ ...r, name, category, paidAt: r.paid_at });

  const res = await d.runAsync(
    `INSERT OR IGNORE INTO receipts
      (provider, ref, dedupe_key, amount, fee, direction, kind, counterparty, account, name, category, paid_at, date_read,
       image, asset_id, source, payee_key, raw_text, search, group_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [r.provider, r.ref, r.dedupe_key, r.amount, r.fee, r.direction, r.kind, r.counterparty, r.account, name, category, r.paid_at, r.date_read,
      r.image, r.asset_id, r.source, key, r.raw_text, search, rule?.group_id ?? null],
  );
  if (!res.changes) return null;
  return getReceipt(res.lastInsertRowId);
}

/** A duplicate from the gallery: remember the screenshot so cleanup can offer to delete it. */
export async function linkAsset(receiptId: number, assetId: string) {
  await getDb().runAsync('UPDATE receipts SET asset_id = ? WHERE id = ? AND asset_id IS NULL', [assetId, receiptId]);
}

export type ReceiptEdit = Partial<Pick<Receipt, 'name' | 'category' | 'note' | 'amount' | 'ref' | 'paid_at' | 'direction'>>;

/**
 * Saves the user's corrections. A new name or category also becomes the payee's rule and fills in their
 * other receipts that don't have one yet, so tagging 'Aling Nena Store' once tags every payment to her.
 */
export async function updateReceipt(id: number, edit: ReceiptEdit) {
  const d = getDb();
  const cur = await getReceipt(id);
  if (!cur) return;
  const next = { ...cur, ...edit };

  await d.withTransactionAsync(async () => {
    await d.runAsync(
      `UPDATE receipts SET name = ?, category = ?, note = ?, amount = ?, ref = ?, paid_at = ?, direction = ?, search = ? WHERE id = ?`,
      [next.name, next.category, next.note, next.amount, next.ref, next.paid_at, next.direction,
        searchText({ ...next, paidAt: next.paid_at }), id],
    );

    const key = cur.payee_key;
    const taught = ('name' in edit && edit.name !== cur.name) || ('category' in edit && edit.category !== cur.category);
    if (!key || !taught) return;
    await d.runAsync(
      `INSERT INTO rules (payee_key, name, category) VALUES (?, ?, ?)
       ON CONFLICT (payee_key) DO UPDATE SET name = excluded.name, category = excluded.category`,
      [key, next.name, next.category],
    );
    const others = await d.getAllAsync<Receipt>('SELECT * FROM receipts WHERE payee_key = ? AND id != ?', [key, id]);
    for (const o of others) {
      const name = o.name ?? next.name;
      const category = o.category ?? next.category;
      if (name === o.name && category === o.category) continue;
      await d.runAsync('UPDATE receipts SET name = ?, category = ?, search = ? WHERE id = ?', [
        name, category, searchText({ ...o, name, category, paidAt: o.paid_at }), o.id,
      ]);
    }
  });
  vaultChanged();
}

/**
 * "Read again": the parser's new reading replaces what was read before. The user's own name, category, note
 * and group stay; when they're empty, the (possibly new) payee's rule fills them. The reference only changes
 * when no other receipt has it.
 */
export async function saveReread(id: number, p: ParsedReceipt, rawText: string, dedupe: string) {
  const d = getDb();
  const cur = await getReceipt(id);
  if (!cur) return;
  const key = payeeKey(p.counterparty, p.account);
  const rule = key
    ? await d.getFirstAsync<{ name: string | null; category: string | null; group_id: number | null }>(
        'SELECT name, category, group_id FROM rules WHERE payee_key = ?',
        [key],
      )
    : null;
  const taken = await d.getFirstAsync<{ id: number }>('SELECT id FROM receipts WHERE dedupe_key = ? AND id != ?', [dedupe, id]);
  const name = cur.name ?? rule?.name ?? null;
  const category = cur.category ?? rule?.category ?? null;
  const paidAt = p.paidAt ?? cur.paid_at;
  const ref = taken ? cur.ref : p.ref;
  await d.runAsync(
    `UPDATE receipts SET provider = ?, ref = ?, dedupe_key = CASE WHEN ? THEN dedupe_key ELSE ? END, amount = ?, fee = ?,
       direction = ?, kind = ?, counterparty = ?, account = ?, name = ?, category = ?, paid_at = ?, date_read = ?, payee_key = ?,
       raw_text = ?, search = ?, group_id = ?
     WHERE id = ?`,
    [p.provider, ref, taken ? 1 : 0, dedupe, p.amount, p.fee, p.direction, p.kind, p.counterparty, p.account, name, category, paidAt,
      p.paidAt ? 1 : cur.date_read, key, rawText, searchText({ ...p, ref, name, category, note: cur.note, paidAt }),
      cur.group_id ?? rule?.group_id ?? null, id],
  );
  vaultChanged();
}

export async function deleteReceiptRow(id: number) {
  await getDb().runAsync('DELETE FROM receipts WHERE id = ?', [id]);
}

/* ------------------------------------------------------------------ groups */

export interface GroupSummary {
  id: number;
  name: string;
  count: number;
  /** Money out, fees included (centavos). */
  out: number;
  in: number;
  monthOut: number;
  /** Newest receipt's 'YYYY-MM-DD HH:mm', null when empty. */
  last: string | null;
}

export async function listGroups(month: string): Promise<GroupSummary[]> {
  const rows = await getDb().getAllAsync<GroupSummary>(
    `SELECT g.id, g.name, COUNT(r.id) AS count,
            COALESCE(SUM(CASE WHEN r.direction = 'out' THEN r.amount + r.fee END), 0) AS out,
            COALESCE(SUM(CASE WHEN r.direction = 'in' THEN r.amount END), 0) AS "in",
            COALESCE(SUM(CASE WHEN r.direction = 'out' AND substr(r.paid_at, 1, 7) = ? THEN r.amount + r.fee END), 0) AS monthOut,
            MAX(r.paid_at) AS last
       FROM groups g LEFT JOIN receipts r ON r.group_id = g.id
      GROUP BY g.id ORDER BY last IS NULL, last DESC, g.name`,
    [month],
  );
  return rows;
}

export async function getGroup(id: number, month: string) {
  return (await listGroups(month)).find((g) => g.id === id) ?? null;
}

export function groupReceipts(id: number) {
  return getDb().getAllAsync<Receipt>(`${SELECT} WHERE r.group_id = ? ORDER BY r.paid_at DESC, r.id DESC`, [id]);
}

/** A suggestion's receipts: its payees' receipts that are in no folder yet (the ones "Make a folder" would move). */
export function suggestionReceipts(payeeKeys: string[]) {
  if (!payeeKeys.length) return Promise.resolve([] as Receipt[]);
  return getDb().getAllAsync<Receipt>(
    `${SELECT} WHERE r.group_id IS NULL AND r.payee_key IN (${payeeKeys.map(() => '?').join(', ')}) ORDER BY r.paid_at DESC, r.id DESC`,
    payeeKeys,
  );
}

/** Who this group catches automatically: the payees whose rule points at it. */
export async function groupPayees(id: number): Promise<string[]> {
  const rows = await getDb().getAllAsync<{ who: string }>(
    `SELECT COALESCE(MAX(r.name), MAX(r.counterparty)) AS who
       FROM rules ru JOIN receipts r ON r.payee_key = ru.payee_key
      WHERE ru.group_id = ? GROUP BY ru.payee_key ORDER BY COUNT(*) DESC`,
    [id],
  );
  return rows.map((r) => r.who).filter(Boolean);
}

/** A new group, or the existing one with the same name (any case). */
export async function createGroup(name: string): Promise<number> {
  const d = getDb();
  const same = await d.getFirstAsync<{ id: number }>('SELECT id FROM groups WHERE LOWER(name) = LOWER(?)', [name.trim()]);
  if (same) return same.id;
  const res = await d.runAsync('INSERT INTO groups (name) VALUES (?)', [name.trim()]);
  vaultChanged();
  return res.lastInsertRowId;
}

export async function renameGroup(id: number, name: string) {
  await getDb().runAsync('UPDATE groups SET name = ? WHERE id = ?', [name.trim(), id]);
  vaultChanged();
}

/** Removes the group only. Its receipts stay in the vault. */
export async function deleteGroup(id: number) {
  const d = getDb();
  await d.withTransactionAsync(async () => {
    await d.runAsync('UPDATE receipts SET group_id = NULL WHERE group_id = ?', [id]);
    await d.runAsync('UPDATE rules SET group_id = NULL WHERE group_id = ?', [id]);
    await d.runAsync('DELETE FROM groups WHERE id = ?', [id]);
  });
  vaultChanged();
}

/**
 * Puts payees into a group (or takes them out with null): their rule remembers it, so future payments go there
 * too, and their receipts that were in no group (or in `from`) move now.
 */
async function groupPayeesInto(keys: string[], groupId: number | null, from: number | null) {
  const d = getDb();
  for (const key of keys) {
    await d.runAsync(
      `INSERT INTO rules (payee_key, group_id) VALUES (?, ?)
       ON CONFLICT (payee_key) DO UPDATE SET group_id = excluded.group_id`,
      [key, groupId],
    );
    await d.runAsync('UPDATE receipts SET group_id = ? WHERE payee_key = ? AND (group_id IS NULL OR group_id IS ?)', [groupId, key, from]);
  }
}

/** The receipt screen's group picker. With a payee, it moves all their payments, now and later. */
export async function setReceiptGroup(id: number, groupId: number | null) {
  const d = getDb();
  const cur = await getReceipt(id);
  if (!cur) return;
  await d.withTransactionAsync(async () => {
    if (cur.payee_key) await groupPayeesInto([cur.payee_key], groupId, cur.group_id);
    await d.runAsync('UPDATE receipts SET group_id = ? WHERE id = ?', [groupId, id]);
  });
  vaultChanged();
}

/* Suggested groups: someone paid again and again, or several bills. */

export interface GroupSuggestion {
  /** For "Not now". */
  key: string;
  name: string;
  why: string;
  payeeKeys: string[];
}

const DISMISSED = 'groups.dismissed';
const dismissed = (): string[] => {
  try {
    return JSON.parse(Storage.getItemSync(DISMISSED) ?? '[]');
  } catch {
    return [];
  }
};
export function dismissSuggestion(key: string) {
  Storage.setItemSync(DISMISSED, JSON.stringify([...dismissed(), key]));
  vaultChanged();
}

/** How many suggestions "Not now" has hidden. */
export const hiddenSuggestionCount = () => dismissed().length;

/** Brings back every suggestion hidden with "Not now". Folders stay. */
export function restoreSuggestions() {
  Storage.setItemSync(DISMISSED, '[]');
  vaultChanged();
}

/**
 * Starts folders over: deletes every folder and forgets which payees went where, and brings back hidden
 * suggestions, so they are worked out again from all receipts. Receipts, names, categories and notes stay.
 */
export async function resetFolders() {
  const d = getDb();
  await d.withTransactionAsync(async () => {
    await d.runAsync('UPDATE receipts SET group_id = NULL');
    await d.runAsync('UPDATE rules SET group_id = NULL');
    await d.runAsync('DELETE FROM rules WHERE name IS NULL AND category IS NULL');
    await d.runAsync('DELETE FROM groups');
  });
  Storage.setItemSync(DISMISSED, '[]');
  vaultChanged();
}

const listNames = (names: string[]) => (names.length <= 2 ? names.join(' and ') : `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`);

export async function groupSuggestions(): Promise<GroupSuggestion[]> {
  const d = getDb();
  const skip = new Set(dismissed());
  const out: GroupSuggestion[] = [];

  // Bills from several billers (Meralco, PLDT, Maynilad…) → one 'Bills' group.
  const billers = await d.getAllAsync<{ key: string; who: string }>(
    `SELECT payee_key AS key, COALESCE(MAX(name), MAX(counterparty)) AS who FROM receipts
      WHERE kind = 'Bills' AND group_id IS NULL AND payee_key IS NOT NULL
      GROUP BY payee_key ORDER BY COUNT(*) DESC`,
  );
  if (billers.length >= 2 && !skip.has('kind:Bills')) {
    out.push({ key: 'kind:Bills', name: 'Bills', why: listNames(billers.map((b) => b.who)), payeeKeys: billers.map((b) => b.key) });
  }

  // The same person or store, at least 3 times over 2 or more months.
  const regulars = await d.getAllAsync<{ key: string; who: string; count: number; months: number; first: string }>(
    `SELECT payee_key AS key, COALESCE(MAX(name), MAX(counterparty)) AS who, COUNT(*) AS count,
            COUNT(DISTINCT substr(paid_at, 1, 7)) AS months, MIN(paid_at) AS first
       FROM receipts WHERE payee_key IS NOT NULL AND group_id IS NULL
      GROUP BY payee_key HAVING count >= 3 AND months >= 2 ORDER BY count DESC LIMIT 20`,
  );
  for (const r of regulars) {
    if (!r.who || skip.has(`payee:${r.key}`)) continue;
    out.push({ key: `payee:${r.key}`, name: r.who, why: `${r.count} payments over ${r.months} months`, payeeKeys: [r.key] });
  }
  return out;
}

/** "Make a folder" on a suggestion. */
export async function acceptSuggestion(s: GroupSuggestion): Promise<number> {
  const id = await createGroup(s.name);
  const d = getDb();
  await d.withTransactionAsync(() => groupPayeesInto(s.payeeKeys, id, null));
  vaultChanged();
  return id;
}

