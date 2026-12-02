/**
 * Turns the OCR text of a payment screenshot into a receipt: provider, amount, reference number, who was paid,
 * and when. No AI, just labels and patterns, so it runs in a millisecond and never leaves the phone.
 *
 * Works label-first instead of per-provider templates: every wallet prints "Amount", "Ref No." / "Reference ID",
 * "Sent to" / "Paid to" and a date, but OCR may put a value on the label's line or on the next one. The
 * provider only decides which reference format wins and how to clean it.
 *
 * Many receipts are two columns (label left, value right). OCR lists those lines in no fixed order (GCash's
 * values often come before their labels), so `joinRows` first puts side-by-side lines back on one row using
 * their boxes. Without boxes, amount + fee = total is the safety net.
 *
 * Kept free of imports so it runs in plain Node for the tests (`npm test`).
 */

export type Provider = 'gcash' | 'maya' | 'gotyme' | 'seabank' | 'bpi' | 'bdo' | 'unionbank' | 'metrobank' | 'landbank' | 'bank';

export const PROVIDER_NAMES: Record<Provider, string> = {
  gcash: 'GCash',
  maya: 'Maya',
  gotyme: 'GoTyme',
  seabank: 'SeaBank',
  bpi: 'BPI',
  bdo: 'BDO',
  unionbank: 'UnionBank',
  metrobank: 'Metrobank',
  landbank: 'Landbank',
  bank: 'Bank transfer',
};

/** One OCR line. The box (pixels) comes from the native OCR: it rebuilds rows and finds the big amount. */
export interface OcrLine {
  text: string;
  top?: number;
  left?: number;
  width?: number;
  height?: number;
}

type Boxed = Required<OcrLine>;
const hasBox = (l: OcrLine): l is Boxed => l.top !== undefined && l.left !== undefined && l.width !== undefined && l.height !== undefined;

/** Side by side: they share at least a quarter of a line's height, and don't overlap left to right. */
function sameRow(a: Boxed, b: Boxed) {
  const shared = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
  const sideways = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
  return shared >= 0.25 * Math.min(a.height, b.height) && sideways <= 4;
}

/**
 * Puts side-by-side lines back on one row: 'Transfer Amount' + '2,000.00' → 'Transfer Amount 2,000.00'.
 * The leftmost line (the label) goes first, then the rest top to bottom, so a two-line value next to a label
 * centred between its lines ('MONDARES, CLAIRE' / 'Account Name' / 'ANN, DAM') stays together.
 * Lines without boxes (plain text) are returned as they are.
 */
export function joinRows<T extends OcrLine>(lines: T[]): OcrLine[] {
  if (lines.length < 2 || !lines.every(hasBox)) return lines;
  const boxed = lines as Boxed[];
  const root = boxed.map((_, i) => i);
  const find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i])));
  for (let i = 0; i < boxed.length; i++) {
    for (let j = i + 1; j < boxed.length; j++) {
      if (sameRow(boxed[i], boxed[j])) root[find(j)] = find(i);
    }
  }
  const rows = new Map<number, Boxed[]>();
  boxed.forEach((l, i) => rows.set(find(i), [...(rows.get(find(i)) ?? []), l]));

  return [...rows.values()]
    .map((row): Boxed => {
      if (row.length === 1) return row[0];
      const first = row.reduce((a, b) => (b.left < a.left ? b : a));
      const rest = row
        .filter((l) => l !== first)
        .sort((a, b) => (Math.abs(a.top - b.top) < 0.5 * Math.min(a.height, b.height) ? a.left - b.left : a.top - b.top));
      const parts = [first, ...rest];
      const left = Math.min(...parts.map((l) => l.left));
      return {
        text: parts.map((l) => l.text).join(' '),
        top: Math.min(...parts.map((l) => l.top)),
        left,
        width: Math.max(...parts.map((l) => l.left + l.width)) - left,
        // The font size, not the row's: the hero amount check compares this.
        height: Math.max(...parts.map((l) => l.height)),
      };
    })
    .sort((a, b) => a.top - b.top);
}

export interface ParsedReceipt {
  provider: Provider;
  /** Centavos, always positive. */
  amount: number;
  /** Centavos. 0 when none is shown. */
  fee: number;
  /** Spaces removed, e.g. '9012345678901'. Null when none could be read. */
  ref: string | null;
  /** Who was paid (or who paid you, for money in), as printed. GCash masks names: 'JU*N D.' */
  counterparty: string | null;
  /** Masked mobile or account number, e.g. '+63 917 *** 4567'. */
  account: string | null;
  /** Local time 'YYYY-MM-DD HH:mm'. Null when no date could be read (use the screenshot's own time). */
  paidAt: string | null;
  direction: 'out' | 'in';
  /** 'Send money', 'QR payment', 'Bank transfer', 'Bills', 'Load', 'Cash in'… */
  kind: string | null;
}

/* ------------------------------------------------------------------ helpers */

const clean = (s: string) =>
  s
    .replace(/[ \t]/g, ' ')
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();

function toLines(input: string | OcrLine[]): OcrLine[] {
  const raw = typeof input === 'string' ? input.split(/\r?\n/).map((text) => ({ text })) : input;
  return raw.map((l) => ({ ...l, text: clean(l.text) })).filter((l) => l.text.length > 0);
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_RE = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
const pad = (n: number) => String(n).padStart(2, '0');

/* ------------------------------------------------------------------ stage 1: is it a receipt? */

const ANCHORS =
  /\b(gcash|g-cash|maya|paymaya|instapay|pesonet|gotyme|seabank|express send|send money|sent money|pay ?qr|qr ?ph|scan to pay|ref(\.|erence)? ?(no|number|id)|transaction (id|no|ref)|transfer (successful|complete)|successfully (sent|paid|transferred)|payment successful|sent via|you('ve)? (sent|paid)|amount (sent|paid))\b/i;

/* ------------------------------------------------------------------ provider */

const BRANDS: [Provider, RegExp][] = [
  ['gcash', /\bg-?cash\b/i],
  ['maya', /\b(pay)?maya\b/i],
  ['gotyme', /\bgo ?tyme\b/i],
  ['seabank', /\bsea ?bank\b/i],
  ['bpi', /\bbpi\b|bank of the philippine islands/i],
  ['bdo', /\bbdo\b/i],
  ['unionbank', /\bunion ?bank\b/i],
  ['metrobank', /\bmetrobank\b/i],
  ['landbank', /\bland ?bank\b/i],
];

/** Lines naming where the money went ('Bank: GCash', 'Sent to GCash'). A brand there is the destination. */
const DESTINATION = /^(to|bank|receiving bank|destination|recipient bank|send to|sent to|transfer to|transferred to)\b/i;

function detectProvider(lines: OcrLine[], text: string): Provider {
  const score = new Map<Provider, number>();
  const add = (p: Provider, n: number) => score.set(p, (score.get(p) ?? 0) + n);

  lines.forEach((line, i) => {
    const afterDestLabel = i > 0 && DESTINATION.test(lines[i - 1].text) && lines[i - 1].text.split(' ').length <= 3;
    if (DESTINATION.test(line.text) || afterDestLabel) return;
    for (const [p, re] of BRANDS) if (re.test(line.text)) add(p, i < 8 ? 3 : 1);
  });

  // Each wallet's own wording.
  if (/\bexpress send\b|sent via gcash|\bgcredit\b|\bgsave\b/i.test(text)) add('gcash', 2);
  if (/\bref\.? ?no\.?\s*[:#]?\s*\d{4}\s?\d{3}\s?\d{6}\b/i.test(text)) add('gcash', 3);
  if (/\breference id\b/i.test(text)) add('maya', 3);

  let best: Provider = 'bank';
  let top = 0;
  for (const [p, n] of score) {
    if (n > top) {
      best = p;
      top = n;
    }
  }
  return best;
}

/* ------------------------------------------------------------------ amount */

// '₱1,500.00', 'PHP 1,500.00', 'P 145.00', '-₱500.00'. OCR reads ₱ as P, F or ?, and may use spaces for commas.
const MONEY = /(?:^|[^\d.,])(-?\s?(?:₱|PHP|Php|php|P|F)?\s?-?)(\d{1,3}(?:[, ]\d{3})+|\d+)\.(\d{2})(?!\d)/g;

interface Money {
  value: number; // centavos
  prefixed: boolean;
  /** '+₱10.00': an add-on (a fee), never the amount sent. */
  plus: boolean;
}

function moneyIn(text: string): Money[] {
  const out: Money[] = [];
  for (const m of text.matchAll(MONEY)) {
    const value = Number(m[2].replace(/[, ]/g, '')) * 100 + Number(m[3]);
    if (!Number.isFinite(value) || value <= 0) continue;
    // A bare P/F only counts as ₱ when it starts a word ('P 145.00', not 'STOP 145.00').
    const lead = m[0].startsWith(m[1]) ? '' : m[0][0];
    const prefixed = /₱|PHP/i.test(m[1]) || (/[PF]/.test(m[1]) && !/[A-Za-z]/.test(lead));
    const plus = m[0].includes('+') || text[(m.index ?? 0) - 1] === '+';
    out.push({ value, prefixed, plus });
  }
  return out;
}

const NOT_AMOUNT = /\b(fee|charge|balance|available|discount|cashback|points|rebate|limit|interest)\b/i;
const FEE = /\b(fee|charge|service charge|convenience)\b/i;

/** Labels in the order they are trusted. The principal comes before totals that may include a fee. */
const AMOUNT_LABELS = [
  /^(amount sent|you sent|amount paid|you paid|transfer amount|amount transferred|amount)\b/i,
  /^(total amount sent|total amount paid|total amount|total)\b/i,
];

function labelled(lines: OcrLine[], label: RegExp, skip: RegExp): Money | null {
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].text;
    if (!label.test(line) || skip.test(line)) continue;
    // Value on the same line, then up to two lines below (OCR often splits label and value).
    for (const text of [line.replace(label, ''), lines[i + 1]?.text, lines[i + 2]?.text]) {
      if (!text || skip.test(text)) continue;
      const found = moneyIn(text).find((m) => !m.plus);
      if (found) return found;
    }
  }
  return null;
}

function findAmount(lines: OcrLine[]): number | null {
  for (const label of AMOUNT_LABELS) {
    const m = labelled(lines, label, NOT_AMOUNT);
    if (m) return m.value;
  }
  // No label read: a ₱/PHP figure, preferring the biggest font (the hero amount near the top).
  const candidates = lines
    .filter((l) => !NOT_AMOUNT.test(l.text))
    .flatMap((l) => moneyIn(l.text).map((m) => ({ ...m, height: l.height ?? 0 })))
    .filter((m) => !m.plus);
  const prefixed = candidates.filter((c) => c.prefixed);
  const pool = prefixed.length ? prefixed : candidates;
  if (!pool.length) return null;
  pool.sort((a, b) => b.height - a.height);
  return pool[0].value;
}

const findTotal = (lines: OcrLine[]) => labelled(lines, AMOUNT_LABELS[1], NOT_AMOUNT)?.value ?? null;

function findFee(lines: OcrLine[]): number {
  for (let i = 0; i < lines.length; i++) {
    if (!FEE.test(lines[i].text)) continue;
    const here = moneyIn(lines[i].text.replace(/^.*?(fee|charge)/i, ''));
    if (here.length) return here[0].value;
    const next = lines[i + 1] ? moneyIn(lines[i + 1].text) : [];
    if (next.length && !/amount|total/i.test(lines[i + 1].text)) return next[0].value;
    if (/\bfree\b/i.test(lines[i].text) || /^free$/i.test(lines[i + 1]?.text ?? '')) return 0;
  }
  return 0;
}

/* ------------------------------------------------------------------ reference number */

const REF_LABEL =
  /\b(instapay\s+)?(?:ref(?:erence)?\.?\s*(?:no\.?|number|num\.?|#|id|code)|transaction\s*(?:id|no\.?|number|ref(?:erence)?(?:\s*no\.?)?)|trace\s*(?:no\.?|number)|reference)(?=[\s:#.]|$)[\s:#.]*/i;

const MONTH_TOKEN = new RegExp(`^${MONTH_RE}$`, 'i');

/** Reads 'A1B2 C3D4 E5F6' or '9012 345 678901' up to the first word that isn't part of a code. */
function refFrom(text: string): string | null {
  const tokens: string[] = [];
  for (const tok of text.split(' ')) {
    const t = tok.replace(/[.,;:]+$/, '');
    // Upper-case codes, or digits with OCR's usual o/l slips ('9O12', '678l01').
    const code = /^[A-Z0-9-]+$/.test(t) || (/^[\dOoIl|-]+$/.test(t) && /\d/.test(t));
    if (!code || MONTH_TOKEN.test(t) || /^(AM|PM)$/.test(t)) break;
    tokens.push(t.replace(/-/g, ''));
    if (tokens.join('').length >= 32) break;
  }
  const ref = tokens.join('');
  return ref.length >= 6 && /\d/.test(ref) ? ref : null;
}

/** OCR swaps O/0, I/1, S/5 in long numbers. Only fixed when the code is otherwise all digits. */
function digitsOnly(ref: string): string {
  const fixed = ref.replace(/[OoQ]/g, '0').replace(/[Il|]/g, '1').replace(/S/g, '5').replace(/B/g, '8');
  return /^\d+$/.test(fixed) && ref.replace(/\D/g, '').length >= ref.length * 0.75 ? fixed : ref;
}

interface RefCandidate {
  ref: string;
  instapay: boolean;
}

function findRefs(lines: OcrLine[]): RefCandidate[] {
  const out: RefCandidate[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = REF_LABEL.exec(lines[i].text);
    if (!m) continue;
    const rest = lines[i].text.slice(m.index + m[0].length);
    let ref = refFrom(rest) ?? (rest.trim() ? null : lines[i + 1] ? refFrom(lines[i + 1].text) : null);
    // GCash '9012 345' + next line '678901 Dec 1, 2026': join when the first part is short.
    if (ref && /^\d{7,12}$/.test(ref) && /^\d{1,6}\b/.test(lines[i + 1]?.text ?? '')) {
      const joined = ref + (lines[i + 1].text.match(/^[\d ]+/)?.[0] ?? '').replace(/\s/g, '');
      if (joined.length === 13) ref = joined;
    }
    if (ref) out.push({ ref: digitsOnly(ref), instapay: !!m[1] });
  }
  return out;
}

function pickRef(provider: Provider, refs: RefCandidate[], text: string): string | null {
  if (provider === 'gcash') {
    const thirteen = refs.find((r) => /^\d{13}$/.test(r.ref));
    if (thirteen) return thirteen.ref;
    // Label lost to OCR: a bare '1234 567 890123' still looks like a GCash ref.
    const bare = text.match(/\b(\d{4}) ?(\d{3}) ?(\d{6})\b/);
    if (bare && !refs.length) return bare.slice(1).join('');
  }
  if (provider === 'maya') {
    const maya = refs.find((r) => /^[A-Z0-9]{12}$/.test(r.ref) && /[A-Z]/.test(r.ref));
    if (maya) return maya.ref;
  }
  // Banks: their own reference over the shorter InstaPay trace number.
  const own = refs.filter((r) => !r.instapay);
  const pool = own.length ? own : refs;
  if (!pool.length) return null;
  return [...pool].sort((a, b) => b.ref.length - a.ref.length)[0].ref;
}

/* ------------------------------------------------------------------ date */

const TIME = /(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap])\.?\s?m\.?/i;
const TIME_24 = /\b(\d{1,2}):(\d{2})(?::\d{2})?\b/;

function to24(h: number, ampm?: string) {
  if (!ampm) return h;
  const pm = ampm.toLowerCase() === 'p';
  return (h % 12) + (pm ? 12 : 0);
}

function readTime(text: string): [number, number] | null {
  const t = TIME.exec(text);
  if (t) return [to24(Number(t[1]), t[3]), Number(t[2])];
  const t24 = TIME_24.exec(text);
  if (t24 && Number(t24[1]) < 24) return [Number(t24[1]), Number(t24[2])];
  return null;
}

function findDate(text: string): string | null {
  const oneLine = text.replace(/\n/g, ' ');
  let y = 0;
  let mo = 0;
  let d = 0;
  let after = '';

  const a = new RegExp(`\\b${MONTH_RE}\\s+(\\d{1,2}),?\\s+(\\d{4})`, 'i').exec(oneLine); // Dec 1, 2026
  const b = new RegExp(`\\b(\\d{1,2})\\s+${MONTH_RE},?\\s+(\\d{4})`, 'i').exec(oneLine); // 01 Dec 2026
  const c = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(oneLine); // 2026-12-01
  const e = /\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/.exec(oneLine); // 12/01/2026

  if (a) {
    mo = MONTHS.indexOf(a[1].slice(0, 3).toLowerCase()) + 1;
    d = Number(a[2]);
    y = Number(a[3]);
    after = oneLine.slice(a.index + a[0].length);
  } else if (b) {
    d = Number(b[1]);
    mo = MONTHS.indexOf(b[2].slice(0, 3).toLowerCase()) + 1;
    y = Number(b[3]);
    after = oneLine.slice(b.index + b[0].length);
  } else if (c) {
    [y, mo, d] = [Number(c[1]), Number(c[2]), Number(c[3])];
    after = oneLine.slice(c.index + c[0].length);
  } else if (e) {
    let [first, second] = [Number(e[1]), Number(e[2])];
    if (first > 12) [first, second] = [second, first]; // 25/12 is day/month; PH apps default to month/day
    mo = first;
    d = second;
    y = Number(e[3]) < 100 ? 2000 + Number(e[3]) : Number(e[3]);
    after = oneLine.slice(e.index + e[0].length);
  } else {
    return null;
  }
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 2015 || y > 2100) return null;

  // The time is usually right after the date, else anywhere (some apps print it on its own line).
  const time = readTime(after.slice(0, 24)) ?? (TIME.test(oneLine) ? readTime(oneLine) : null);
  const [hh, mm] = time ?? [0, 0];
  return `${y}-${pad(mo)}-${pad(d)} ${pad(hh)}:${pad(mm)}`;
}

/* ------------------------------------------------------------------ who */

const MOBILE = /^(\+?63|0)\s?9[\d*•xX]{2}[\s-]?[\d*•xX]{3,4}[\s-]?[\d*•xX]{3,4}$/;
// '******7788', 'Acct ****1234', '•....•2616' (GCash masks with dots between bullets), '12****78'.
const ACCOUNT = /^[A-Za-z .]*?[*•·xX][*•·xX.\s-]{2,}\d{3,4}$|^\d{2,4}[*•xX]{3,}\d{2,4}$/;

const TO_LABEL = /^(sent to|paid to|send to|pay to|transfer(?:red)? to|to|recipient|recipient name|receiver|account name|merchant(?: name)?|biller|store)\b[\s:]*/i;
const FROM_LABEL = /^(received from|from|sender|sender name)\b[\s:]*/i;

/** Lines that are UI text, not a name. */
const NOT_A_NAME =
  /^(amount|total|ref|reference|transaction|date|time|fee|message|note|successful|success|sent|paid|send money|express send|pay qr|instapay|pesonet|done|share|save|back to home|receipt|details|via|bank|account|mobile|gcash|maya|status|completed|from|to)\b/i;

// GCash masks some names with big dots ('A•• R••'). OCR returns them as •, ●, ∙, ·, '.', or as o, O, 0 ('Aoo Roo',
// 'A●● Ro●'). A masked word is a letter (maybe two) and then 2+ of those. An o in that run becomes a dot too: the app
// can't tell a real o from a misread dot, so it doesn't make one up. Only when there are two or more words and each
// is masked or an initial, so 'Zoo Cafe', 'ABC Co.' and 'Boo' stay.
const MASK_WORD = /^[A-Za-z][A-Za-z]?[oO0•●∙·⋅◦.]{2,}$/;
const MASK_RUN = /[oO0•●∙·⋅◦.]+$/;
/** 'A ●● R ●●' → 'A●● R●●': dots that OCR split off with a space go back on their word. */
const joinDots = (s: string) => s.replace(/\s+(?=[•●∙·⋅◦]+(?:\s|$))/g, '');
const isMaskedName = (s: string) => {
  const words = joinDots(s).split(/\s+/);
  return words.length >= 2 && words.some((w) => MASK_WORD.test(w)) && words.every((w) => MASK_WORD.test(w) || /^[A-Za-z]\.?$/.test(w));
};
/** 'Aoo Roo', 'A●● Ro●' → 'A•• R••'. Other names are returned as they are. */
function unmask(s: string): string {
  if (!isMaskedName(s)) return s;
  return joinDots(s)
    .split(/\s+/)
    .map((w) => (MASK_WORD.test(w) ? w[0] + w.slice(1).replace(MASK_RUN, (m) => '•'.repeat(m.length)) : w))
    .join(' ');
}

function looksLikeName(s: string): boolean {
  if (s.length < 2 || s.length > 60) return false;
  if (isMaskedName(s)) return true;
  if (!/[A-Za-z]{2}/.test(s)) return false;
  if (NOT_A_NAME.test(s) || moneyIn(s).length || /\d{1,2}:\d{2}/.test(s)) return false;
  if (new RegExp(`^${MONTH_RE}\\s+\\d`, 'i').test(s)) return false;
  return true;
}

function findWho(lines: OcrLine[], direction: 'out' | 'in'): { counterparty: string | null; account: string | null } {
  const label = direction === 'in' ? FROM_LABEL : TO_LABEL;
  // The next few lines first, then (once rows are rebuilt) the rows just above: GCash puts 'Account No.' first.
  const accountNear = (i: number, back = 0) => {
    for (const l of [...lines.slice(i, i + 3), ...lines.slice(Math.max(0, i - back), i).reverse()]) {
      const t = l.text.replace(/^(mobile|account)( no\.?| number)?[\s:]*/i, '');
      if (MOBILE.test(t) || ACCOUNT.test(t)) return t;
    }
    return null;
  };

  for (let i = 0; i < lines.length; i++) {
    const m = label.exec(lines[i].text);
    if (!m) continue;
    const rest = lines[i].text.slice(m[0].length).trim();
    if (rest && looksLikeName(rest)) return { counterparty: unmask(rest), account: accountNear(i + 1, 3) };
    if (!rest && lines[i + 1] && looksLikeName(lines[i + 1].text)) return { counterparty: unmask(lines[i + 1].text), account: accountNear(i + 2) };
  }

  // GCash Express Send: the masked name sits right above the masked mobile number.
  for (let i = 1; i < lines.length; i++) {
    if (MOBILE.test(lines[i].text) && looksLikeName(lines[i - 1].text)) return { counterparty: unmask(lines[i - 1].text), account: lines[i].text };
  }
  return { counterparty: null, account: accountNear(0) };
}

/* ------------------------------------------------------------------ kind, direction */

const KINDS: [string, RegExp][] = [
  ['Cash in', /\bcash[- ]?in\b/i],
  ['Bills', /\b(pay ?bills|bills? payment|biller)\b/i],
  ['Load', /\b(buy load|load purchase|prepaid load)\b/i],
  ['Bank transfer', /\b(instapay|pesonet|bank transfer|send to bank|transfer to bank|fund transfer)\b/i],
  ['QR payment', /\b(pay ?qr|qr ?ph|scan to pay|qr payment|paid to)\b/i],
  ['Send money', /\b(express send|send money|sent money|money sent|sent to)\b/i],
];

const INCOMING = /\b(you received|received from|received money|money received|incoming|cash[- ]?in)\b/i;

/* ------------------------------------------------------------------ main */

/** Stage 1: cheap check that the text is a payment confirmation at all (memes and selfies stop here). */
export function looksLikeReceipt(input: string | OcrLine[]): boolean {
  const text = joinRows(toLines(input)).map((l) => l.text).join('\n');
  return ANCHORS.test(text) && moneyIn(text).length > 0;
}

/** Stages 1 and 2. Null when it isn't a payment receipt, or no amount can be read. */
export function parseReceipt(input: string | OcrLine[]): ParsedReceipt | null {
  const lines = joinRows(toLines(input));
  const text = lines.map((l) => l.text).join('\n');
  if (!ANCHORS.test(text)) return null;

  let amount = findAmount(lines);
  if (!amount) return null;
  const fee = findFee(lines);
  // Amount + fee should make the total. When not, OCR put another figure (often the fee) next to the label:
  // take total − fee, but only if that figure is printed on the receipt.
  const total = findTotal(lines);
  if (fee && total && total > fee && amount + fee !== total && moneyIn(text).some((m) => m.value === total - fee)) {
    amount = total - fee;
  }

  const provider = detectProvider(lines, text);
  const ref = pickRef(provider, findRefs(lines), text);
  const paidAt = findDate(text);
  // A receipt needs a reference or a date. Ads and wallet home screens have neither.
  if (!ref && !paidAt) return null;

  const direction = INCOMING.test(text) ? 'in' : 'out';
  const { counterparty, account } = findWho(lines, direction);
  const kind = KINDS.find(([, re]) => re.test(text))?.[0] ?? null;

  return { provider, amount, fee, ref, counterparty, account, paidAt, direction, kind };
}

/* ------------------------------------------------------------------ stage 3 helpers */

/** The UNIQUE key that stops the same receipt being saved twice. */
export function dedupeKey(r: Pick<ParsedReceipt, 'provider' | 'ref' | 'amount' | 'paidAt' | 'counterparty'>, fallback: string): string {
  if (r.ref) return `${r.provider}:${r.ref}`;
  if (r.paidAt) return `noref:${r.provider}:${r.amount}:${r.paidAt}:${(r.counterparty ?? '').toLowerCase()}`;
  return `file:${fallback}`;
}

/** Who a rule is about. 'JU*N D.' + '+63 917 *** 4567' and 'Ju*n D.' + '0917***4567' are the same person. */
export function payeeKey(counterparty: string | null, account: string | null): string | null {
  const name = (counterparty ?? '').toLowerCase().replace(/[^a-z0-9*]/g, '');
  const last4 = (account ?? '').replace(/\D/g, '').slice(-4);
  if (!name && !last4) return null;
  return `${name}|${last4}`;
}

/** Text the search box matches against: names, ref, and the amount written the ways people type it. */
export function searchText(parts: { name?: string | null; counterparty?: string | null; account?: string | null; ref?: string | null; kind?: string | null; category?: string | null; note?: string | null; provider: Provider; amount: number; paidAt: string }): string {
  const pesos = parts.amount / 100;
  const whole = Number.isInteger(pesos) ? String(pesos) : pesos.toFixed(2);
  const [y, m] = parts.paidAt.split('-');
  const month = MONTHS[Number(m) - 1] ?? '';
  return [
    parts.name,
    parts.counterparty,
    parts.account,
    parts.ref,
    parts.kind,
    parts.category,
    parts.note,
    PROVIDER_NAMES[parts.provider],
    whole,
    pesos.toFixed(2),
    pesos.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    `${month} ${y}`,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}
