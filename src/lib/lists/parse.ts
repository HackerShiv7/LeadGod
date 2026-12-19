import { toE164 } from "@/lib/whatsapp/phone";

export const MAX_PEOPLE = 2000;
export type Person = { name: string; email: string | null; phone: string | null };
export type Parsed = { people: Person[]; skipped: { row: number; why: string }[] };

const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
const cell = (v: unknown) => (v == null ? "" : v instanceof Date ? "" : String(v).trim());

/** Reads comma, semicolon or tab separated text, with quotes. */
export function parseCsv(text: string): string[][] {
  const t = text.replace(/^﻿/, "");
  const sep = [",", ";", "\t"].map((s) => [s, (t.split("\n", 1)[0].split(s).length)] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [], cur = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === sep) { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; row.push(cur); rows.push(row); row = []; cur = ""; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

const isPhone = (s: string) => { const d = s.replace(/\D/g, ""); return d.length >= 9 && d.length <= 15 && /^[\d\s+()\-.]+$/.test(s); };

/** Finds the name, email and phone columns from the headings, or from what the cells look like when there are no headings. */
export function readPeople(grid: unknown[][]): Parsed {
  const rows = grid.map((r) => r.map(cell)).filter((r) => r.some(Boolean));
  if (!rows.length) return { people: [], skipped: [] };
  const width = Math.max(...rows.map((r) => r.length));
  const head = rows[0].map((h) => h.toLowerCase());
  const find = (re: RegExp) => head.findIndex((h) => re.test(h));
  let email = find(/e-?mail/), phone = find(/phone|mobile|whats ?app|contact (no|number)|cell|\bnumber\b|\bmob\b/), name = find(/^(full ?name|name|contact( person| name)?|customer|client|person)\b/);
  let body = rows.slice(1);
  const looksLikeHeader = email >= 0 || phone >= 0 || name >= 0;
  if (!looksLikeHeader) {
    body = rows;
    const score = (test: (s: string) => boolean) => Array.from({ length: width }, (_, c) => body.filter((r) => test(r[c] ?? "")).length);
    const e = score((s) => EMAIL.test(s)), p = score((s) => isPhone(s));
    email = e.some((n) => n) ? e.indexOf(Math.max(...e)) : -1;
    phone = p.some((n) => n) ? p.indexOf(Math.max(...p)) : -1;
    name = Array.from({ length: width }, (_, c) => c).find((c) => c !== email && c !== phone && body.some((r) => r[c])) ?? -1;
  } else if (name < 0) {
    name = head.findIndex((_, c) => c !== email && c !== phone);
  }
  const people: Person[] = [], skipped: Parsed["skipped"] = [], seen = new Set<string>();
  body.forEach((r, i) => {
    const line = i + (looksLikeHeader ? 2 : 1);
    const e = email >= 0 ? (r[email] ?? "").toLowerCase() : "";
    const rawPhone = phone >= 0 ? (r[phone] ?? "") : "";
    const p = rawPhone ? toE164(rawPhone) : null;
    const goodEmail = EMAIL.test(e) ? e : null;
    if (!goodEmail && !p) return void skipped.push({ row: line, why: e || rawPhone ? "No valid email address or phone number" : "Empty row" });
    const key = goodEmail ?? `p${p}`;
    if (seen.has(key) || (p && seen.has(`p${p}`))) return void skipped.push({ row: line, why: "Duplicate" });
    seen.add(key); if (p) seen.add(`p${p}`);
    const nm = (name >= 0 ? r[name] : "") || (goodEmail ? goodEmail.split("@")[0] : "");
    people.push({ name: nm.slice(0, 120), email: goodEmail, phone: p });
  });
  return { people, skipped };
}

/** An uploaded Excel (.xlsx) or CSV file, as people. Throws a plain message the user can act on. */
export async function parseListFile(file: { name: string; bytes: Buffer }): Promise<Parsed> {
  let grid: unknown[][];
  if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import("read-excel-file/node");
    try { grid = (await readSheet(file.bytes)) as unknown[][]; } catch { throw new Error("That Excel file could not be read. Save it as .xlsx or .csv and try again."); }
  } else if (/\.(csv|txt)$/i.test(file.name)) grid = parseCsv(file.bytes.toString("utf8"));
  else throw new Error("Upload an Excel (.xlsx) or CSV file. Older .xls files: open and Save As .xlsx.");
  const out = readPeople(grid);
  if (!out.people.length) throw new Error("No valid email addresses or phone numbers were found. Use columns named Name, Email and Phone.");
  if (out.people.length > MAX_PEOPLE) throw new Error(`Upload up to ${MAX_PEOPLE} people at a time. This file has ${out.people.length}.`);
  return out;
}

/** Fills {name} and {first_name} for one person. Anything else the user typed stays as it is. */
export function personalise(text: string, name: string): string {
  const first = name.trim().split(/\s+/)[0] || "there";
  return text.replaceAll("{first_name}", first).replaceAll("{name}", first).replaceAll("{full_name}", name.trim() || "there");
}
