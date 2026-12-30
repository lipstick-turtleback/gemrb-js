// SPDX-License-Identifier: GPL-2.0-or-later
// The notes of the approved pictures that nobody has explained yet.
//
// Every picture stores what the measuring tool found while it was drawn (`issues`) and what the
// engine logged. A note is either a defect or the game's own data; the release check only prints
// them, so this lists the ones that no row of `known.js` covers — the list a reviewer has to work
// through, one line each, with the scene it came from.
//
//   npm run pictures:notes               every unexplained measurement note
//   npm run pictures:notes -- --art      also buttons whose art is another size than their frame
//   npm run pictures:notes -- --log      also the log lines no known-issues row explains
//   npm run pictures:notes -- --all      also the notes already explained, to read them all at once
//   npm run pictures:notes -- iwdee-     only scenes whose id starts so

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { EXPECTED, KNOWN_ART, KNOWN_STOCK } from "./known.js";
import { PICTURES } from "./places.js";

const OPTIONS = /** @type {const} */ ({
  all: { type: "boolean" },
  art: { type: "boolean" },
  log: { type: "boolean" },
  prefix: { type: "string", multiple: true, default: [] },
});

/** What a measurement says, in one line that stays the same while the defect does. */
function describe({ kind, window: win, id, text, shown, room, wide }) {
  const words = text === undefined ? "" : ` '${text}'`;
  const cut = shown === undefined ? "" : ` shows '${shown}' (needs ${wide}, has ${room})`;
  return `${win} control ${id}: ${kind}${words}${cut}`;
}

/**
 * One row per scene, one note per line, so a diff shows what appeared and what went away.
 * @returns {{scene: string, notes: string[]}[]} the scenes that have notes to show
 */
export function notes({ all = false, art = false, logs = false, prefixes = [] } = {}) {
  const rows = [];
  for (const file of readdirSync(PICTURES)
    .filter((f) => f.endsWith(".json"))
    .sort()) {
    const scene = file.replace(/\.json$/, "");
    if (prefixes.length && !prefixes.some((p) => scene.startsWith(p))) continue;
    const { issues = [], log = [] } = JSON.parse(readFileSync(join(PICTURES, file), "utf8"));
    const notes = [];
    for (const issue of issues) {
      // Art of another size is the games' own shape and has its own curated list; the
      // sanity kinds are the ones a reviewer works through.
      if (issue.kind === "picture and frame differ" && !art && !all) continue;
      const key = `${issue.window} ${issue.id}`;
      const known = KNOWN_ART.has(key) || KNOWN_STOCK.has(key);
      if (known && !all) continue;
      notes.push(describe(issue) + (known ? "   [explained in known.js]" : ""));
    }
    if (!logs) {
      if (notes.length) rows.push({ scene, notes });
      continue;
    }
    for (const line of log) {
      if (EXPECTED.test(line) && !all) continue;
      notes.push(`log: ${line}`);
    }
    if (notes.length) rows.push({ scene, notes });
  }
  return rows;
}

/** Print the rows as they are, and say how many notes are still unexplained. */
export function print(rows) {
  let total = 0;
  for (const { scene, notes: list } of rows) {
    console.log(scene);
    for (const note of list) console.log(`  ${note}`);
    total += list.length;
  }
  const scenes = rows.length;
  console.log(
    total
      ? `${total} note(s) in ${scenes} scene(s)`
      : "no note: every sanity measurement of the approved pictures is explained",
  );
  return total;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    options: OPTIONS,
    allowPositionals: true,
  });
  print(
    notes({
      all: Boolean(values.all),
      art: Boolean(values.art),
      logs: Boolean(values.log),
      prefixes: [...values.prefix, ...positionals],
    }),
  );
}
