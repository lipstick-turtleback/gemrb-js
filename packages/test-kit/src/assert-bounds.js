// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * assert-bounds.js — keep a *failing* assertion from eating the machine
 * (AGENTS.md rule 22; measured 2026-12-08, the r2202 incident).
 *
 * What happened: one stale pin, `assert.equal(fallback.textarea, area)`, compared
 * `undefined` with a `TextArea`. The assertion failed — correctly — and then node
 * built the failure report by inspecting/diffing the operand, which is an engine
 * object: `Control` ↔ `View` ↔ `ScrollView` ↔ `ScrollBar` is a cyclic graph, and a
 * full-depth `util.inspect` of a 20-line TextArea is already **16 MB of text**
 * (measured: 170 ms, +210 MB RSS). Feeding that into the diff machinery grows the
 * process past **1.2 GiB in well under 250 ms** — synchronously, so no timer of ours
 * can even observe it, and `--max-old-space-size` does not stop it.
 *
 * The incident: two unguarded runs peaked at 75 GB and 120 GB. The engine was fine;
 * the *test's failure message* was the leak.
 *
 * So: patch the equality asserts of `node:assert` (and `node:assert/strict`) to
 * decide equality with a cheap structural check first, and — when the operands
 * differ and either side is a class instance (not plain data) — throw a bounded
 * `AssertionError` that carries short *strings* instead of the live objects.
 * `Util.inspect` depth is capped and the text is clamped, so message size is O(1) no
 * matter how large or cyclic the operand graph is. Passing assertions and plain-data
 * failures keep node's own behavior and messages.
 *
 * Loaded with `--import` by `npm test` (see package.json). Test-suite only: the engine
 * never sees this file.
 */

import assertLoose from "node:assert";
import assertStrict from "node:assert/strict";
import { inspect, isDeepStrictEqual } from "node:util";

/** Longest text one bounded operand description may contribute to a message. */
const MAX_OPERAND_CHARS = 600;
/** Depth used for the shallow description: enough to name a field, not to walk a graph. */
const SHALLOW_DEPTH = 1;

/** True for class instances / functions — the graphs whose inspect is unbounded. */
function isObjectGraph(value) {
	const type = typeof value;
	if (type === "function") return true;
	if (type !== "object" || value === null) return false;
	if (Array.isArray(value)) return false;
	const proto = Object.getPrototypeOf(value);
	return proto !== null && proto !== Object.prototype;
}

/** A bounded, human-useful description: class name plus one level of fields. */
export function describeOperand(value) {
	try {
		if (!isObjectGraph(value)) return inspect(value, { depth: 0, breakLength: Infinity });
		const name = value.constructor?.name ?? "object";
		let body;
		try {
			body = inspect(value, {
				depth: SHALLOW_DEPTH,
				maxArrayLength: 4,
				maxStringLength: 80,
				breakLength: Infinity,
				compact: true,
			});
		} catch (err) {
			// rule 12: exempt, the reason stands in the message of the assertion
			body = `<uninspectable: ${err.message}>`;
		}
		if (body.length > MAX_OPERAND_CHARS) {
			body = `${body.slice(0, MAX_OPERAND_CHARS)}… (${body.length} chars truncated)`;
		}
		return `${name} ${body}`;
	} catch (err) {
		// Never let the guard itself throw inside an assertion (rule 12: exempt, the reason goes to the test's own output).
		process.stderr.write(`[assert-bounds] could not describe an operand: ${err.message}\n`);
		return "<undescribable operand>";
	}
}

/**
 * Build the bounded failure. Only *strings* go into the error: an `AssertionError`
 * that keeps `actual`/`expected` alive re-opens the same inspect cost in every
 * consumer (reporters, `console.log(error)`, TAP serialization).
 */
function boundedFailure({ operator, actual, expected, message, hint }) {
	const text =
		`${message ? `${message}: ` : ""}${operator} failed (assert-bounds, AGENTS.md rule 22)\n` +
		`  actual:   ${describeOperand(actual)}\n` +
		`  expected: ${describeOperand(expected)}\n` +
		`  ${hint}\n` +
		`  (the operands are class instances, so the live objects are deliberately not attached: ` +
		`a full/cyclic inspect of one engine object can allocate gigabytes and killed the machine twice)`;
	const err = new assertLoose.AssertionError({
		message: text,
		operator,
		actual: undefined,
		expected: undefined,
		stackStartFn: boundedFailure,
	});
	return err;
}

/** Marks an already-patched assert so a second `--import` cannot double-wrap it. */
const BOUNDED = Symbol.for("grb.assertBounds");

const HINT_IDENTITY =
	"an identity assertion on two distinct objects usually pins a field that was renamed or removed — inspect the operands' first level above and fix the pin, not the engine";

/**
 * Wrap one equality assert. `decide` returns true when the operands are equal
 * (cheap, structural, no inspect); `guarded` says whether a *failure* must take the
 * bounded path instead of node's (only when an operand is a class instance).
 */
function wrap(target, name, { operator, equalLoose = false, structural = false, guarded }) {
	const original = target?.[name];
	if (typeof original !== "function" || original[BOUNDED]) return false;
	// Rest args, not three named parameters: node's assert distinguishes a
	// three-argument call carrying `message: undefined` from a two-argument call and
	// throws inside `innerFail` for the former (measured 2026-12-08), so the forwarded
	// *count* has to be preserved exactly.
	const wrapped = function patchedAssert(...args) {
		const [actual, expected] = args;
		const message = args[2];
		// Fast path first: unless a class instance is involved, this wrapper adds
		// nothing — hand the call straight to node so plain-data asserts keep both
		// their exact semantics and their exact cost (a pre-check here would compare
		// every big table twice).
		if (!guarded(actual, expected)) return original.apply(this, args);
		let same;
		if (equalLoose) {
			// biome-ignore lint/suspicious/noDoubleEquals: node's `assert.equal` is deliberately ==
			same = actual == expected;
		} else {
			same = Object.is(actual, expected) || (structural && isDeepStrictEqual(actual, expected));
		}
		if (same) return original.apply(this, args);
		throw boundedFailure({
			operator,
			actual,
			expected,
			message: typeof message === "string" ? message : undefined,
			hint: HINT_IDENTITY,
		});
	};
	// Keep the original's own properties/arity visible to anything that inspects the fn.
	Object.defineProperty(wrapped, "name", { value: original.name, configurable: true });
	Object.defineProperty(wrapped, BOUNDED, { value: true });
	target[name] = wrapped;
	return true;
}

const eitherInstance = (a, b) => isObjectGraph(a) || isObjectGraph(b);

/** Install the bounds; returns the names that were patched (for the pinning test). */
export function installAssertBounds() {
	const patched = [];
	const plan = [
		{ name: "equal", operator: "assert.equal (==)", equalLoose: true },
		{ name: "strictEqual", operator: "assert.strictEqual (===)" },
		{ name: "deepEqual", operator: "assert.deepEqual", structural: true },
		{ name: "deepStrictEqual", operator: "assert.deepStrictEqual", structural: true },
	];
	for (const entry of plan) {
		for (const target of [assertLoose, assertStrict]) {
			if (wrap(target, entry.name, { ...entry, guarded: eitherInstance })) {
				patched.push(`${entry.name}`);
			}
		}
	}
	return [...new Set(patched)];
}

installAssertBounds();
