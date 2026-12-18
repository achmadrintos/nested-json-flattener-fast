// Fastest nested JSON flattener to dotted CSV (Node 22, stdlib only).
//
// The input is parsed once with JSON.parse.  Each row is walked with an
// explicit stack (no recursion, no intermediate flattened objects):
// plain objects extend the dotted prefix, everything else becomes one
// cell.  Column names are interned in a Map in first-seen order while
// rows keep [columnIndex, cellText] pairs; afterwards the names are
// sorted with JavaScript's default string order, a permutation maps
// first-seen indices to sorted positions, and each row is scattered
// into a preallocated array of empty strings and joined.  Cells are
// quoted exactly when they hold a comma, quote, CR or LF, with inner
// quotes doubled; arrays are written with JSON.stringify, numbers and
// booleans with String(), null and missing fields as empty cells.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";

const NEEDS_QUOTE = /[",\n\r]/;

function quote(text: string): string {
  return NEEDS_QUOTE.test(text)
    ? '"' + text.replaceAll('"', '""') + '"'
    : text;
}

function solve(text: string): string {
  const rows = JSON.parse(text) as Record<string, unknown>[];
  const colIndex = new Map<string, number>();
  const colNames: string[] = [];
  const flatRows: [number, string][][] = new Array(rows.length);

  for (let r = 0; r < rows.length; r++) {
    const cells: [number, string][] = [];
    // Stack entries are [value, dottedPrefix]; the row object itself
    // starts with an empty prefix.
    const stack: [unknown, string][] = [[rows[r], ""]];
    while (stack.length > 0) {
      const [value, prefix] = stack.pop() as [unknown, string];
      if (value !== null && typeof value === "object" && !Array.isArray(value)) {
        const obj = value as Record<string, unknown>;
        for (const key in obj) {
          stack.push([obj[key], prefix === "" ? key : prefix + "." + key]);
        }
      } else if (prefix !== "") {
        let idx = colIndex.get(prefix);
        if (idx === undefined) {
          idx = colNames.length;
          colIndex.set(prefix, idx);
          colNames.push(prefix);
        }
        let cell: string;
        if (value === null) cell = "";
        else if (typeof value === "string") cell = quote(value);
        else if (Array.isArray(value)) cell = quote(JSON.stringify(value));
        else cell = String(value);
        cells.push([idx, cell]);
      }
    }
    flatRows[r] = cells;
  }

  const sorted = colNames.slice().sort();
  const perm = new Int32Array(colNames.length);
  for (let i = 0; i < sorted.length; i++) {
    perm[colIndex.get(sorted[i]) as number] = i;
  }

  const out: string[] = new Array(rows.length + 1);
  out[0] = sorted.map(quote).join(",");
  const width = sorted.length;
  for (let r = 0; r < rows.length; r++) {
    const line = new Array<string>(width).fill("");
    for (const [idx, cell] of flatRows[r]) {
      line[perm[idx]] = cell;
    }
    out[r + 1] = line.join(",");
  }
  return out.join("\n") + "\n";
}

const inDir = process.env.MAKEFUN_INPUT_DIR ?? "/input";
let inputName: string | undefined;
try {
  inputName = readdirSync(inDir).find((f) => f.endsWith(".in"));
} catch {
  inputName = undefined;
}
if (inputName !== undefined) {
  const data = readFileSync(inDir + "/" + inputName, "utf8");
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
  writeFileSync(outDir + "/" + inputName.slice(0, -3) + ".out", solve(data));
} else {
  writeFileSync(1, solve(readFileSync(0, "utf8")));
}
