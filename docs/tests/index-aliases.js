// SPDX-License-Identifier: GPL-2.0-or-later
// Scope-word data for docs/tests/index.test.js — the curated half of the "does the index row
// describe the page it links" check.
//
// An index row's scope cell is what a reader chooses a page by, so it must be true of the page.
// The mechanical half of that check is cheap: take every content word of the cell (length ≥ 5,
// stoplist out), fold inflections with `stem`, and require the same stem on the page. That alone
// leaves ~50 misses over 36 pages, and almost all of them are the language being the language:
// a row says "composition" where the page's heading says "composes", "aliases" for "alias",
// "flight" for "travel". Those are not defects; they are a thesaurus gap, and the honest fix is a
// map a human maintains, not a looser matcher (a looser matcher is what makes scope checks
// worthless). So this file has two registers:
//
//   SCOPE_ALIASES  — page path → row word → page words that carry the same meaning. Every entry
//                    is checked live in both directions: the row word must still be in that page's
//                    scope cell, and the alias word must still be on the page. A rewording on
//                    either side fails the test instead of silently rotting here.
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
	"page",
	"pages",
	"test",
	"tests",
]);

/**
 * Row word → words a page may use for it instead. Keys are exact row words as `scopeWords`
 * lowercases them; values are lowercase page words, matched as whole tokens of any length.
 * Each group carries the page line it was justified against, so a future reader can re-derive it.
 */
export const SCOPE_ALIASES = {
	"characters/progression.md": {
		choices: ["scripted"], // "Scripted choices" — the page's section is about scripted recruitment
		entries: ["entry"], // "journal entries" ↔ `journal entry`
	},
	"characters/conditions.md": {
		bitmask: ["state"], // "STATE_* bitmask" — the page's word for the mask is `STATE_*`
		application: ["apply"], // "condition application/removal" ↔ "apply"
	},
	"characters/modal-states.md": {
		timing: ["tick"], // "timing" — the page states the modal timing in ticks
	},
	"characters/feats.md": {
		table: ["feat"], // "IWD2 feat table" ↔ `feat.2da` / "the feat row"
		effects: ["bonus"], // "feat effects" — the page's effects are described as bonuses
		combat: ["attack"], // "on combat" ↔ the attack roll
	},
	"combat/saving-throws.md": {
		conflicting: ["interpret"], // "conflicting mask interpretations" ↔ how the port interprets the mask
	},
	"items/inventory.md": {
		wielding: ["equip"], // "wielding" ↔ "equipping effects" / "off hand"
		consumables: ["consumed", "charges"], // "consumables" ↔ "a key can be consumed" / "has charges"
	},
	"items/commerce.md": {
		stealing: ["steal"], // "stealing" ↔ `StealFailed` / "steal"
	},
	"magic/spellcasting.md": {
		status: ["state"], // "status changes" ↔ `STATE_*` changes
	},
	"magic/casting-time.md": {
		computation: ["computes"], // "casting-time computation" ↔ "computes"
	},
	"magic/effects.md": {
		lifecycle: ["queue"], // "queue lifecycle" — the page's word for it is the effect queue itself
	},
	"magic/projectiles.md": {
		flight: ["travel", "flies"], // "flight" ↔ "travel"
	},
	"magic/spellbook-and-learning.md": {
		bookkeeping: ["books"], // "known/memorized bookkeeping" ↔ the known/memorized books
		scribe: ["learn"], // "learn/scribe rules" ↔ the page's "learn" rule
	},
	"magic/time-stop.md": {
		immunity: ["immune"], // "owner immunity" ↔ "immune"
		suspension: ["freeze", "frozen"], // "projectile suspension" ↔ the frozen pass
	},
	"presentation/rendering.md": {
		composition: ["composes"], // "EE water composition" ↔ "composes"
	},
	"resources/ids-symbols.md": {
		differences: ["port"], // "port differences" — the page's table is the port table
	},
	"resources/ini-format.md": {
		precedence: ["duplicate", "last"], // "duplicate precedence" ↔ duplicates kept, last assignment wins
		dialects: ["comment"], // "comment dialects" ↔ the page's comment-syntax rules
	},
	"resources/resource-search.md": {
		overlays: ["override"], // "mod overlays" ↔ override directories
	},
	"resources/talk-tables.md": {
		localization: ["localized"], // "localization" ↔ "localized"
	},
	"runtime/game-profiles.md": {
		aliases: ["alias"], // "GUI aliases" ↔ "alias"
	},
	"runtime/random-draws.md": {
		cross: ["platform"], // "cross-platform replay" ↔ "platform"
	},
	"runtime/game-features.md": {
		switches: ["feature"], // "feature switches" — the page's noun is "feature"
		gameplay: ["feature"], // "gameplay effects" ↔ feature effects
		seven: ["profiles"], // "seven profiles" — the count is asserted by game-features.matrix.test.js
	},
	"scripting/cutscenes.md": {
		restoration: ["restore"], // "control restoration" ↔ "restore control"
		limits: ["skip"], // "EE skip limits" ↔ the page's "skip" rules
	},
	"scripting/action-queue.md": {
		interruption: ["interruptible"], // "interruption" ↔ the interruptible flag
	},
	"scripting/variables.md": {
		resolution: ["resolver"], // "scope resolution" ↔ the resolver
	},
	"scripting/script-timers.md": {
		ranges: ["interval"], // "random ranges" ↔ "minimum to maximum interval"
	},
	"scripting/dialog.md": {
		model: ["record", "runtime"], // "DLG runtime model" ↔ "DLG runtime" / the DLG record
	},
	"scripting/object-selectors.md": {},
	"interface/fonts.md": {
		resolution: ["resolves"], // "LoadFonts/GetFont resolution" ↔ "resolves"
	},
	"verification/worked-examples.md": {
		trade: ["commerce"], // "trade" ↔ the commerce example
	},
	"world/area-spawns.md": {
		appearance: ["creature"], // "creature appearance" ↔ the page's creature records
	},
	"world/fog-of-war.md": {
		visibility: ["visible"], // "visibility rays" ↔ "visible"
	},
};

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
				.filter((word) => word.length >= 5 && !STOP.has(word)),
		),
	];
}

/** Fold an inflection so "composition"/"composes"/"compose" share a stem. Symmetric by design. */
export function stem(word) {
	return word
		.replace(/(?:ingly|ally|ing|ion|ions|ment|ments|ies|ied|es|ed|ly|al|s)$/u, "")
		.replace(/e$/u, "");
}

/** Every word on a page, folded to stems. Whole tokens only: no substring matching. */
export function pageStems(text) {
	return new Set(
		text
			.toLowerCase()
			.split(/[^a-z0-9]+/u)
			.filter(Boolean)
			.map(stem),
	);
}

/** Every token on a page, unfolded, of any length — the alias side may legitimately be short. */
function pageWords(text) {
	return new Set(
		text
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
