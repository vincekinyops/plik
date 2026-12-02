/// <reference types="node" />
/**
 * Parser tests on OCR text the way the phone reads it: labels and values on separate lines, ₱ read as P,
 * names masked. Run with `npm test` (plain Node, no app needed).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dedupeKey, looksLikeReceipt, parseReceipt, payeeKey, searchText } from '../src/lib/parse.ts';

const GCASH_EXPRESS_SEND = `
9:41
Express Send
Sent via GCash
JU*N D*LA CR*Z
+63 917 *** 4567
Amount
2,500.00
Total Amount Sent
₱2,500.00
Ref No. 9012 345 678901 Dec 1, 2026 2:45 PM
Done
`;

const GCASH_PAY_QR = `
Pay QR
Paid to
MANG INASAL - SM CITY CEBU
Amount
145.00
Total Amount Paid
PHP 145.00
Ref. No. 1004 223 918274
Nov 28, 2026 12:10 PM
`;

const GCASH_TO_BANK = `
GCash
Send to Bank
Transfer successful
Amount
P1,000.00
Transfer fee
P15.00
Total amount
P1,015.00
Bank
BDO Unibank
Account name
ALING NENA SARI-SARI STORE
Account number
******7788
Ref No.
5512 908 772311
Nov 30, 2026 8:02 AM
`;

const MAYA_SEND = `
Send money
You sent
₱1,500.00
Sent to
Juan Dela Cruz
+63 917 *** 1234
Date
Dec 1, 2026, 03:45 PM
Reference ID
A1B2 C3D4 E5F6
`;

const MAYA_TO_GCASH = `
Maya
Bank transfer
Transfer successful
Amount
₱800.00
Sent to
GCash
Account name
BEN T.
Account number
0917***9876
InstaPay
Reference ID
9F3C 11AB 77D2
Nov 15, 2026 9:30 PM
`;

const BPI_INSTAPAY = `
BPI
Transfer successful
Amount
PHP 2,500.00
To
KUYA BEN TORRES
GCash ****9876
Reference No.
BPIT20261201A7
InstaPay Reference No.
482913
01 Dec 2026 10:15:32 AM
`;

const GOTYME_RECEIVED = `
GoTyme
You received money
Received from
MARIA S.
Amount
₱3,000.00
Transaction ID
GT-88213-55102
11/29/2026 6:20 PM
`;

const MEME = `
when the 13th month pay
hits different
lol 2026
`;

const WALLET_HOME = `
GCash
Available Balance
PHP 4,210.55
Send Pay Bills Borrow
`;

test('GCash Express Send: masked name above the masked number', () => {
  const r = parseReceipt(GCASH_EXPRESS_SEND);
  assert.ok(r);
  assert.equal(r.provider, 'gcash');
  assert.equal(r.amount, 250000);
  assert.equal(r.ref, '9012345678901');
  assert.equal(r.counterparty, 'JU*N D*LA CR*Z');
  assert.equal(r.account, '+63 917 *** 4567');
  assert.equal(r.paidAt, '2026-12-01 14:45');
  assert.equal(r.direction, 'out');
  assert.equal(r.kind, 'Send money');
});

test('GCash Pay QR: merchant after "Paid to", no ₱ sign on the first amount', () => {
  const r = parseReceipt(GCASH_PAY_QR);
  assert.ok(r);
  assert.equal(r.provider, 'gcash');
  assert.equal(r.amount, 14500);
  assert.equal(r.ref, '1004223918274');
  assert.equal(r.counterparty, 'MANG INASAL - SM CITY CEBU');
  assert.equal(r.paidAt, '2026-11-28 12:10');
  assert.equal(r.kind, 'QR payment');
});

test('GCash to bank: principal, fee kept apart, ₱ read as P', () => {
  const r = parseReceipt(GCASH_TO_BANK);
  assert.ok(r);
  assert.equal(r.provider, 'gcash');
  assert.equal(r.amount, 100000);
  assert.equal(r.fee, 1500);
  assert.equal(r.ref, '5512908772311');
  assert.equal(r.counterparty, 'ALING NENA SARI-SARI STORE');
  assert.equal(r.kind, 'Bank transfer');
});

test('Maya Send money: Reference ID with spaces', () => {
  const r = parseReceipt(MAYA_SEND);
  assert.ok(r);
  assert.equal(r.provider, 'maya');
  assert.equal(r.amount, 150000);
  assert.equal(r.ref, 'A1B2C3D4E5F6');
  assert.equal(r.counterparty, 'Juan Dela Cruz');
  assert.equal(r.paidAt, '2026-12-01 15:45');
});

test('Maya to GCash: "GCash" as the destination does not make it a GCash receipt', () => {
  const r = parseReceipt(MAYA_TO_GCASH);
  assert.ok(r);
  assert.equal(r.provider, 'maya');
  assert.equal(r.ref, '9F3C11AB77D2');
  assert.equal(r.amount, 80000);
  assert.equal(r.counterparty, 'BEN T.');
});

test('BPI InstaPay: the bank reference wins over the InstaPay trace number', () => {
  const r = parseReceipt(BPI_INSTAPAY);
  assert.ok(r);
  assert.equal(r.provider, 'bpi');
  assert.equal(r.amount, 250000);
  assert.equal(r.ref, 'BPIT20261201A7');
  assert.equal(r.counterparty, 'KUYA BEN TORRES');
  assert.equal(r.paidAt, '2026-12-01 10:15');
});

test('GoTyme money in', () => {
  const r = parseReceipt(GOTYME_RECEIVED);
  assert.ok(r);
  assert.equal(r.provider, 'gotyme');
  assert.equal(r.direction, 'in');
  assert.equal(r.amount, 300000);
  assert.equal(r.ref, 'GT8821355102');
  assert.equal(r.counterparty, 'MARIA S.');
  assert.equal(r.paidAt, '2026-11-29 18:20');
});

test('Memes and the wallet home screen are not receipts', () => {
  assert.equal(looksLikeReceipt(MEME), false);
  assert.equal(parseReceipt(MEME), null);
  assert.equal(parseReceipt(WALLET_HOME), null);
});

test('OCR misreads in a GCash ref (O for 0, l for 1) are fixed', () => {
  const r = parseReceipt(GCASH_EXPRESS_SEND.replace('9012 345 678901', '9O12 345 6789Ol'));
  assert.ok(r);
  assert.equal(r.ref, '9012345678901');
});

test('The biggest-font figure wins when no label was read', () => {
  const r = parseReceipt([
    { text: 'GCash', height: 30 },
    { text: 'Express Send', height: 20 },
    { text: 'You have ₱50.00 cashback points', height: 14 },
    { text: '₱ 1,250.00', height: 64 },
    { text: '₱ 9.00 promo', height: 14 },
    { text: 'Ref No. 1111 222 333333', height: 14 },
  ]);
  assert.ok(r);
  assert.equal(r.amount, 125000);
});

test('Same receipt twice gives the same key; payee keys ignore formatting', () => {
  const a = parseReceipt(GCASH_EXPRESS_SEND)!;
  const b = parseReceipt(GCASH_EXPRESS_SEND.replace('Done', 'Share'))!;
  assert.equal(dedupeKey(a, 'x'), dedupeKey(b, 'y'));
  assert.equal(dedupeKey(a, 'x'), 'gcash:9012345678901');
  assert.equal(payeeKey('JU*N D*LA CR*Z', '+63 917 *** 4567'), payeeKey('ju*n d*la cr*z', '0917***4567'));
});

test('Search text has the amount the ways people type it', () => {
  const s = searchText({ provider: 'gcash', amount: 250000, paidAt: '2026-12-01 14:45', counterparty: 'JU*N D*LA CR*Z', name: 'Kuya Ben', ref: '9012345678901' });
  for (const q of ['2500', '2,500.00', '2500.00', 'kuya ben', '9012', 'gcash', 'dec 2026']) assert.ok(s.includes(q), q);
});

/* Real GCash → bank (InstaPay) receipt, 2026-12-01. Labels on the left, values right-aligned on the same row.
 * Vision listed some values above their labels, and two-line values around a label centred between them. */
const GCASH_INSTAPAY_TEXT = `
Bank Transfer Complete
Sent via GCash
Successful transactions are credited instantly. You will receive
an update about this transaction in your GCash Inbox.
China Banking
Bank
Corporation
Account No.
•....•2616
MONDARES, CLAIRE
Account Name
ANN, DAM
InstaPay
Transfer Method
mvq21013¿¿mail.com
Receipt sent to
2,000.00
Transfer Amount
+Fee
10.00
Total
P 2,010.00
Date
Oct 06, 2026 01:26 PM
5413271
InstaPay Invoice No.
4045821474001
Ref No.
L 228g (gC02e)
By going digital, you reduce your carbon footprint from
transportation, paper, and plastic.
Powered by instaay
`;

/** The same screen with boxes, the way Vision returns it (1179 px wide; labels at x=60, values end at x=1119). */
const L = 60;
const R = 1119;
const label = (text: string, top: number) => ({ text, top, left: L, width: text.length * 22, height: 44 });
const value = (text: string, top: number) => ({ text, top, left: R - text.length * 22, width: text.length * 22, height: 44 });
const GCASH_INSTAPAY_BOXES = [
  { text: 'Bank Transfer Complete', top: 420, left: 330, width: 520, height: 56 },
  { text: 'Sent via GCash', top: 490, left: 440, width: 300, height: 40 },
  value('China Banking', 700),
  label('Bank', 725),
  value('Corporation', 752),
  label('Account No.', 830),
  value('•....•2616', 832),
  value('MONDARES, CLAIRE', 905),
  label('Account Name', 930),
  value('ANN, DAM', 957),
  value('InstaPay', 1032),
  label('Transfer Method', 1034),
  value('mvq21013¿¿mail.com', 1106),
  label('Receipt sent to', 1108),
  value('2,000.00', 1180),
  label('Transfer Amount', 1182),
  label('+Fee', 1254),
  value('10.00', 1256),
  label('Total', 1330),
  { ...value('P 2,010.00', 1324), height: 56 },
  label('Date', 1404),
  value('Oct 06, 2026 01:26 PM', 1406),
  value('5413271', 1478),
  label('InstaPay Invoice No.', 1480),
  value('4045821474001', 1552),
  label('Ref No.', 1554),
  { text: 'L 228g (gC02e)', top: 1640, left: 500, width: 200, height: 36 },
];

test('GCash → bank with boxes: rows rebuilt, so values beside their labels are read', () => {
  const r = parseReceipt(GCASH_INSTAPAY_BOXES);
  assert.ok(r);
  assert.equal(r.provider, 'gcash');
  assert.equal(r.amount, 200000);
  assert.equal(r.fee, 1000);
  assert.equal(r.ref, '4045821474001');
  assert.equal(r.counterparty, 'MONDARES, CLAIRE ANN, DAM');
  assert.equal(r.account, '•....•2616');
  assert.equal(r.paidAt, '2026-10-06 13:26');
  assert.equal(r.kind, 'Bank transfer');
});

test('GCash → bank as plain text: amount + fee must equal the total, so the fee is not taken as the amount', () => {
  const r = parseReceipt(GCASH_INSTAPAY_TEXT);
  assert.ok(r);
  assert.equal(r.provider, 'gcash');
  assert.equal(r.amount, 200000);
  assert.equal(r.fee, 1000);
  assert.equal(r.ref, '4045821474001');
  assert.equal(r.paidAt, '2026-10-06 13:26');
});

test('A "+₱10.00" figure is never the amount', () => {
  const r = parseReceipt(`
Send Money
Sent via GCash
Amount
+ ₱10.00
₱500.00
Ref No. 1111 222 333333
Dec 1, 2026 9:00 AM
`);
  assert.ok(r);
  assert.equal(r.amount, 50000);
});

test('GCash mask dots read as "o" are put back as dots', () => {
  const r = parseReceipt(`
Express Send
Sent via GCash
Aoo Roo
+63 917 *** 4567
Amount
500.00
Ref No. 2222 333 444444
Dec 2, 2026 9:00 AM
`);
  assert.ok(r);
  assert.equal(r.counterparty, 'A•• R••');
  // Read as dots already, or with 0/O, gives the same name.
  for (const read of ['A•• R••', 'A00 R00', 'AOO ROO', 'Aooo R. Soo']) {
    const s = parseReceipt(`Paid to\n${read}\nAmount\n500.00\nRef No. 2222 333 444444`);
    assert.equal(s?.counterparty, read === 'Aooo R. Soo' ? 'A••• R. S••' : 'A•• R••', read);
  }
  // Other dot shapes OCR returns, a half-read 'Ro•', and dots split off by a space. An o next to a dot is a dot:
  // the app can't tell a real o from a misread dot, so it doesn't make one up.
  for (const read of ['A•• Ro•', 'Aoo Ro•', 'A●● Ro●', 'A∙∙ R∙∙', 'A.. Ro.', 'A ●● R ●●', 'A·· Ro·']) {
    assert.equal(parseReceipt(`Paid to\n${read}\nAmount\n500.00\nRef No. 2222 333 444444`)?.counterparty, 'A•• R••', read);
  }
  assert.equal(parseReceipt(`Paid to\nMa●● R●●\nAmount\n500.00\nRef No. 2222 333 444444`)?.counterparty, 'Ma•• R••');
  // Real names keep their o's.
  for (const name of ['Zoo Cafe', 'Joon Cooper', 'Boo', 'ABC Co.', 'Jo Ann']) {
    assert.equal(parseReceipt(`Paid to\n${name}\nAmount\n500.00\nRef No. 2222 333 444444`)?.counterparty, name);
  }
});
