import { describe, expect, it } from "vitest";
import { zipSync, strToU8 } from "fflate";
import { parseCsv, parseListFile, personalise, readPeople } from "@/lib/lists/parse";
import { batchPeople, saveBatch } from "@/lib/lists/batch";
import { createGuestWorkspace } from "@/lib/auth/guest";
import { suppress } from "@/lib/campaigns/service";

const xlsx = (rows: (string | number)[][]) => {
  const cells = rows.map((r, i) => `<row r="${i + 1}">${r.map((v, c) => `<c r="${String.fromCharCode(65 + c)}${i + 1}" ${typeof v === "number" ? `><v>${v}</v>` : `t="inlineStr"><is><t>${v}</t></is>`}</c>`).join("")}</row>`).join("");
  return Buffer.from(zipSync({
    "[Content_Types].xml": strToU8(`<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`),
    "_rels/.rels": strToU8(`<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    "xl/workbook.xml": strToU8(`<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8(`<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`),
    "xl/worksheets/sheet1.xml": strToU8(`<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${cells}</sheetData></worksheet>`),
  }));
};

describe("list upload", () => {
  it("reads headings, quotes, duplicates and bad rows from a CSV", () => {
    const csv = 'Name,E-mail,Mobile\n"Asha, K",ASHA@Example.com,98765 43210\nRavi,not-an-email,\nAsha again,asha@example.com,\n,,\nMeera,,+44 7700 900123\n';
    const { people, skipped } = readPeople(parseCsv(csv));
    expect(people.map((p) => [p.name, p.email, p.phone])).toEqual([["Asha, K", "asha@example.com", "919876543210"], ["Meera", null, "447700900123"]]);
    expect(skipped.map((s) => s.why)).toEqual(["No valid email address or phone number", "Duplicate"]);
  });
  it("finds columns without headings", () => {
    const { people } = readPeople([["Ravi", "ravi@example.com", "9876543210"], ["Sam", "sam@example.com", "9123456780"]]);
    expect(people.map((p) => [p.name, p.email, p.phone])).toEqual([["Ravi", "ravi@example.com", "919876543210"], ["Sam", "sam@example.com", "919123456780"]]);
  });
  it("reads a real .xlsx file, including phone numbers stored as numbers", async () => {
    const { people } = await parseListFile({ name: "contacts.xlsx", bytes: xlsx([["Name", "Email", "Phone"], ["Asha", "asha@example.com", 9876543210], ["Ravi", "ravi@example.com", "98123 45678"]]) });
    expect(people.map((p) => [p.name, p.email, p.phone])).toEqual([["Asha", "asha@example.com", "919876543210"], ["Ravi", "ravi@example.com", "919812345678"]]);
  });
  it("refuses wrong file types, empty files and oversized lists", async () => {
    await expect(parseListFile({ name: "x.pdf", bytes: Buffer.from("x") })).rejects.toThrow("Excel");
    await expect(parseListFile({ name: "x.csv", bytes: Buffer.from("Name,Email\nA,bad\n") })).rejects.toThrow("No valid");
    const big = "Name,Email\n" + Array.from({ length: 2001 }, (_, i) => `P${i},p${i}@example.com`).join("\n");
    await expect(parseListFile({ name: "x.csv", bytes: Buffer.from(big) })).rejects.toThrow("up to 2000");
  });
  it("keeps typed text safe and fills names", () => {
    expect(personalise("Hi {name}, {full_name}", "Asha Rao")).toBe("Hi Asha, Asha Rao");
    expect(personalise("Hi {name}", "")).toBe("Hi there");
  });
  it("saves a batch in the user's own workspace and skips suppressed addresses", async () => {
    const a = await createGuestWorkspace("example.com", ""), b = await createGuestWorkspace("example.net", "");
    await suppress(a.workspace.id, "gone@example.com", "unsubscribe", "test");
    const { batch, suppressed } = await saveBatch(a.workspace.id, a.company.id, [
      { name: "Asha", email: "asha@example.com", phone: "919876543210" }, { name: "Gone", email: "gone@example.com", phone: null }, { name: "Only Phone", email: null, phone: "919812345678" }]);
    expect(suppressed).toBe(1);
    const mine = await batchPeople(a.workspace.id, batch);
    expect(mine.map((r) => r.lead.name)).toEqual(["Asha", "Only Phone"]);
    expect(mine[0].contact?.emailStatus).toBe("UNKNOWN");
    expect(await batchPeople(b.workspace.id, batch)).toHaveLength(0);
  });
});
