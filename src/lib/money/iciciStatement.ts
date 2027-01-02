// Reads the Excel file of an ICICI Bank savings account ("Detailed statement" in net banking) in the browser.
//
// Above the payments are the search it was made with and the account holder's name; each payment is then a row of text:
//   S No. | Value Date | Transaction Date | Cheque Number | Transaction Remarks | Withdrawal | Deposit | Balance
// The remarks are codes, like "UPI/BLINKIT/XXaytm@hdfcban/Blinkit Pa/HDFC BANK/600000000001/ICI06a7…": how it was paid, a
// name cut to 10 letters, and for UPI the same 12-digit number Google Pay and Paytm print. Long remarks can run on into a
// row of their own. There are no times.

import type { Statement, StatementRow } from "./gpayStatement";

const MAX_XLSX_BYTES = 5 * 1024 * 1024;
const MAX_SHEET_CHARS = 30_000_000;
const WRONG = "This isn’t an ICICI account statement.";

type Cells = Record<string, string>; // by column letter

async function readSheet(bytes: Uint8Array): Promise<Cells[]> {
  if (bytes.length > MAX_XLSX_BYTES) throw new Error("That file is too large to be a statement.");
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(bytes).catch(() => {
    throw new Error("This Excel file is damaged.");
  });
  const xml = async (path: string) => {
    const text = await zip.file(path)?.async("string");
    if (text === undefined) return null;
    if (text.length > MAX_SHEET_CHARS) throw new Error("That file is too large to be a statement.");
    return new DOMParser().parseFromString(text, "application/xml");
  };
  const textOf = (el: Element) => [...el.getElementsByTagName("t")].map((t) => t.textContent ?? "").join("");
  const shared = [...((await xml("xl/sharedStrings.xml"))?.getElementsByTagName("si") ?? [])].map(textOf);
  const path = Object.keys(zip.files).filter((p) => /^xl\/worksheets\/[^/]+\.xml$/.test(p)).sort()[0];
  const sheet = path ? await xml(path) : null;
  return [...(sheet?.getElementsByTagName("row") ?? [])].map((row) => {
    const cells: Cells = {};
    for (const c of row.getElementsByTagName("c")) {
      const column = (c.getAttribute("r") ?? "").replace(/\d/g, "");
      const value = c.getElementsByTagName("v")[0]?.textContent ?? "";
      const type = c.getAttribute("t");
      const text = type === "s" ? shared[Number(value)] ?? "" : type === "inlineStr" ? textOf(c) : value;
      if (text.trim()) cells[column] = text;
    }
    return cells;
  });
}

// "28/12/2026", or the day number Excel keeps when a cell was turned into a date.
function dateIn(text = ""): string | null {
  const m = text.trim().match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const serial = Number(text);
  return serial > 40000 && serial < 80000 ? new Date(Math.round((serial - 25569) * 86400000)).toISOString().slice(0, 10) : null;
}
const rupees = (text = "") => Number(text.replace(/[,\s]/g, "")) || 0;

const CODES = /^(upi|bil|neft|rtgs|imps|inft|inf|mmt|ach|nach|ecs|vps|ips|iin|bpay|bbps|onl|rchg|top|payc|eba|clg|imb|lin|self|dr|cr)$/i;
// The name in the remarks: the first part that is neither a code nor a reference number.
function nameIn(remarks: string): string {
  const parts = remarks.split(/^(?:NEFT|RTGS|IMPS)-/i.test(remarks) ? "-" : "/").map((p) => p.trim());
  const name = parts.find((p) => /[a-z]{2}/i.test(p) && !CODES.test(p) && !p.includes("@") && !/\d{6}|^\w*\d\w*$/.test(p));
  return (name ?? remarks.trim()).slice(0, 80);
}

// What the remarks say a row is.
export function readRemarks(remarks: string, direction: StatementRow["direction"]): Pick<StatementRow, "name" | "what" | "cut"> & { upi?: string } {
  const out = direction === "out";
  const upi = /^(?:UPI|MMT\/IMPS)\//i.test(remarks) ? remarks.match(/\/(\d{12})(?:\/|$)/)?.[1] : undefined;
  if (/:\s*Int\.?\s?Pd\b/i.test(remarks) || /^Int\.?\s?Pd\b/i.test(remarks)) return { name: "Savings interest", what: "interest" };
  if (/\b(TRF (TO|FROM) FD|FD no\b|FD CLOS|CLOSURE PROCEEDS)/i.test(remarks)) return { name: out ? "Fixed deposit" : "Fixed deposit closed", what: "fd" };
  if (/\bCC BillPay|CREDIT CARD/i.test(remarks) && out) return { name: "Credit card bill", what: "card" };
  if (/^(VAT|MAT|NFS|CCWD|ATM|CASH WDL)\b/i.test(remarks) && out) return { name: "Cash taken out", what: "cash" };
  if (/(^|\/)(DTAX|IDTX)\b/i.test(remarks) && out) return { name: "Tax payment", what: "tax", ...(upi && { upi }) };
  if (/\/INFT\/[^/]*\/Self\b/i.test(remarks)) return { name: "Your own account", what: "self" };
  const name = nameIn(remarks);
  if (!out && /\b(PAYROLL|SALARY)/i.test(remarks)) return { name, what: "salary" };
  return { name, ...(upi && { upi }), ...(name.length >= 9 && name.length <= 10 && { cut: true as const }) };
}

export async function parseIcici(bytes: Uint8Array): Promise<Statement> {
  const sheet = await readSheet(bytes);
  const at = sheet.findIndex((r) => Object.values(r).some((v) => /transaction remarks/i.test(v)) && Object.values(r).some((v) => /^balance/i.test(v.trim())));
  if (at < 0) throw new Error(WRONG);
  const column = (name: RegExp) => Object.keys(sheet[at]).find((c) => name.test(sheet[at][c].trim())) ?? "";
  const [when, value, remarks, paid, got, left] = [/^transaction date/i, /^value date/i, /^transaction remarks/i, /^withdrawal/i, /^deposit/i, /^balance/i].map(column);
  const statement: Statement = { app: "icici", rows: [] };

  for (const r of sheet.slice(0, at)) {
    const texts = Object.values(r).map((t) => t.trim());
    if (/^account number/i.test(texts[0] ?? "")) statement.holder = texts.slice(1).join(" ").match(/-\s*([A-Za-z][A-Za-z .]+)$/)?.[1].trim();
    if (/^transaction date from/i.test(texts[0] ?? "")) {
      const [from, to] = texts.slice(1).map(dateIn).filter((d) => d !== null);
      if (from && to) statement.period = { from, to };
    }
  }

  type Raw = { date: string; remarks: string; out: number; in: number; balance: number };
  const raws: Raw[] = [];
  for (const r of sheet.slice(at + 1)) {
    const date = dateIn(r[when]) ?? dateIn(r[value]);
    if (date) raws.push({ date, remarks: r[remarks] ?? "", out: rupees(r[paid]), in: rupees(r[got]), balance: rupees(r[left]) });
    else if (r[remarks] && raws.length && Object.keys(r).length === 1) raws[raws.length - 1].remarks += r[remarks];
    else if (Object.keys(r).length) break; // the legend under the list
  }
  const paise = (n: number) => Math.round(n * 100);
  // Each balance has to follow from the one before, whichever way the list runs. Where it doesn't, a row is missing.
  const follows = (a: Raw, b: Raw) => paise(a.balance) + paise(b.in) - paise(b.out) === paise(b.balance);
  const breaks = (list: Raw[]) => list.flatMap((r, i) => (i && !follows(list[i - 1], r) ? [r.date] : []));
  const [down, up] = [breaks(raws), breaks([...raws].reverse())];
  const off = up.length < down.length ? up : down;
  statement.adds = !off.length;
  if (off.length) statement.breakAt = off[0];

  // A failed UPI payment comes back under the number it went out with, and is a payment of its own.
  const sent = new Set(raws.filter((r) => r.out > 0).map((r) => readRemarks(r.remarks, "out").upi));
  for (const r of raws) {
    const direction = r.out > 0 ? "out" : "in";
    const amount = r.out || r.in;
    if (!amount) continue;
    const { upi, ...what } = readRemarks(r.remarks, direction);
    // Only UPI has a number of its own; for the rest, the day, amount and balance together never come twice.
    statement.rows.push({ date: r.date, time: "", direction, ...what, upi: upi ? (direction === "in" && (sent.has(upi) || /\bREV(ERSAL)?\b|RVSL/i.test(r.remarks)) ? `${upi}:back` : upi) : `icici:${r.date}:${amount}:${r.balance}`, account: "ICICI Bank", amount });
  }
  if (!statement.rows.length) throw new Error("No payments found in this ICICI statement.");
  return statement;
}
