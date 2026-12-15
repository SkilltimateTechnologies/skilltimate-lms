import { AuthError } from "@/lib/session";

function invalid(message: string): never {
  throw new AuthError(message, 422);
}

// Accept comma CSV, spreadsheet paste (tabs), or the original pipe format.
// Validate the entire file before handing any rows to the draft importer.
export function questionRows(input: unknown) {
  if (typeof input !== "string" || !input.trim()) invalid("Paste rows or choose a CSV file.");
  if (Buffer.byteLength(input) > 2_000_000) invalid("Choose a CSV smaller than 2 MB.");
  const source = input.trim().replace(/\r\n?/g, "\n");
  const sep = source.match(/[,|\t]/)?.[0] ?? ",";
  const rows: string[] = [];
  let cells: string[] = [],
    value = "",
    quoted = false,
    closed = false,
    line = 1,
    start = 1;
  function reject(reason: string): never {
    return invalid(`Line ${start}: ${reason}`);
  }
  function add() {
    if (start === 1 && cells[0].toLowerCase() === "type") return;
    if (!cells.some(Boolean)) return;
    if (cells.length < 4 || cells.length > 6)
      reject("Use type, question, options, answer, optional explanation and optional example. Quote text containing commas.");
    if (cells.some((c) => c.includes("|"))) reject("Remove vertical bars inside fields.");
    const [raw, question, options, answer, explanation = "", example = ""] = cells;
    const type = raw.toLowerCase();
    if (!question || !answer) reject("Enter a question and its answer.");
    const answers = answer.split(",").map((v) => v.trim());
    if (answers.some((v) => !v)) reject("Remove blank answers.");
    if (type === "single_choice" || type === "multi_choice") {
      const choices = options.split(";").map((c) => c.trim());
      if (
        choices.length < 2 ||
        choices.length > 26 ||
        choices.some((v) => !v) ||
        new Set(choices).size !== choices.length
      )
        reject("Enter 2–26 different choices separated by semicolons.");
      const ids = answers.map((v) => v.toLowerCase());
      if (
        ids.some((id) => !/^[a-z]$/.test(id) || id.charCodeAt(0) - 97 >= choices.length) ||
        new Set(ids).size !== ids.length
      )
        reject("Use a different letter for each correct choice, starting with a.");
      if (type === "single_choice" ? ids.length !== 1 : ids.length < 2)
        reject("Use one answer for single choice and at least two for multiple choice.");
    } else if (type === "true_false") {
      if (!/^(true|false)$/i.test(answer)) reject("The answer must be true or false.");
    } else if (type !== "fill_blank") reject("Use single_choice, multi_choice, true_false or fill_blank.");
    rows.push(
      [type, question, options, type === "fill_blank" ? answer : answer.toLowerCase(), explanation, example].join("|"),
    );
    if (rows.length > 500) invalid("Import up to 500 questions at a time.");
  }
  for (let i = 0; i <= source.length; i++) {
    const ch = source[i] ?? "\n";
    if (quoted) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          value += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else if (ch === "\n") {
        value += " ";
        line++;
      } else value += ch;
    } else if (ch === sep || ch === "\n") {
      cells.push(value.trim());
      value = "";
      closed = false;
      if (cells.length > 6) reject("Too many columns. Put text containing commas in double quotes.");
      if (ch === "\n") {
        add();
        cells = [];
        start = ++line;
      }
    } else if (ch === '"' && !value.trim() && !closed) quoted = true;
    else if (closed && ch.trim()) reject("Unexpected text after closing quote.");
    else value += ch;
  }
  if (quoted) reject("Missing closing quote.");
  if (!rows.length) invalid("Add a question below the column headings.");
  return rows.join("\n");
}