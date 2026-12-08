// SPDX-License-Identifier: GPL-2.0-or-later
// Pins the bounded-assert guard (scripts/test-assert-bounds.mjs, AGENTS.md rule 22).
// The incident it prevents: one stale pin compared `undefined` with a TextArea, and
// building that failure message grew the process past 1.2 GiB in <250 ms (measured);
// two unguarded runs reached 75 GB and 120 GB. So the guard is not cosmetic — these
// tests are the machine not dying again.

import assertLoose from "node:assert";
import assert from "node:assert/strict";
import { test } from "node:test";
import { describeOperand, installAssertBounds } from "./test-assert-bounds.mjs";

/** A deliberately hostile operand: cyclic, with a large array and a huge string. */
class GraphNode {
	constructor(tag, blob = "x") {
		this.tag = tag;
		this.self = this; // cycle
		this.children = [];
		this.blob = blob.repeat(20_000);
	}
}

/** Two distinct roots, each with a child pointing back at its parent (a real cycle). */
function graphPair() {
	const make = (tag) => {
		const root = new GraphNode(tag);
		const child = new GraphNode(`${tag}-child`, "y");
		child.parent = root;
		root.children.push(child);
		return root;
	};
	return [make("a"), make("b")];
}
function shallowNode(tag) {
	const node = { tag, self: null, children: [], blob: "y".repeat(50_000) };
	node.self = node;
	return node;
}

test("a failing identity assert on a class instance reports a short, named message", () => {
	const [a, b] = graphPair();
	let err;
	try {
		assert.equal(a, b);
	} catch (caught) {
		err = caught;
	}
	assert.ok(err, "the assertion must still fail");
	assert.ok(err.message.includes("assert-bounds"), "the bounded path is named");
	assert.ok(err.message.includes("GraphNode"), "the operand's class is named");
	assert.ok(
		err.message.length < 1400,
		`the message stays short no matter how big the operand graph is (got ${err.message.length})`,
	);
});

test("the bounded failure never attaches the live operands", () => {
	const [a, b] = graphPair();
	let err;
	try {
		assert.equal(a, b);
	} catch (caught) {
		err = caught;
	}
	assert.ok(err);
	// Attaching them is what re-opens the unbounded inspect in reporters/TAP output.
	assert.equal(err.actual, undefined);
	assert.equal(err.expected, undefined);
	assert.ok(err.message.length < 1400, "and the message stays small");
});

test("passing assertions behave exactly as node's", () => {
	const same = shallowNode("a");
	assert.equal(same, same); // identity
	assert.equal(1, 1);
	assert.notEqual(1, 2);
	// The loose module keeps `==`: that path must still be loose after patching.
	assertLoose.equal(1, "1");
	assert.deepEqual({ a: [1, 2] }, { a: [1, 2] });
	assert.deepStrictEqual({ a: 1 }, { a: 1 });
	assert.throws(() => {
		throw new TypeError("boom");
	}, TypeError);
});

test("a plain-data mismatch keeps node's own message", () => {
	let err;
	try {
		assert.deepEqual({ a: 1 }, { a: 2 });
	} catch (caught) {
		err = caught;
	}
	assert.ok(err);
	assert.ok(!err.message.includes("assert-bounds"), "plain data does not take the bounded path");
});

test("describeOperand clamps a graph to a short description", () => {
	const text = describeOperand(graphPair()[0]);
	assert.ok(text.startsWith("GraphNode"), "names the class first");
	assert.ok(text.length <= 700, `clamped (got ${text.length})`);
});

test("installing twice does not double-wrap the asserts", () => {
	assert.deepEqual(installAssertBounds(), [], "already patched by the --import hook");
});
