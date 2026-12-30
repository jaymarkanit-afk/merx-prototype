// Makes the Settings exports into files with the same libraries the old page used, loaded from
// js/vendor only when someone exports, so the app does not carry 2 MB it rarely needs.
import xlsxUrl from "../../../js/vendor/xlsx.full.min.js?url";
import jspdfUrl from "../../../js/vendor/jspdf.umd.min.js?url";
import autotableUrl from "../../../js/vendor/jspdf.plugin.autotable.min.js?url";
import notoUrl from "../../../js/vendor/noto-sans-font.js?url";
import { formatPeso } from "../../domain/money";
import type { Sheet } from "../../domain/exports";

type Cell = { v: unknown; z?: string };
type WorkSheet = Record<string, unknown> & { "!ref"?: string };
type Xlsx = {
  utils: {
    book_new(): unknown;
    aoa_to_sheet(rows: unknown[][]): WorkSheet;
    book_append_sheet(book: unknown, sheet: WorkSheet, name: string): void;
    encode_cell(cell: { r: number; c: number }): string;
    encode_range(range: { s: { r: number; c: number }; e: { r: number; c: number } }): string;
    decode_range(ref: string): { e: { r: number } };
  };
  writeFile(book: unknown, name: string, options?: { bookType: string }): void;
};
type Pdf = {
  internal: { pageSize: { getWidth(): number; getHeight(): number } };
  lastAutoTable: { finalY: number };
  addFileToVFS(name: string, data: string): void;
  addFont(file: string, name: string, style: string): void;
  setFont(name: string): void;
  setFontSize(size: number): void;
  setTextColor(...rgb: number[]): void;
  setFillColor(...rgb: number[]): void;
  roundedRect(
    x: number,
    y: number,
    w: number,
    h: number,
    rx: number,
    ry: number,
    style: string,
  ): void;
  addImage(data: string, format: string, x: number, y: number, w: number, h: number): void;
  text(text: string, x: number, y: number, options?: { align: string }): void;
  getNumberOfPages(): number;
  autoTable(options: Record<string, unknown>): void;
  save(name: string): void;
};
type Vendor = Window & {
  XLSX?: Xlsx;
  jspdf?: { jsPDF: new (options: Record<string, string>) => Pdf };
  miniMartNotoSans?: string;
};

const loaded = new Map<string, Promise<void>>();
function load(url: string): Promise<void> {
  const known = loaded.get(url);
  if (known) return known;
  const promise = new Promise<void>((done, fail) => {
    const script = document.createElement("script");
    script.src = url;
    script.onload = () => done();
    script.onerror = () => fail(new Error(`Could not load ${url}`));
    document.head.append(script);
  });
  loaded.set(url, promise);
  return promise;
}

async function xlsx(): Promise<Xlsx> {
  await load(xlsxUrl);
  const lib = (window as Vendor).XLSX;
  if (!lib) throw new Error("The Excel library did not load.");
  return lib;
}

/** The old reportWorkbook's sheets: frozen header, filter, widths and peso and percent cells. */
export async function downloadExcel(sheets: Sheet[], fileName: string): Promise<void> {
  const XLSX = await xlsx();
  const book = XLSX.utils.book_new();
  for (const spec of sheets) {
    const sheet = XLSX.utils.aoa_to_sheet(spec.rows);
    const lastRow = sheet["!ref"] ? XLSX.utils.decode_range(sheet["!ref"]).e.r : 0;
    sheet["!freeze"] = { xSplit: 0, ySplit: 1 };
    sheet["!autofilter"] = {
      ref: XLSX.utils.encode_range({
        s: { r: 0, c: 0 },
        e: { r: Math.max(0, lastRow), c: spec.widths.length - 1 },
      }),
    };
    sheet["!cols"] = spec.widths.map((width) => ({ wch: width }));
    if (spec.name === "Sales") sheet["!rows"] = [{ hpt: 22 }];
    for (let row = 1; row <= spec.moneyRows; row += 1) {
      for (const column of spec.money) {
        const cell = sheet[XLSX.utils.encode_cell({ r: row, c: column })] as Cell | undefined;
        // Sales and items format only numbers; products format every cost and price.
        if (cell && (spec.name === "Products" || typeof cell.v === "number")) cell.z = "₱#,##0.00";
      }
      for (const column of spec.percent) {
        const cell = sheet[XLSX.utils.encode_cell({ r: row, c: column })] as Cell | undefined;
        if (cell) cell.z = "0.00%";
      }
    }
    XLSX.utils.book_append_sheet(book, sheet, spec.name);
  }
  XLSX.writeFile(book, fileName, { bookType: "xlsx" });
}

/** The inventory history file: one sheet, with the old column widths. */
export async function downloadHistory(rows: unknown[][], fileName: string): Promise<void> {
  const XLSX = await xlsx();
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet["!cols"] = [22, 30, 16, 14, 14, 18, 24, 26].map((wch) => ({ wch }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Inventory History");
  XLSX.writeFile(book, fileName);
}

export type PdfHeader = {
  storeName: string;
  contact: string;
  /** The address of a PNG picture (src/config/store.ts). */
  logoUrl: string;
  title: string;
  range: string;
  generated: string;
};

/** A PNG file as a data URL for the PDF, or "" if it cannot be read (the PDF is made without it). */
async function pngDataUrl(url: string): Promise<string> {
  try {
    const blob = await (await fetch(url)).blob();
    return await new Promise<string>((done) => {
      const reader = new FileReader();
      reader.onload = () => done(typeof reader.result === "string" ? reader.result : "");
      reader.onerror = () => done("");
      reader.readAsDataURL(blob);
    });
  } catch {
    return "";
  }
}

/** The old exportPdfReport: the store header, a summary for sales, and the table. */
export async function downloadPdf(
  sheet: Sheet,
  header: PdfHeader,
  fileName: string,
  missingCostSales: number,
): Promise<void> {
  await load(jspdfUrl);
  await load(autotableUrl);
  await load(notoUrl);
  const vendor = window as Vendor;
  if (!vendor.jspdf || !vendor.miniMartNotoSans) throw new Error("The PDF library did not load.");
  const sales = sheet.name === "Sales";
  const doc = new vendor.jspdf.jsPDF({
    orientation: sales ? "landscape" : "portrait",
    unit: "mm",
    format: "a4",
  });
  doc.addFileToVFS("NotoSans-Regular.ttf", vendor.miniMartNotoSans);
  doc.addFont("NotoSans-Regular.ttf", "NotoSans", "normal");
  doc.setFont("NotoSans");
  const pageWidth = doc.internal.pageSize.getWidth();
  let headerY = 14;
  const logo = await pngDataUrl(header.logoUrl);
  if (logo) {
    try {
      doc.addImage(logo, "PNG", 14, 8, 18, 18);
      headerY = 12;
    } catch {
      // The report is still made without the logo, as on the old page.
    }
  }
  const left = logo ? 36 : 14;
  doc.setFontSize(15);
  doc.setTextColor(24, 35, 29);
  doc.text(header.storeName, left, headerY);
  doc.setFontSize(8);
  doc.setTextColor(80, 88, 83);
  if (header.contact) doc.text(header.contact, left, headerY + 6);
  doc.setFontSize(12);
  doc.setTextColor(24, 35, 29);
  doc.text(header.title, 14, 32);
  doc.setFontSize(8);
  doc.setTextColor(80, 88, 83);
  doc.text(`Range: ${header.range}`, 14, 38);
  doc.text(`Generated on: ${header.generated}`, pageWidth - 14, 38, { align: "right" });
  const footer = (data: { pageNumber: number }) => {
    doc.setFontSize(8);
    doc.setTextColor(80, 88, 83);
    doc.text(header.storeName, 14, doc.internal.pageSize.getHeight() - 8);
    doc.text(
      `Page ${data.pageNumber} of ${doc.getNumberOfPages()}`,
      pageWidth / 2,
      doc.internal.pageSize.getHeight() - 8,
      { align: "center" },
    );
  };
  const [head = [], ...sheetRows] = sheet.rows;
  // The PDF shows text as it is; only a spreadsheet needs the quote before = + - @.
  const rest = sheetRows.map((row) =>
    row.map((cell) => (typeof cell === "string" && /^'[=+\-@]/.test(cell) ? cell.slice(1) : cell)),
  );
  if (sales) {
    const transactions = rest.slice(0, -1);
    const totals = rest.at(-1) ?? [];
    const payment = head.length === 7;
    const profitColumn = payment ? 6 : 4;
    const money = (value: unknown) => (typeof value === "number" ? formatPeso(value) : "—");
    const summaryY = 45;
    doc.setFillColor(245, 247, 244);
    doc.roundedRect(14, summaryY, pageWidth - 28, 17, 2, 2, "F");
    doc.setFontSize(8);
    const summary = [
      ["Transactions", String(transactions.length)],
      ["Items sold", String(totals[2] ?? 0)],
      ["Total revenue", money(totals[3])],
      ["Total profit", money(totals[profitColumn])],
    ];
    summary.forEach(([label, value], index) => {
      const x = 18 + index * ((pageWidth - 36) / summary.length);
      doc.setTextColor(80, 88, 83);
      doc.text(label ?? "", x, summaryY + 6);
      doc.setTextColor(24, 35, 29);
      doc.text(value ?? "", x, summaryY + 12);
    });
    const pdfHead = ["Date & time", "Receipt #", "Items", "Total"];
    if (payment) pdfHead.push("Cash", "Change");
    pdfHead.push("Profit");
    // The receipt column shows the last 8 characters of the sale id, as on the old page.
    const body = rest.map((row, index) =>
      row.map((cell, column) => {
        if (column === 1)
          return index === rest.length - 1
            ? ""
            : String(cell ?? "")
                .slice(-8)
                .toUpperCase() || "—";
        if (column >= 3) return money(cell);
        return cell ?? "";
      }),
    );
    const numeric = [2, 3, ...(payment ? [4, 5] : []), profitColumn];
    const columnStyles: Record<number, Record<string, unknown>> = {
      0: { cellWidth: 39 },
      1: { cellWidth: 22 },
    };
    numeric.forEach((column) => {
      columnStyles[column] = { halign: "right" };
    });
    doc.autoTable({
      startY: 66,
      head: [pdfHead],
      body,
      theme: "striped",
      margin: { left: 14, right: 14, bottom: 16 },
      styles: {
        font: "NotoSans",
        fontSize: 7,
        cellPadding: 2.2,
        overflow: "linebreak",
        textColor: [65, 72, 67],
        lineColor: [225, 230, 226],
        lineWidth: 0.15,
      },
      headStyles: {
        fillColor: [24, 35, 29],
        textColor: [255, 255, 255],
        fontStyle: "normal",
        halign: "left",
      },
      columnStyles,
      didParseCell: (data: {
        section: string;
        column: { index: number };
        row: { index: number };
        cell: { text: string[]; styles: Record<string, unknown> };
      }) => {
        if (data.section === "head" && numeric.includes(data.column.index))
          data.cell.styles.halign = "right";
        if (data.row.index === body.length - 1) {
          data.cell.styles.fontStyle = "bold";
          data.cell.styles.fillColor = [232, 237, 233];
        }
        if (data.cell.text[0] === "—") data.cell.styles.textColor = [130, 136, 132];
      },
      rowPageBreak: "avoid",
      didDrawPage: footer,
    });
    if (missingCostSales) {
      doc.setFontSize(7);
      doc.setTextColor(100, 106, 101);
      doc.text(
        `Profit excludes ${missingCostSales} sale${missingCostSales === 1 ? "" : "s"} with no cost data.`,
        14,
        doc.lastAutoTable.finalY + 7,
      );
    }
  } else {
    const products = sheet.name === "Products";
    const pdfHead = products
      ? ["Name", "Category", "Cost (PHP)", "Price (PHP)", "Margin %", "Stock", "Low stock"]
      : head.map(String);
    const body = rest.map((row) =>
      products
        ? [
            row[0],
            row[1],
            typeof row[2] === "number" ? formatPeso(row[2]) : "—",
            formatPeso(row[3]),
            typeof row[4] === "number" ? `${(row[4] * 100).toFixed(1)}%` : "—",
            row[5],
            row[6],
          ]
        : row,
    );
    doc.autoTable({
      startY: 45,
      head: [pdfHead],
      body,
      theme: "striped",
      margin: { left: 14, right: 14, bottom: 16 },
      styles: {
        font: "NotoSans",
        fontSize: 7,
        cellPadding: 2,
        overflow: "linebreak",
        textColor: [65, 72, 67],
      },
      headStyles: { fillColor: [24, 35, 29], textColor: 255 },
      didDrawPage: footer,
    });
  }
  doc.save(fileName);
}
