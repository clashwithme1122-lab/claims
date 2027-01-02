import { useMemo, useState, type ChangeEvent } from "react";
import * as XLSX from "xlsx";
import { Download, FileSpreadsheet, Upload, X } from "lucide-react";
import { formatAud, type ContractLine } from "./claim-model";

type Mode = "replace" | "append";
type ParsedSheet = { rows: ContractLine[]; errors: string[]; sourceRows: number };

const normalize = (value: unknown) => String(value ?? "").trim().toLowerCase().replace(/[%()]/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
const headerWords = {
  ref: ["ref", "reference", "item ref", "item number", "line number", "code"],
  description: ["description", "work item", "item description", "scope", "contract work", "contract works", "work description"],
  value: ["value ex gst", "value excluding gst", "contract value", "amount ex gst", "amount excluding gst", "amount", "when complete", "value", "price"],
  notes: ["notes", "note", "remarks", "comments"],
  openingPercent: ["opening", "opening percent", "opening progress", "progress", "progress of work", "percent complete", "completed"],
};
function columnIndex(headers: string[], names: string[]) {
  return headers.findIndex(header => names.some(name => header === normalize(name)));
}
function decimal(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  let text = String(value ?? "").trim().replace(/[\s$ ]/g, "").replace(/−/g, "-");
  if (!text) return null;
  const negative = /^\(.*\)$/.test(text);
  if (negative) text = text.slice(1, -1);
  const comma = text.lastIndexOf(",");
  const period = text.lastIndexOf(".");
  if (comma >= 0 && period >= 0) {
    text = comma > period ? text.replace(/\./g, "").replace(",", ".") : text.replace(/,/g, "");
  } else if (comma >= 0) {
    text = /,\d{1,2}$/.test(text) ? text.replace(",", ".") : text.replace(/,/g, "");
  }
  const parsed = Number(text);
  return Number.isFinite(parsed) ? (negative ? -parsed : parsed) : null;
}
function parseSheet(sheet: XLSX.WorkSheet, firstGeneratedRef = 1): ParsedSheet {
  const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false, defval: "", blankrows: false });
  const headerRow = grid.findIndex((row, index) => index < 25 && columnIndex(row.map(normalize), headerWords.description) >= 0 && columnIndex(row.map(normalize), headerWords.value) >= 0);
  if (headerRow < 0) return { rows: [], errors: ["Couldn't find Description and Value columns in the first 25 rows."], sourceRows: 0 };
  const headers = grid[headerRow].map(normalize);
  const columns = {
    ref: columnIndex(headers, headerWords.ref),
    description: columnIndex(headers, headerWords.description),
    value: columnIndex(headers, headerWords.value),
    notes: columnIndex(headers, headerWords.notes),
    openingPercent: columnIndex(headers, headerWords.openingPercent),
  };
  const rows: ContractLine[] = [];
  const errors: string[] = [];
  const refs = new Set<string>();
  let sourceRows = 0;
  for (let index = headerRow + 1; index < grid.length; index++) {
    const cells = grid[index];
    if (cells.every(cell => String(cell ?? "").trim() === "")) continue;
    sourceRows++;
    const excelRow = index + 1;
    const description = String(cells[columns.description] ?? "").trim();
    const ref = columns.ref >= 0 ? String(cells[columns.ref] ?? "").trim() : "";
    const value = decimal(cells[columns.value]);
    const openingCell = columns.openingPercent >= 0 ? String(cells[columns.openingPercent] ?? "").trim() : "";
    const openingValue = openingCell ? decimal(openingCell.replace(/%/g, "")) : 0;
    const rowErrors: string[] = [];
    if (!description) rowErrors.push("Description is blank");
    if (value === null) rowErrors.push("Value must be a number");
    if (value !== null && value < 0) rowErrors.push("Value cannot be negative");
    if (openingValue === null || openingValue < 0 || openingValue > 100) rowErrors.push("Opening % must be between 0 and 100");
    const resolvedRef = ref || String(firstGeneratedRef + sourceRows - 1).padStart(2, "0");
    const refKey = resolvedRef.toLowerCase();
    if (refs.has(refKey)) rowErrors.push(`Reference “${resolvedRef}” is duplicated`);
    refs.add(refKey);
    if (rowErrors.length) errors.push(`Row ${excelRow}: ${rowErrors.join(", ")}.`);
    if (description && value !== null && value >= 0 && openingValue !== null && openingValue >= 0 && openingValue <= 100 && !rowErrors.some(issue => issue.startsWith("Reference"))) {
      rows.push({ id: crypto.randomUUID(), ref: resolvedRef, description, value: Math.round(value * 100) / 100, notes: columns.notes >= 0 ? String(cells[columns.notes] ?? "").trim() : "", openingPercent: openingValue });
    }
  }
  if (!sourceRows) errors.push("No work line rows were found below the header.");
  return { rows, errors, sourceRows };
}

function downloadTemplate() {
  const workbook = XLSX.utils.book_new();
  const lines = XLSX.utils.aoa_to_sheet([["Reference", "Description", "Value (ex GST)", "Notes", "Opening %"]]);
  lines["!cols"] = [{ wch: 16 }, { wch: 44 }, { wch: 20 }, { wch: 36 }, { wch: 16 }];
  lines["!autofilter"] = { ref: "A1:E1" };
  XLSX.utils.book_append_sheet(workbook, lines, "Contract Lines");
  const instructions = XLSX.utils.aoa_to_sheet([
    ["CONTRACT LINE IMPORT"],
    ["Use the Contract Lines worksheet for your work breakdown."],
    ["Description and Value (ex GST) are required."],
    ["Reference, Notes and Opening % are optional."],
    ["Opening % accepts a number from 0 to 100. Format it as a percentage or enter 25 for 25%."],
    ["Use one contract work item per row. Remove blank or subtotal rows before import."],
    ["Currency symbols and thousands separators are supported in Value."],
  ]);
  instructions["!cols"] = [{ wch: 106 }];
  XLSX.utils.book_append_sheet(workbook, instructions, "Instructions");
  XLSX.writeFile(workbook, "contract-lines-template.xlsx");
}

export function ContractLineExcelImport({ existing, onClose, onImport }: { existing: ContractLine[]; onClose: () => void; onImport: (rows: ContractLine[], mode: Mode) => void }) {
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [sheetName, setSheetName] = useState("");
  const [mode, setMode] = useState<Mode>("replace");
  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState<ParsedSheet | null>(null);
  const [error, setError] = useState("");
  const parse = (book: XLSX.WorkBook, name: string, requestedMode: Mode = mode) => {
    const sheet = book.Sheets[name];
    if (!sheet) { setParsed(null); setError("The selected worksheet couldn't be read."); return; }
    setSheetName(name);
    const result = parseSheet(sheet, requestedMode === "append" ? existing.length + 1 : 1);
    setParsed(result);
    setError("");
  };
  const read = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError(""); setParsed(null); setFileName(file.name);
    try {
      const book = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: false });
      if (!book.SheetNames.length) throw new Error("This file has no worksheets.");
      setWorkbook(book);
      parse(book, book.SheetNames[0]);
    } catch (readError) {
      setWorkbook(null);
      setError(readError instanceof Error ? readError.message : "This Excel file couldn't be read.");
    }
  };
  const issues = useMemo(() => {
    if (!parsed || mode !== "append") return parsed?.errors || [];
    const existingRefs = new Set(existing.map(line => line.ref.trim().toLowerCase()));
    const duplicates = parsed.rows.filter(line => existingRefs.has(line.ref.trim().toLowerCase())).map(line => `Reference “${line.ref}” already exists in the current contract lines.`);
    return [...parsed.errors, ...duplicates];
  }, [existing, mode, parsed]);
  const total = parsed?.rows.reduce((sum, line) => sum + line.value, 0) || 0;
  return <div className="modal-backdrop pb-import-backdrop" onMouseDown={event => event.target === event.currentTarget && onClose()}>
    <section className="modal-card pb-import-dialog" role="dialog" aria-modal="true" aria-labelledby="excel-import-title">
      <div className="modal-header"><div><div className="section-kicker">CONTRACT WORK BREAKDOWN</div><h2 id="excel-import-title">Import Excel work lines</h2><p>Preview and check each row before adding it to this contract.</p></div><button type="button" className="icon-button" aria-label="Close" onClick={onClose}><X size={18} /></button></div>
      <div className="pb-import-body">
        <div className="pb-import-actions"><label className="outline-button pb-file-button"><Upload size={15} /> Choose Excel file<input type="file" accept=".xlsx,.xls,.csv" onChange={event => void read(event)} /></label><button type="button" className="text-link" onClick={downloadTemplate}><Download size={15} /> Download template</button></div>
        {workbook && workbook.SheetNames.length > 1 && <label className="pb-sheet-picker">Worksheet<select value={sheetName} onChange={event => parse(workbook, event.target.value)}>{workbook.SheetNames.map(name => <option key={name}>{name}</option>)}</select></label>}
        {fileName && <p className="pb-import-filename"><FileSpreadsheet size={16} /> {fileName} {sheetName && <span>· {sheetName}</span>}</p>}
        <fieldset className="pb-import-mode"><legend>Import option</legend><label><input type="radio" checked={mode === "replace"} onChange={() => { setMode("replace"); if (workbook) parse(workbook, sheetName, "replace"); }} /> Replace current work lines</label><label><input type="radio" checked={mode === "append"} onChange={() => { setMode("append"); if (workbook) parse(workbook, sheetName, "append"); }} /> Add below current work lines</label></fieldset>
        {error && <p className="form-message error-message">{error}</p>}
        {parsed && <><div className="pb-import-summary"><span>{parsed.sourceRows} spreadsheet rows</span><span>{parsed.rows.length} ready to import</span><strong>Line total {formatAud(total)}</strong></div>
          {issues.length > 0 && <div className="pb-import-errors"><strong>Fix these spreadsheet rows before importing</strong>{issues.slice(0, 8).map((issue, index) => <p key={index}>{issue}</p>)}{issues.length > 8 && <p>And {issues.length - 8} more issues.</p>}</div>}
          <div className="pb-import-preview"><table className="data-table"><thead><tr><th>Ref</th><th>Description</th><th>Value ex GST</th><th>Opening %</th></tr></thead><tbody>{parsed.rows.slice(0, 12).map(line => <tr key={line.id}><td>{line.ref}</td><td>{line.description}</td><td>{formatAud(line.value)}</td><td>{Number(line.openingPercent || 0).toFixed(1)}%</td></tr>)}</tbody></table>{parsed.rows.length > 12 && <small>Showing first 12 rows. All {parsed.rows.length} will be imported.</small>}</div>
        </>}
      </div>
      <div className="modal-actions"><div className="modal-actions-right"><button type="button" className="outline-button" onClick={onClose}>Cancel</button><button type="button" className="primary-button" disabled={!parsed?.rows.length || issues.length > 0} onClick={() => parsed && onImport(parsed.rows, mode)}>Import {parsed?.rows.length || 0} lines</button></div></div>
    </section>
  </div>;
}
