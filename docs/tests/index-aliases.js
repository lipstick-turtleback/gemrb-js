// SPDX-License-Identifier: GPL-2.0-or-later
// Scope-word matcher for docs/tests/index.test.js — the mechanical half of the "does the index
// row describe the page it links" check, plus its defect register.
//
// An index row's scope cell is what a reader chooses a page by, so it must be true of the page.
// The mechanical half of that check is cheap: take every content word of the cell (length ≥ 4,
// stoplist out), fold inflections with `stem`, and require the same stem in the page's **prose** —
// fenced code blocks and link targets are stripped first, because a word the page only carries as a
// symbol or a file name is not a promise its text keeps (measured in wave 31: `time-stop.md`'s
// "immunity" lived only in a JS fence and `events.md`'s "visibility" only in a link path).
//
// A four-character floor is where the check has to start. Five let `every log site` through —
// "every" is stop-listed and "site" is four letters — so a cell could promise a law the page did not
// carry. The floor and the stoplist are the only levers: when a word misses, the **cell** is
// rewound to what the page says, because the page is the maintained home.
//
// This file used to hold a second, curated register, `SCOPE_ALIASES` (row word → page synonyms).
// Wave 31 measured it to be the defect it was meant to absorb: its 37 entries passed a word while
// the page said something else, and after the 30 row rewrites of that wave every one of them was
// "decorative" at once — the page now says the row's own word. It is empty by law; see
// `SCOPE_ALIASES` below. The registers that remain:
//
//   SCOPE_DEFECTS  — page path → row words the page does not deliver in any wording. These are
//                    *row* bugs: the page is the home, the cell over-promises (or spends its
//                    budget on a modifier no reader matches). They are reported to the owner of
//                    index.md rather than fixed here, and they fail the test if they stop being
//                    true, so the list cannot outlive its rows.
//
// The matcher is deliberately literal. It does NOT match substrings, does NOT expand synonyms on
// its own, and does NOT look at headings-only or links-only; a row word is satisfied by the page
// body, or by an alias here, or it is a miss. `scopeMisses` takes the index text and a page reader
// so the test can pin its behaviour on a fixture as well as on the real tree.

/** Words that carry no scope: connectives, and the fixture/meta vocabulary every page shares. */
const STOP = new Set([
  "across",
  "after",
  "before",
  "both",
  "each",
  "every",
  "from",
  "into",
  "other",
  "over",
  "than",
  "their",
  "these",
  "those",
  "under",
  "where",
  "which",
  "while",
  "with",
  "what",
  "that",
  "page",
  "pages",
  "test",
  "tests",
]);

/**
 * The alias register is **empty by law** (INDEX-SCOPE-1, wave 31). It held 37 entries, and every
 * one was a synonym that let a row word pass while the page said something else — measured: after
 * the 30 row rewrites of that wave, all 37 became "decorative" at once, because the page now says
 * the row's own word. A synonym whose only job is to make a phrase match is a gate defect dressed
 * as data: it hides the next genuine drift in a pile of dead entries. The matcher keeps the
 * parameter so a fixture can pin alias behaviour (and so a future *proven* synonym has a home), but
 * the live tree runs with nothing in it, and the test fails if an entry appears without the page
 * changing.
 */
export const SCOPE_ALIASES = {};

/**
 * Row words no wording on the page satisfies. Each is a defect in `index.md` (the page is the
 * maintained home), listed here so the test can report the whole set in one line and so a stale
 * entry — a word that is no longer in the row scope, or that the page has since gained — fails.
 */
export const SCOPE_DEFECTS = {
  // 2026-12-14: the five entries this register opened with were fixed in `index.md` rather than
  // kept — "exact starting area" lost a modifier, resurrection's cell now names the level loss the
  // page measures, game-data-tables dropped "area aliases"/"spell protections", and
  // object-selectors' "action caching" became "stored targets", which the page has. An entry here
  // is a work item against `index.md`, never a widening of the test.
};

/** Content words of a scope cell: lowercase, markdown stripped, identifiers split, stoplist out. */
export function scopeWords(cell) {
  return [
    ...new Set(
      cell
        .toLowerCase()
        .replace(/[`*]/gu, " ")
        .split(/[^a-z0-9]+/u)
        .filter((word) => word.length >= 4 && !STOP.has(word)),
    ),
  ];
}

/** Fold an inflection so "composition"/"composes"/"compose" share a stem. Symmetric by design. */
export function stem(word) {
  return (
    word
      .replace(/(?:ingly|ally|ing|ion|ions|ment|ments|ies|ied|es|ed|ly|al|s)$/u, "")
      .replace(/e$/u, "")
      // `bonuses` → `bonus` above, but `bonus` → `bonu`; one more fold makes the pair meet.
      .replace(/s$/u, "")
  );
}

/**
 * What a page *says*: its prose, not its plumbing. Fenced code blocks and link targets are removed
 * before a word is counted, because a scope word satisfied only by a symbol in a fence or a file
 * name in a path is not a promise the page keeps in prose (`time-stop.md`'s "immunity" lived only in
 * a JS fence; `events.md`'s "visibility" only in a link path).
 */
function proseOf(text) {
  return (
    text
      .replaceAll(/```[\s\S]*?```/gu, " ")
      // A link's *label* is not prose either: `[pathfinding](movement-and-pathfinding.md)` must not
      // satisfy a cell that promises "pathfinding" (measured: 8 words on 6 pages were label-only).
      .replaceAll(/\[[^\]]*\]\([^)]*\)/gu, " ")
      .replaceAll(/\]\([^)\s]*\)/gu, "] ")
  );
}

/** Every word on a page, folded to stems. Whole tokens only: no substring matching. */
export function pageStems(text) {
  return new Set(
    proseOf(text)
      .toLowerCase()
      .split(/[^a-z0-9]+/u)
      .filter(Boolean)
      .map(stem),
  );
}

/** Every token on a page, unfolded, of any length — the alias side may legitimately be short. */
function pageWords(text) {
  return new Set(
    proseOf(text)
      .toLowerCase()
      .split(/[^a-z0-9]+/u)
      .filter(Boolean),
  );
}

/** Rows of the "Engine law, by subsystem" table, as `{ page, scope }`, one per linked page. */
export function indexRows(indexText) {
  const rows = [];
  for (const line of indexText.split("\n")) {
    const match =
      /^\|\s*\[[^\]]+\]\(([^)#\s]+)(?:#[^)]*)?\)\s*\|\s*([^|]+)\|/u.exec(line) ??
      /^\|\s*\d+\s*\|\s*\[[^\]]+\]\(([^)#\s]+)(?:#[^)]*)?\)\s*\|\s*([^|]+)\|/u.exec(line);
    if (match) rows.push({ page: match[1], scope: match[2].trim() });
  }
  return rows;
}

/**
 * Row words that neither the page nor a curated alias satisfies, as `{ page, word }` in row order.
 * `readPage(page)` returns the page text; a page the reader cannot supply is reported as a miss of
 * every word (the caller's problem, never silently skipped).
 */
export function scopeMisses(indexText, readPage, aliasesByPage = SCOPE_ALIASES) {
  const misses = [];
  const seen = new Set();
  for (const { page, scope } of indexRows(indexText)) {
    if (seen.has(page)) continue;
    seen.add(page);
    const text = readPage(page);
    if (text === null || text === undefined) {
      misses.push({ page, word: "<missing page>" });
      continue;
    }
    const stems = pageStems(text);
    const words = pageWords(text);
    const aliases = aliasesByPage[page] ?? {};
    for (const word of scopeWords(scope)) {
      if (stems.has(stem(word))) continue;
      if ((aliases[word] ?? []).some((alias) => words.has(alias))) continue;
      misses.push({ page, word });
    }
  }
  return misses;
}
