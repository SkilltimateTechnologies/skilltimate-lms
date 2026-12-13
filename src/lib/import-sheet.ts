export const columns = ["module", "title", "url", "duration", "description", "transcript", "resourceTitle", "resourceUrl"];
export const maxBytes = 2 * 1024 * 1024;

/** A spreadsheet paste is TSV. Track physical lines through quoted multiline cells. */
export function readSheet(text: string) {
  if (typeof text !== "string" || !text.trim()) throw new Error("Paste lesson rows or choose a CSV file.");
  if (new TextEncoder().encode(text).length > maxBytes) throw new Error("Split the file into parts under 2 MB.");
  const source = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const delimiter = source.trimStart().split("\n", 1)[0].includes("\t") ? "\t" : ",";
  const rows: { line: number; cells: string[] }[] = [];
  let cells: string[] = [], value = "", quoted = false, closed = false, line = 1, start = 1;
  for (let i = 0; i <= source.length; i++) {
    const c = source[i] ?? "\n";
    if (quoted) {
      if (c === '"') {
        if (source[i + 1] === '"') { value += '"'; i++; }
        else { quoted = false; closed = true; }
      } else {
        value += c;
        if (c === "\n") line++;
      }
    } else if (c === delimiter || c === "\n") {
      cells.push(value.trim());
      value = "";
      closed = false;
      if (cells.length > columns.length) throw new Error(`Line ${start}: too many fields. Quote cells containing commas.`);
      if (c === "\n") {
        if (cells.some(Boolean)) rows.push({ line: start, cells });
        cells = [];
        start = ++line;
        if (rows.length > 501) throw new Error("Import up to 500 lessons at a time.");
      }
    } else if (c === '"' && !value.trim() && !closed) {
      quoted = true;
      value = "";
    } else if ((closed && c.trim()) || c === '"') {
      throw new Error(`Line ${line}: unexpected quote or text after a closing quote.`);
    } else value += c;
  }
  if (quoted) throw new Error(`Line ${start}: missing closing quote.`);

  let keys = columns;
  const first = rows[0]?.cells.map(s => s.toLowerCase().replace(/[ _-]/g, "")) ?? [];
  const required = columns.slice(0, 3);
  if (required.filter(k => first.includes(k)).length >= 2) {
    keys = first.map((key, i) => {
      const name = ["durationseconds", "seconds"].includes(key) ? "duration" : key;
      const match = columns.find(c => c.toLowerCase() === name);
      if (!match) throw new Error(`Unknown column “${rows[0].cells[i]}”. Check the template.`);
      return match;
    });
    if (new Set(keys).size !== keys.length || !required.every(k => keys.includes(k))) {
      throw new Error("Include module, title and url. Use each column only once.");
    }
    rows.shift();
  }
  if (!rows.length || rows.length > 500) throw new Error("Include 1 to 500 lesson rows.");
  return rows.map(({ line, cells }) => {
    if (cells.length > keys.length) throw new Error(`Line ${line}: extra fields. Quote cells containing commas.`);
    return { line, values: Object.fromEntries(keys.map((key, i) => [key, cells[i] ?? ""])) };
  });
}
