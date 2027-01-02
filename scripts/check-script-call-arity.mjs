#!/usr/bin/env node

// SPDX-License-Identifier: GPL-2.0-or-later
// Script-call arity guard: every `svc.<Name>(…)` in the ported GUI scripts must pass no more
// arguments than the binding's own table entry declares (minus the leading `gs`).
//
// Why this exists (found-issues row R20-TEST-03): a GUI test double took three parameters where
// the ported binding takes four, so the extended-strength path silently dropped `ex` and the test
// stayed green. A *stub's* arity cannot be checked from here — that is the row's other half — but
// the production half can: a call site that passes more arguments than the binding declares is
// exactly the defect the double was standing in for, and `check-test-pins` (which only proves a
// module loads) cannot see it.
//
// Coverage (ledger row ARITY-COV-1, wave 17): the binding table writes a name in one of three
// shapes, and reading only the first one hid 103 of 278 names:
//   * 175 inline arrows `Name: (gs, …) => …` — the parameter list is right there;
//   * 39 bare references `Name: someFunction,` — resolved by following the identifier to its
//     `export function someFunction(…)` in the same file;
//   * 64 string aliases `Name: "someSeam"` — resolved through the facade the alias names
//     (`boot.js`'s `guiScriptSvc()`/`dialogGuiSvc()`/`scriptCoreSeams`, spreads followed, one hop
//     into the module a shorthand seam was imported from), whose member the call reaches with the
//     same arguments (`callAlias` does `fn.apply(svc, args)`).
// Measured after the change: **274 of 278** bindings carry an arity. The four that do not are
// `HOST_OVERRIDABLE_BINDINGS`: their seam is `guiHooks.windowServices?.x ?? fallback`, so the host
// may replace the function and its signature — named below and printed by every run, with the run
// failing if the set changes.
// The same facade lookup also answers the call sites written in the port's own camelCase seam
// spelling (`svc.getString(…)`), so both spellings are checked against one arity.
//
// No silent gap (rule 12): a call site whose name neither table answers is counted, sampled and
// printed, and the run fails when the answered share drops below PARSE_FLOOR. The floor is a
// measurement, not a guess — see its comment.
//
// Bounds (rule 21): one linear scan per file, a paren-depth counter clamped at end of input, no
// recursion over the source, and the facade spreads are followed for at most three passes over a
// bounded block list. Blind spots are stated rather than papered over, and one of them is counted:
// a call spelled `svc["Name"](…)`, a call reached through a variable, and an argument list whose
// text contains an unbalanced `(` inside a template literal are invisible to a scanner that does
// not parse; a binding lifted out of the facade (`const { getString } = svc;` — 60 unqualified
// call sites in 4 files, measured) is reported by `destructuredCalls()` as an upper bound and
// never judged.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileOfName, readProjects } from "@gemrb-js/test-kit/projects";

const ROOT = join(import.meta.dirname, "..");
/** The binding table and the tree that calls it. */
export const BINDINGS_FILE = "packages/engine/src/plugins/GUIScript/GUIScript.js";
/** The facade the string aliases resolve through (`callAlias` reads `svc[seam]`). */
export const FACADE_FILE = "packages/engine/src/boot.js";
export const CALLERS_DIR = "packages/engine/src/GUIScripts";
/** Builders that assemble the GUI facade, in `FACADE_FILE`; spreads inside them are followed. */
export const FACADE_ROOTS = ["guiScriptSvc", "dialogGuiSvc", "scriptCoreSeams"];

/**
 * Bindings whose arity is a host decision, not a parameter list: each aliases a facade seam written
 * `guiHooks.windowServices?.<seam> ?? <fallback>` — the host may install a different function with
 * a different signature, so reading the fallback's parameters would be a guess. Measured, not
 * assumed; the run **fails** when this set and the tree disagree in either direction, so a fifth
 * one is a decision rather than drift. `SaveConfig` left the set in r2152 (RV58-2): the engine owns
 * the binding (`() => guiSaveConfig(sink)`) and the host only hands in its writer.
 */
export const HOST_OVERRIDABLE_BINDINGS = new Set([
	"DeleteSaveGame", // deleteSaveGame: guiHooks.windowServices?.deleteSaveGame ?? ((save) => …)
	"LoadMusicPL", // loadMusicPL:    guiHooks.windowServices?.loadMusicPL ?? ((ref, hard = 0) => …)
	"SaveGame", // saveGame:       guiHooks.windowServices?.saveGame ?? ((save, name, preview) => …)
]);

/**
 * Facade members no static scan can turn into a parameter list, each with the reason it cannot:
 * `host` (a `hostSeam ?? fallback` chain), `property` (a member read such as `cache.peekFn`),
 * `opaque` (a factory value — `new Proxy(…)`, `read(fs)`), `import` (a bare reference to an
 * imported value that is not an `export function`), `reference-target` (a name that is not a
 * function at all) and `accessor` (a `get`/`set` — not callable with arguments). Printed on every
 * run; the run fails when the
 * measured set differs from this list, so the allowlist cannot rot in either direction.
 */
export const UNDECIDED_SEAMS = new Map([
	["bg2Demo", "reference-target"],
	["deleteSaveGame", "host"],
	["devEntry", "property"],
	["dictionary", "reference-target"],
	["displaymsg", "reference-target"],
	["entryFailed", "property"],
	["evalConsoleCommand", "property"],
	["feats", "opaque"],
	["game", "reference-target"],
	["gameControl", "reference-target"],
	["gameData", "reference-target"],
	["gamePath", "host"],
	["gamePreview", "host"],
	["gameType", "reference-target"],
	["GEMRB_VERSION", "import"],
	["getAnimationFactory", "property"],
	["getPalette256", "reference-target"],
	["getPlt", "property"],
	["getScrollbarTemplate", "property"],
	["gs", "host"],
	["hasFeature", "reference-target"],
	["isTOB", "opaque"],
	["itemTypes", "reference-target"],
	["loadMusicPL", "host"],
	["maxPartySize", "host"],
	["readTextFile", "opaque"],
	["saveGame", "host"],
	["windowManager", "host"],
]);

/**
 * Call sites whose name is known but whose arity is not must not grow past this. Measured today:
 * the four `HOST_OVERRIDABLE_BINDINGS` reach (see the run's own output). The answered *share* is
 * what the floor below guards; this guards the absolute size of the named gap.
 */
export const UNCHECKED_CEILING = 20;

/**
 * Overflows the tree still carries, by name: a facade seam taking fewer arguments than its callers
 * pass, so the extra argument is silently dropped — the same defect class as R20-TEST-03, now
 * visible. A measured overflow lives here until its seam is widened, and the run fails whenever
 * the measurement and this table disagree, so neither a new overflow nor a silent fix can pass.
 */
export const KNOWN_OVERFLOWS = new Map([
	// Empty by construction: every site the map ever held was a facade seam dropping its second
	// argument — `svc.getSpell(ref, true)` in GUIScripts/Spellbook.js:430,:446,:524, and
	// `svc.loadTable(name, silent)` in GUIScripts/CommonTables.js:5, which turned out to be a
	// *comment* (see `stripComments`). The Spellbook sites were real, and boot/gui-script-services.js:451–452 now
	// honours the explicit argument instead of dropping it, which is what the ratchet asks for —
	// "fix the seam and delete its row". The map stays exported so the next overflow is a
	// deliberate, reviewable entry rather than a silently tolerated one.
]);

/**
 * The share of `svc.*` call sites whose name resolves to a binding or a facade seam must stay at or
 * above this. Measured on the wave-17 tree: 1269 sites, and **every one resolves** once the three
 * binding shapes, the facade seams and their imports are followed (100%). The floor is therefore
 * 100%: a call to a name neither table knows means the parser lost a shape or the facade grew a
 * seam this scan cannot see, and either way the run must not read as clean. It is a ceiling on
 * unknowns, not on script growth — a new, well-named call site keeps the rate at 1.
 */
export const PARSE_FLOOR = 1;

/**
 * Blank out `//` and `/* … *\/` comments while preserving every line break, so an offset maps to
 * the same line in the original. A word in a comment is not a call: `every other game (BG:EE …)`
 * read as `game(…)` and produced a false overflow (wave 18). Strings are left alone — a call
 * spelled inside a string still counts, which is the pre-existing edge, stated in the header.
 * @param {string} text source
 * @returns {string} the same length, comments replaced by spaces
 */
export function stripComments(text) {
	const out = text.split("");
	let quote = "";
	for (let i = 0; i < text.length; i++) {
		const ch = text[i];
		if (quote) {
			if (ch === quote && text[i - 1] !== "\\") quote = "";
			continue;
		}
		if (ch === '"' || ch === "'" || ch === "`") {
			quote = ch;
			continue;
		}
		if (ch === "/" && text[i + 1] === "/") {
			while (i < text.length && text[i] !== "\n") {
				out[i] = " ";
				i++;
			}
			continue;
		}
		if (ch === "/" && text[i + 1] === "*") {
			out[i] = " ";
			out[i + 1] = " ";
			i += 2;
			while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) {
				if (text[i] !== "\n") out[i] = " ";
				i++;
			}
			if (i < text.length) {
				out[i] = " ";
				out[i + 1] = " ";
			}
		}
	}
	return out.join("");
}

/**
 * Read one parenthesised parameter list starting at `open` (an index of `(`).
 * @param {string} text source
 * @param {number} open index of the opening parenthesis
 * @returns {{ body: string, end: number }} the text between the parens and the closing index
 */
export function parenBody(text, open) {
	let depth = 0;
	for (let i = open; i < text.length; i++) {
		const ch = text[i];
		if (ch === "(") depth++;
		else if (ch === ")") {
			depth--;
			if (depth === 0) return { body: text.slice(open + 1, i), end: i };
		}
	}
	return { body: text.slice(open + 1), end: text.length };
}

/**
 * Count the top-level comma-separated items of a parameter or argument list.
 * @param {string} body text between the parentheses
 * @returns {number} item count, 0 for an empty list
 */
export function countItems(raw) {
	// JS allows a trailing comma, and a formatter adds one to every multi-line argument list —
	// `svc.SetPlayerStat(a, b, c, d,)` passes four arguments, not five.
	const body = raw.replace(/,\s*$/u, "");
	if (body.trim() === "") return 0;
	let depth = 0;
	let items = 1;
	let quote = "";
	for (let i = 0; i < body.length; i++) {
		const ch = body[i];
		if (quote) {
			if (ch === quote && body[i - 1] !== "\\") quote = "";
			continue;
		}
		if (ch === '"' || ch === "'" || ch === "`") quote = ch;
		else if (ch === "(" || ch === "[" || ch === "{") depth++;
		else if (ch === ")" || ch === "]" || ch === "}") depth--;
		else if (ch === "," && depth === 0) items++;
	}
	return items;
}

/**
 * A parameter list's script-facing arity: `gs`/`this` is the caller, so it does not count.
 * @param {string} body text between the parentheses
 * @param {number} [lead] parameters to drop from the front (default 1)
 */
function arityOf(body, lead = 1) {
	const rest = /(?:^|,)\s*\.\.\./u.test(body);
	if (rest) return Number.POSITIVE_INFINITY;
	return Math.max(0, countItems(body) - lead);
}

/**
 * Body of a top-level `\tfunction name() {` … `\n\t}\n` block, or of a `\tconst name = {` …
 * `\n\t};\n` object literal. Null when the file has no such block — the caller decides whether
 * that is a defect.
 * @param {string} text the source file
 * @param {string} name the declaration's name
 * @param {"function" | "object"} kind the declaration form
 * @returns {string | null}
 */
function blockOf(text, name, kind) {
	const lines = text.split("\n");
	const head =
		kind === "function"
			? new RegExp(`^\\t(?:async )?function ${name}\\(`)
			: new RegExp(`^\\tconst ${name} = \\{$`);
	const start = lines.findIndex((line) => head.test(line));
	if (start < 0) return null;
	const terminator = kind === "function" ? "\t}" : "\t};";
	let end = start + 1;
	while (end < lines.length && lines[end] !== terminator) end++;
	if (end >= lines.length) return null;
	// An object block keeps its declaration line: `literalMembers` finds the literal's own `{` (and
	// therefore its member depth) there, while a function's body already opens with its literal.
	return kind === "function"
		? lines.slice(start + 1, end).join("\n")
		: lines.slice(start, end + 1).join("\n");
}

/**
 * The shape of one object-literal member: an inline parameter list, a bare reference, or a value
 * whose parameter list this scan cannot see. The last case is split by *why*: an accessor, a
 * property read (`cache.peekBamFactory`), a host-overridable chain (`guiHooks.x?.y ?? (() => …)`),
 * or an opaque factory value (`new Proxy(…)`, `createReader(fs)`).
 * @param {string} rest the member's text from its name onward
 * @param {number} at index of that text in the block, so a multi-line parameter list is read from
 *   the member's own parenthesis rather than the first lookalike in the block
 * @param {string} block the literal's body
 * @returns {{ kind: "inline" | "reference" | "undecided", body?: string, ref?: string, why?: string }}
 */
function memberShape(rest, at, block) {
	if (/^get |^set /u.test(rest)) return { kind: "undecided", why: "accessor" };
	const arrow = /^:\s*\(/u.exec(rest) ?? /^\(/u.exec(rest);
	if (arrow) {
		const open = at + arrow[0].length - 1;
		return { kind: "inline", body: parenBody(block, open).body };
	}
	const ref = /^:\s*([A-Za-z_$][\w$]*)\s*,?$/u.exec(rest);
	if (ref) return { kind: "reference", ref: ref[1] };
	if (/\?\?|\?\./u.test(rest)) return { kind: "undecided", why: "host" };
	if (/^:\s*[A-Za-z_$][\w$]*\.[A-Za-z_$]/u.test(rest))
		return { kind: "undecided", why: "property" };
	return { kind: "undecided", why: "opaque" };
}

/**
 * Every member of one object literal in a block, keyed by name, at the literal's own depth — a
 * nested object's property is not a facade member, so the indentation must match **exactly**.
 * @param {string} block the builder's body
 * @returns {Map<string, { rest: string, at: number }>} member name → its text and where it starts
 */
function literalMembers(block) {
	const out = new Map();
	const lines = block.split("\n");
	const open = lines.findIndex((line) => line.trimEnd().endsWith("{"));
	if (open < 0) return out;
	const indent = `${lines[open].match(/^\t*/u)[0]}\t`;
	let at = lines.slice(0, open + 1).join("\n").length + 1;
	for (const line of lines.slice(open + 1)) {
		const here = at;
		at += line.length + 1;
		if (!line.startsWith(indent) || line.startsWith(`${indent}\t`)) continue;
		const rest = line.slice(indent.length);
		const shorthand = /^([A-Za-z_$][\w$]*),$/u.exec(rest);
		if (shorthand) {
			out.set(shorthand[1], { rest: `:${shorthand[1]}`, at: here + indent.length });
			continue;
		}
		const match = /^(?:get |set |async )?([A-Za-z_$][\w$]*)\s*([:(].*)$/u.exec(rest);
		if (!match) continue;
		let value = match[2];
		let valueAt = here + indent.length + rest.indexOf(match[2]);
		// A member may open its value on the next line (`saveConfig:` then the arrow below it);
		// read forward to the first non-empty continuation so the shape is still visible.
		if (value.trim() === ":") {
			const index = lines.indexOf(line);
			for (const next of lines.slice(index + 1, index + 4)) {
				if (next.trim() === "") continue;
				value = next.trim();
				valueAt = block.indexOf(next, valueAt);
				break;
			}
		}
		out.set(match[1], { rest: value, at: valueAt });
	}
	return out;
}

/**
 * The `{ local, exported, from }` triples of a module's static re-exports — the form this repo
 * writes (one name per line inside `import { … } from "…";`).
 * @param {string} text the importing module's source
 * @returns {{ local: string, exported: string, from: string }[]}
 */
export function imports(text) {
	const out = [];
	const lines = text.split("\n");
	let open = false;
	const local = "";
	let from = "";
	let names = [];
	for (const line of lines) {
		if (!open) {
			if (/^import \{$/u.test(line)) {
				open = true;
				names = [];
			} else {
				const one = /^import \{ ([^}]+) \} from "((?:\.|@gemrb-js\/)[^"]+)";$/u.exec(line);
				if (one) {
					from = one[2];
					for (const spec of one[1].split(",")) out.push(specOf(spec, from));
				}
			}
			continue;
		}
		const close = /^\} from "((?:\.|@gemrb-js\/)[^"]+)";$/u.exec(line);
		if (close) {
			open = false;
			from = close[1];
			for (const name of names) out.push(specOf(name, from));
			continue;
		}
		if (line.trim() !== "") names.push(line.trim().replace(/,$/u, ""));
	}
	return out.filter((row) => row.local !== "");
}

/**
 * One `a` / `a as b` specifier.
 * @param {string} spec the raw specifier
 * @param {string} from the module it comes from
 */
function specOf(spec, from) {
	const [exported, local = exported] = spec.trim().split(/\s+as\s+/u);
	return { local: local.trim(), exported: exported.trim(), from };
}

/**
 * Follow a bare-reference target one hop into the module that exported it.
 * @param {{ local: string, exported: string, from: string }[]} map the importing module's imports
 * @param {string} name the local identifier
 * @param {((path: string) => string | null) | null} readFile reads a sibling module, or null
 * @returns {{ body?: string, why?: string }}
 */
function importedBody(map, name, readFile, hops = 2) {
	const spec = map.find((row) => row.local === name);
	if (!spec) return { why: "reference-target" };
	if (!readFile) return { why: "import" };
	const source = readFile(spec.from);
	if (source === null) return { why: "import" };
	const decl = new RegExp(`^export (?:async )?function ${spec.exported}\\(`, "mu").exec(source);
	if (decl) return { body: parenBody(source, decl.index + decl[0].length - 1).body };
	// A module that re-exports an imported function (`import { f } from "./x.js"` plus
	// `export { f }`, as Interface.js does for the globals.js feature store) is followed one
	// more hop; `hops` bounds the walk so an import cycle cannot loop (rule 21).
	const reexported = new RegExp(`^export \\{[^}]*\\b${spec.exported}\\b[^}]*\\};$`, "mu").test(
		source,
	);
	if (!reexported || hops <= 1) return { why: "import" };
	const base = dirname(spec.from);
	const inner = imports(source).map((row) => ({
		...row,
		from: row.from.startsWith(".") ? join(base, row.from) : row.from,
	}));
	return importedBody(inner, spec.exported, readFile, hops - 1);
}

/**
 * The facade's seam arities: `seam → arguments available after `this``, from the builders in
 * `FACADE_FILE`. Spreads (`...scriptCoreSeams`) are followed for up to three passes over a bounded
 * block list; a seam declared as a bare reference is followed to its own `function`/`const`.
 * @param {string} text FACADE_FILE source
 * @param {((path: string) => string | null) | null} [readFile] reads a sibling module, so a seam
 *   declared as a shorthand or a bare reference to an import can still be followed
 * @returns {{ arities: Map<string, number>, undecided: { name: string, why: string }[] }} the
 *   seams whose parameter list is visible, and the members whose is not (each with the reason)
 */
export function facadeArities(text, readFile = null) {
	const map = imports(text);
	const blocks = [];
	for (const name of FACADE_ROOTS) {
		const block = blockOf(
			text,
			name,
			name.startsWith("guiScript") || name.endsWith("Svc") ? "function" : "object",
		);
		if (block !== null) blocks.push(block);
	}
	const seen = new Set(blocks);
	for (let pass = 0; pass < 3; pass++) {
		const spreads = new Set();
		for (const block of blocks) {
			for (const match of block.matchAll(/^\t+\.\.\.([A-Za-z_$][\w$]*),$/gmu))
				spreads.add(match[1]);
		}
		let grew = false;
		for (const name of spreads) {
			const block = blockOf(text, name, "object");
			if (block !== null && !seen.has(block)) {
				seen.add(block);
				blocks.push(block);
				grew = true;
			}
		}
		if (!grew) break;
	}

	const arities = new Map();
	const aritiesSeen = new Map(); // name → every arity a literal gives it, to expose a conflict
	const undecided = [];
	for (const block of blocks) {
		for (const [name, member] of literalMembers(block)) {
			const shape = memberShape(member.rest, member.at, block);
			if (shape.kind === "inline") {
				const arity = arityOf(shape.body, 0);
				arities.set(name, arity);
				if (!aritiesSeen.has(name)) aritiesSeen.set(name, new Set());
				aritiesSeen.get(name).add(arity);
				continue;
			}
			if (shape.kind === "reference") {
				// Read the parameter list at the *declaration*, never the body: a body's first `(`
				// belongs to some inner call (it made `playMovie` read as one argument while
				// `playGameMovie(ref, flags)` takes two).
				const fn = new RegExp(`^\\t(?:async )?function ${shape.ref}\\(`, "mu").exec(text);
				const constFn = new RegExp(`^\\tconst ${shape.ref} = (?:async )?\\(`, "mu").exec(text);
				if (fn !== null) {
					const open = fn.index + fn[0].length - 1;
					const arity = arityOf(parenBody(text, open).body, 0);
					arities.set(name, arity);
					if (!aritiesSeen.has(name)) aritiesSeen.set(name, new Set());
					aritiesSeen.get(name).add(arity);
					continue;
				}
				if (constFn) {
					const open = constFn.index + constFn[0].length - 1;
					const arity = arityOf(parenBody(text, open).body, 0);
					arities.set(name, arity);
					if (!aritiesSeen.has(name)) aritiesSeen.set(name, new Set());
					aritiesSeen.get(name).add(arity);
					continue;
				}
				const imported = importedBody(map, shape.ref, readFile);
				if (imported.body !== undefined) {
					const arity = arityOf(imported.body, 0);
					arities.set(name, arity);
					if (!aritiesSeen.has(name)) aritiesSeen.set(name, new Set());
					aritiesSeen.get(name).add(arity);
					continue;
				}
				undecided.push({ name, why: imported.why });
				continue;
			}
			undecided.push({ name, why: shape.why });
		}
	}
	// A name that is undecided in one literal must not be judged on another literal's arity:
	// `game` is `() => gameRef.game` in one bag and `gameRef.game` (an object) in another.
	for (const row of undecided) arities.delete(row.name);
	// Two literals that disagree are an ambiguity, not a fact: object-literal spreads resolve by
	// *position*, which this scan does not model, so a name declared `(ref)` in the GUI facade and
	// `(ref, silent)` in a services bag is reported instead of guessed.
	for (const [name, values] of aritiesSeen) {
		if (values.size <= 1 || !arities.has(name)) continue;
		arities.delete(name);
		undecided.push({ name, why: "ambiguous" });
	}
	return { arities, undecided };
}

/**
 * The binding table's script-facing arity, keyed by name.
 * @param {string} text GUIScript.js source
 * @param {string | null} [facade] FACADE_FILE source; without it the 64 string aliases cannot be
 *   resolved and are simply absent (the fixture tests rely on that)
 * @param {((path: string) => string | null) | null} [readFile] reads a sibling module, for a
 *   facade seam that is a bare reference to an import
 * @returns {Map<string, number>} name → arguments available after `gs` (`Infinity` for `...rest`)
 */
export function bindingArities(text, facade = null, readFile = null) {
	const out = new Map();
	// 1. inline arrows: the parameter list is on the declaration.
	const entry = /^\t([A-Za-z_]\w*): \(/gmu;
	for (const match of text.matchAll(entry)) {
		const open = match.index + match[0].length - 1;
		const { body } = parenBody(text, open);
		out.set(match[1], arityOf(body));
	}
	// 2. bare references: follow the identifier to its exported function in this file.
	const exported = new Map();
	for (const match of text.matchAll(/^export function ([A-Za-z_$][\w$]*)\(/gmu)) {
		const open = match.index + match[0].length - 1;
		exported.set(match[1], parenBody(text, open).body);
	}
	for (const match of text.matchAll(/^\t([A-Za-z_]\w*): ([A-Za-z_$][\w$]*),$/gmu)) {
		const body = exported.get(match[2]);
		if (body !== undefined) out.set(match[1], arityOf(body));
	}
	// 3. string aliases: the facade member the call reaches with the same arguments.
	if (facade !== null) {
		const seams = facadeArities(facade, readFile).arities;
		for (const match of text.matchAll(/^\t([A-Za-z_]\w*): "([A-Za-z_$][\w$]*)",$/gmu)) {
			const arity = seams.get(match[2]);
			if (arity !== undefined) out.set(match[1], arity);
		}
	}
	return out;
}

/**
 * Every `svc.<Name>(…)` call in a file, with its argument count.
 * @param {string} text a GUIScripts module's source
 * @returns {{ name: string, args: number, line: number }[]} call sites
 */
export function calls(text) {
	const out = [];
	const code = stripComments(text);
	const call = /\bsvc\.([A-Za-z_]\w*)\s*\(/gu;
	for (const match of code.matchAll(call)) {
		const open = match.index + match[0].length - 1;
		const { body } = parenBody(text, open);
		out.push({
			name: match[1],
			args: countItems(body),
			line: text.slice(0, match.index).split("\n").length,
		});
	}
	return out;
}

/**
 * Compare the call sites against the table.
 * @param {Map<string, number>} arities binding arities
 * @param {{ name: string, args: number, line: number }[]} sites call sites
 * @param {string} [file] the file the sites came from, for the report
 * @returns {{ file: string, line: number, name: string, args: number, allowed: number }[]}
 */
export function overflows(arities, sites, file = "") {
	const bad = [];
	for (const site of sites) {
		const allowed = arities.get(site.name);
		if (allowed === undefined) continue; // see `unparsed` — never a silent pass
		if (site.args > allowed)
			bad.push({ file, line: site.line, name: site.name, args: site.args, allowed });
	}
	return bad;
}

/**
 * The call sites no table entry answers, grouped by name — the other half of rule 12: an unread
 * call is reported (with a count and a sample line) instead of skipped.
 * @param {Map<string, number>} arities every name the gate can answer
 * @param {{ name: string, args: number, line: number }[]} sites call sites of one file
 * @param {string} [file] the file the sites came from
 * @returns {{ total: number, answered: number, rate: number,
 *   names: { name: string, count: number, sample: { file: string, line: number } }[] }}
 */
export function unparsed(arities, sites, file = "") {
	const grouped = new Map();
	for (const site of sites) {
		if (arities.has(site.name)) continue;
		const row = grouped.get(site.name) ?? {
			name: site.name,
			count: 0,
			sample: { file, line: site.line },
		};
		row.count++;
		grouped.set(site.name, row);
	}
	const unknown = [...grouped.values()].reduce((count, row) => count + row.count, 0);
	const total = sites.length;
	return {
		total,
		answered: total - unknown,
		rate: total ? (total - unknown) / total : 1,
		names: [...grouped.values()].sort((a, b) => b.count - a.count),
	};
}

/**
 * The bindings a module lifts out of the facade: `const { getString, loadWindow: win } = svc;`.
 * The rule the judge uses is deliberately narrow — a name is judged only when (a) this file
 * destructures it from the `svc` object, (b) the facade or the binding table answers its member
 * with an arity, and (c) the file declares no `function`/`const`/`let`/`var` of that name, which
 * would shadow the lifted one (`shadowed()`). Anything else stays counted-but-unjudged.
 * @param {string} text a GUIScripts module's source
 * @returns {Map<string, string>} local name → the facade member it came from
 */
export function liftedBindings(text) {
	const out = new Map();
	for (const match of text.matchAll(/const \{([^}]+)\} = svc;/gu)) {
		for (const part of match[1].split(",")) {
			const [member, local = member] = part
				.trim()
				.split(":")
				.map((piece) => piece.trim());
			const name = local.split("=")[0].trim();
			if (/^[A-Za-z_$][\w$]*$/u.test(name) && /^[A-Za-z_$][\w$]*$/u.test(member))
				out.set(name, member);
		}
	}
	return out;
}

/**
 * A name a module declares for itself, which would shadow a lifted binding of the same spelling.
 * A destructuring is not a shadow — that is the lift being judged.
 * @param {string} text a GUIScripts module's source
 * @returns {(name: string) => boolean} the test
 */
export function shadowed(text) {
	const declared = new Set();
	for (const match of text.matchAll(
		/^\s*(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/gmu,
	))
		declared.add(match[1]);
	for (const match of text.matchAll(
		/^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/gmu,
	))
		declared.add(match[1]);
	return (name) => declared.has(name);
}

/**
 * The unqualified call sites of the lifted bindings, translated to the member they reach — the
 * same shape `calls()` produces, so `overflows()` judges them unchanged.
 * @param {string} text a GUIScripts module's source
 * @param {Map<string, string>} lifted local name → facade member
 * @returns {{ name: string, local: string, args: number, line: number }[]}
 */
export function liftedCalls(text, lifted) {
	const out = [];
	const code = stripComments(text);
	for (const [local, member] of lifted) {
		const pattern = new RegExp(`(?<![.\\w$])${local}\\s*\\(`, "gu");
		// Match the comment-stripped copy: a call inside `//` is not a call. Blanking keeps the
		// line numbers, so `line` below is the file's own line either way.
		for (const match of code.matchAll(pattern)) {
			// `function getString(a, b) {` is a declaration, not a call: the name appears call-shaped,
			// so without this the declaration would be counted (and reported) as a site.
			if (/(?:^|[^.\w$])function\s+$/u.test(code.slice(0, match.index))) continue;
			const open = match.index + match[0].length - 1;
			out.push({
				name: member,
				local,
				args: countItems(parenBody(code, open).body),
				line: code.slice(0, match.index).split("\n").length,
			});
		}
	}
	return out;
}

/**
 * The whole judgement for one module, so the rule is pinnable without running `main()`: which
 * lifted names are judged (the facade answers their member and nothing shadows them), how many
 * call sites each name carries, and the reason every remaining name stays unjudged. A name that
 * is destructured but never called carries no site and is therefore not a gap — `gs` and `game`
 * are the facade's own host objects, not bindings.
 * @param {string} text a GUIScripts module's source
 * @param {Map<string, number>} answered every name the gate can answer
 * @returns {{ total: number, judged: number, sites: { name: string, local: string,
 *   args: number, line: number }[], unjudged: { local: string, member: string,
 *   reason: "shadowed" | "no-arity", sites: number }[] }}
 */
export function liftedJudgement(text, answered) {
	const binds = liftedBindings(text);
	const isShadowed = shadowed(text);
	const perName = new Map(
		[...binds].map(([local, member]) => [local, liftedCalls(text, new Map([[local, member]]))]),
	);
	const judgeable = new Map(
		[...binds].filter(
			([local, member]) =>
				answered.has(member) && !isShadowed(local) && (perName.get(local)?.length ?? 0) > 0,
		),
	);
	const sites = liftedCalls(text, judgeable);
	const unjudged = [...binds]
		.filter(([local]) => !judgeable.has(local) && (perName.get(local)?.length ?? 0) > 0)
		.map(([local, member]) => ({
			local,
			member,
			reason: isShadowed(local) ? "shadowed" : "no-arity",
			sites: perName.get(local).length,
		}));
	const total = [...perName.values()].reduce((count, list) => count + list.length, 0);
	return { total, judged: sites.length, sites, unjudged };
}

/**
 * The unqualified calls a `const { … } = svc` destructuring puts out of the scanner's reach.
 * `calls()` only sees `svc.<Name>(…)`, so a module that lifts a binding into a local
 * (`const { getString } = svc;` — GUISTORE.js does it for 50 call sites) is invisible here. The
 * count is an *upper bound*: a name may also be a local function of the same spelling. Reported,
 * never judged — following the binding into scope would need a real scope walk, which this
 * scanner is not (rule 21).
 * @param {string} text a GUIScripts module's source
 * @returns {{ names: string[], calls: number }} destructured names, and the matching call sites
 */
export function destructuredCalls(text) {
	const names = new Set();
	for (const match of text.matchAll(/const \{([^}]+)\} = svc;/gu)) {
		for (const part of match[1].split(",")) {
			const name = part.trim().split(":").pop()?.trim() ?? "";
			if (/^[A-Za-z_$][\w$]*$/u.test(name)) names.add(name);
		}
	}
	let calls = 0;
	const code = stripComments(text);
	for (const name of names) {
		const pattern = new RegExp(`(?<![.\\w$])${name}\\s*\\(`, "gu");
		calls += [...code.matchAll(pattern)].length;
	}
	return { names: [...names].sort(), calls };
}

/** Every .js file under the callers directory. */
function callers(dir) {
	const out = [];
	for (const name of readdirSync(dir)) {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) out.push(...callers(path));
		else if (name.endsWith(".js")) out.push(path);
	}
	return out.sort();
}

/** The source of `FACADE_FILE` with that of its parts, as if they were one file: what a part is given (`boot.x`) is named `x` there. */
export function readFacade() {
	const file = join(ROOT, FACADE_FILE);
	const folder = file.replace(/\.js$/, "");
	const parts = readdirSync(folder).map((name) =>
		readFileSync(join(folder, name), "utf8")
			.replaceAll('from "./', 'from "./boot/')
			.replaceAll('from "../', 'from "./')
			.replace(/\bboot\.(?=\w)/g, ""),
	);
	return [readFileSync(file, "utf8"), ...parts].join("\n");
}

/** Reads what `FACADE_FILE` imports, by path or by the name of a package; null when there is no such module. */
export function moduleReader() {
	const beside = dirname(join(ROOT, FACADE_FILE));
	const projects = readProjects(ROOT);
	return (path) => {
		const file = fileOfName(projects, path);
		try {
			return readFileSync(file ? join(ROOT, file) : join(beside, path), "utf8");
		} catch {
			return null;
		}
	};
}

function main() {
	const bindings = readFileSync(join(ROOT, BINDINGS_FILE), "utf8");
	const facadeText = readFacade();
	const readModule = moduleReader();
	const facade = facadeArities(facadeText, readModule);
	const arities = bindingArities(bindings, facadeText, readModule);
	const failures = [];
	if (arities.size === 0) {
		console.error(
			`check-script-call-arity: no binding parsed out of ${BINDINGS_FILE} — the table moved`,
		);
		process.exitCode = 1;
		return;
	}
	if (facade.arities.size === 0) {
		console.error(
			`check-script-call-arity: no facade seam parsed out of ${FACADE_FILE} — the builders moved`,
		);
		process.exitCode = 1;
		return;
	}

	// The allowlists are part of the contract: a name that appears or disappears is a decision.
	const tableStart = bindings.indexOf("export const PY_BINDINGS = Object.freeze({");
	const tableEnd = bindings.indexOf("\n});", tableStart);
	const table = tableStart < 0 || tableEnd < 0 ? "" : bindings.slice(tableStart, tableEnd);
	const bindingNames = [...table.matchAll(/^\t([A-Za-z_]\w*): /gmu)].map((match) => match[1]);
	const hostOverridable = bindingNames.filter((name) => !arities.has(name)).sort();
	const expectedHost = [...HOST_OVERRIDABLE_BINDINGS].sort();
	if (hostOverridable.join() !== expectedHost.join()) {
		failures.push(
			`bindings without an arity changed: measured [${hostOverridable.join(", ")}], ` +
				`allowlist [${expectedHost.join(", ")}] — a new alias to a host-overridable seam is a decision`,
		);
	}
	const measuredUndecided = new Map(facade.undecided.map((row) => [row.name, row.why]));
	const allowlisted = [...UNDECIDED_SEAMS.keys()].sort().join();
	const measured = [...measuredUndecided.keys()].sort().join();
	if (allowlisted !== measured) {
		const added = [...measuredUndecided.keys()].filter((name) => !UNDECIDED_SEAMS.has(name));
		const gone = [...UNDECIDED_SEAMS.keys()].filter((name) => !measuredUndecided.has(name));
		failures.push(
			`facade seams without an arity changed: new [${added.join(", ")}], gone [${gone.join(", ")}] — ` +
				"name each new one in UNDECIDED_SEAMS with its reason, or teach the scan its shape",
		);
	}

	// A binding wins a name clash: `installPythonBindings` overwrites the facade member with the
	// binding of the same name, so the call lands on the binding.
	const answered = new Map(facade.arities);
	for (const [name, arity] of arities) answered.set(name, arity);
	// Names the tree really has, but whose arity the scan cannot read: counted, never judged.
	const known = new Set([...answered.keys(), ...bindingNames, ...measuredUndecided.keys()]);

	let sites = 0;
	let liftedSites = 0;
	let liftedJudged = 0;
	const liftedFiles = [];
	let resolved = 0;
	let unchecked = 0;
	const bad = [];
	const unknown = [];
	const uncheckedNames = new Map();
	for (const path of callers(join(ROOT, CALLERS_DIR))) {
		const found = calls(readFileSync(path, "utf8"));
		const file = relative(ROOT, path);
		sites += found.length;
		bad.push(...overflows(answered, found, file));
		const source = readFileSync(path, "utf8");
		const judgement = liftedJudgement(source, answered);
		if (judgement.total > 0) {
			for (const site of judgement.sites) {
				const allowed = answered.get(site.name);
				if (allowed === undefined || site.args <= allowed) continue;
				bad.push({
					file,
					line: site.line,
					name: site.local,
					args: site.args,
					allowed,
				});
			}
			liftedSites += judgement.total;
			liftedJudged += judgement.judged;
			liftedFiles.push(
				`${file}: ${judgement.total} site(s), ${judgement.judged} judged` +
					(judgement.unjudged.length
						? `, unjudged ${judgement.unjudged
								.map((row) =>
									row.reason === "shadowed"
										? `${row.local} (shadowed)`
										: `${row.local} (${row.member}: no arity)`,
								)
								.join(", ")}`
						: ""),
			);
		}
		for (const site of found) {
			if (answered.has(site.name)) {
				resolved++;
				continue;
			}
			if (known.has(site.name)) {
				unchecked++;
				const row = uncheckedNames.get(site.name) ?? {
					name: site.name,
					count: 0,
					file,
					line: site.line,
				};
				row.count++;
				uncheckedNames.set(site.name, row);
				continue;
			}
			unknown.push({ name: site.name, count: 1, file, line: site.line });
		}
	}
	const rate = sites ? (resolved + unchecked) / sites : 1;

	console.log(
		`check-script-call-arity: ${arities.size}/${bindingNames.length} binding(s) with an arity ` +
			`(+${facade.arities.size} facade seam(s)), ${sites} svc.* call site(s), ` +
			`${bad.length} over an arity, ${resolved} judged, ${unchecked} unchecked ` +
			`(${[...uncheckedNames.keys()].sort().join(", ") || "none"}), ${sites - resolved - unchecked} unknown`,
	);
	console.log(
		`  resolution ${(rate * 100).toFixed(2)}% (floor ${(PARSE_FLOOR * 100).toFixed(0)}%); ` +
			`names without an arity: ${HOST_OVERRIDABLE_BINDINGS.size} host-overridable binding(s), ` +
			`${UNDECIDED_SEAMS.size} facade seam(s) — see HOST_OVERRIDABLE_BINDINGS / UNDECIDED_SEAMS`,
	);
	const overflowCounts = new Map();
	for (const row of bad) overflowCounts.set(row.name, (overflowCounts.get(row.name) ?? 0) + 1);
	for (const row of bad) {
		const known = KNOWN_OVERFLOWS.has(row.name);
		console.error(
			`  ${known ? "known " : ""}${row.file}:${row.line} svc.${row.name}(${row.args}) ` +
				`vs binding ${row.allowed}${known ? " — a facade seam drops the extra argument" : ""}`,
		);
	}
	const measuredOverflows = [...overflowCounts].sort().join();
	const allowedOverflows = [...KNOWN_OVERFLOWS].sort().join();
	if (measuredOverflows !== allowedOverflows)
		failures.push(
			`overflows changed: measured {${measuredOverflows}}, known {${allowedOverflows}} — ` +
				"fix the seam and delete its row, or the new one is a decision",
		);
	if (liftedSites > 0) {
		console.log(
			`  destructured: ${liftedSites} unqualified call(s) in ${liftedFiles.length} file(s), ` +
				`${liftedJudged} judged against their member, ${liftedSites - liftedJudged} unjudged`,
		);
		for (const row of liftedFiles) console.log(`    ${row}`);
	}
	for (const row of unknown.slice(0, 5)) {
		console.error(
			`  unparsed: ${row.file}:${row.line} svc.${row.name}(…) — neither a binding nor a facade seam`,
		);
	}
	for (const row of failures) console.error(`  ${row}`);
	if (unchecked > UNCHECKED_CEILING)
		failures.push(`unchecked call sites ${unchecked} over the ceiling ${UNCHECKED_CEILING}`);
	if (rate < PARSE_FLOOR) failures.push(`resolution ${(rate * 100).toFixed(2)}% under PARSE_FLOOR`);
	if (failures.length) process.exitCode = 1;
}

if (process.argv[1]?.endsWith("check-script-call-arity.mjs")) main();
