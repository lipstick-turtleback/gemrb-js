// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { functionsOf, globalsOf, problemsOf } from "./check-structure.mjs";

const source = `let a = 1;
export let b;
const c = 2;
export function long(
	one,
) {
	let inside = 0;
	return inside;
}
async function short() {}
function two({
	x,
}) {
	return x;
}
`;

test("variables and functions at the top of a module are counted, those inside are not", () => {
	assert.equal(globalsOf(source), 2);
	assert.deepEqual(functionsOf(source), [
		["long", 6],
		["two", 5],
	]);
});

test("more is refused, less lowers the number, and a function that is gone leaves the list", () => {
	const files = [{ path: "a.js", source }];
	const ask = (limits) =>
		problemsOf(files, { mostGlobals: 2, mostLines: 6, long: new Map(), ...limits });
	assert.deepEqual(ask({}), []);
	assert.match(ask({ mostGlobals: 1 })[0], /2 variables/);
	assert.match(ask({ mostGlobals: 3 })[0], /can fall from 3 to 2/);
	assert.match(ask({ mostLines: 5 })[0], /a\.js long: 6 lines, 5 allowed/);
	assert.deepEqual(ask({ mostLines: 5, long: new Map([["a.js long", 9]]) }), []);
	assert.match(ask({ long: new Map([["a.js long", 900]]) })[0], /can fall from 900 to 6/);
	assert.match(ask({ long: new Map([["a.js gone", 9]]) })[0], /is gone/);
});
