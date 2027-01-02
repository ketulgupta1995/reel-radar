import JSZip from "jszip";

// A made-up ICICI Bank "Detailed statement" in Excel, laid out like the real one. Each row: date, remarks, paid out, paid in.
export type FakeBankRow = [date: string, remarks: string, out: number, into: number];
export const upiRemarks = (name: string, ref: string) => `UPI/${name}/XXabc@oksbi/UPI/State Bank/${ref}/ICI0123456789abcdef0123456789abcdef`;

export async function iciciXlsx(rows: FakeBankRow[], { from = "01/12/2026", to = "20/12/2026", start = 100000, holder = "ASHA DEMO", skip = -1, newestFirst = false } = {}): Promise<Uint8Array> {
  let left = start;
  let lines: string[][][] = [];
  rows.forEach(([date, remarks, out, into], i) => {
    left = Math.round((left + into - out) * 100) / 100;
    if (i === skip) return;
    // A long remark runs on into a row of its own.
    const [first, more] = remarks.split("\n");
    lines.push([[["B", String(i + 1)], ["C", date], ["D", date], ["F", first], ["G", out.toFixed(2)], ["H", into.toFixed(2)], ["I", left.toFixed(2)]].flat(), ...(more ? [["F", more]] : [])]);
  });
  if (newestFirst) lines = lines.reverse();
  const head = [
    ["B", "DETAILED STATEMENT"],
    ["B", "Account Number", "D", `000401 ( INR )  - ${holder}`],
    ["B", "Transaction Date from", "D", from, "E", "to", "F", to],
    ["B", "S No.", "C", "Value Date", "D", "Transaction Date", "E", "Cheque Number", "F", "Transaction Remarks", "G", "Withdrawal Amount(INR)", "H", "Deposit Amount(INR)", "I", "Balance(INR)"],
  ];
  const strings: string[] = [];
  const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const body = [...head, ...lines.flat(), ["B", "Legends Used in Account Statement"], ["B", "1. INFT - Internal Fund Transfer"]].map((cells, n) => {
    const out: string[] = [];
    for (let i = 0; i < cells.length; i += 2) out.push(`<c r="${cells[i]}${n + 1}" t="s"><v>${strings.push(cells[i + 1]) - 1}</v></c>`);
    return `<row r="${n + 1}">${out.join("")}</row>`;
  });
  const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const zip = new JSZip();
  zip.file("xl/worksheets/sheet1.xml", `<worksheet ${ns}><sheetData>${body.join("")}</sheetData></worksheet>`);
  zip.file("xl/sharedStrings.xml", `<sst ${ns}>${strings.map((s) => `<si><t>${xml(s)}</t></si>`).join("")}</sst>`);
  return zip.generateAsync({ type: "uint8array" });
}
