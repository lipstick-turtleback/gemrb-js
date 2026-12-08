// SPDX-License-Identifier: GPL-2.0-or-later
// r2123 pins: GUI-15 — `ContainsView` refuses null first and matches a direct child
// before recursing (View.cpp:534–553).
//
// The port had neither leading test: it answered correctly only because the recursion
// bottomed out, and it descended into every child to find the child itself. The second
// half is observable — a child whose own tree explodes when walked must still answer
// "yes, I am the view you asked about" — which is why this is a behavioural pin and not
// a source read.

import assert from "node:assert/strict";
import test from "node:test";
import { View } from "../src/core/GUI/View.js";

/** A bare view carrying only what `containsView` reads. */
function view(subViews = []) {
	return Object.assign(Object.create(View.prototype), { subViews });
}

/** A view that answers nothing: any call to it means the parent descended. */
function explosiveChild() {
	const child = view();
	child.containsView = () => {
		throw new Error("descended into the child instead of answering directly");
	};
	return child;
}

test("a null or undefined view is refused before anything is walked", () => {
	const child = explosiveChild();
	const root = view([child]);
	assert.equal(root.containsView(null), false); // View.cpp:536–538
	assert.equal(root.containsView(undefined), false);
	// The buggy shape reached the child with the null and would have exploded here.
	assert.equal(root.containsView(child), true);
});

test("identity and descendants answer true; a stranger answers false", () => {
	const deep = view();
	const child = view([deep]);
	const root = view([child]);
	const stranger = view([view()]);
	assert.equal(root.containsView(root), true);
	assert.equal(root.containsView(child), true);
	assert.equal(root.containsView(deep), true);
	assert.equal(root.containsView(stranger), false);
	assert.equal(deep.containsView(root), false, "containment is not symmetric");
});

test("a direct child matches without descending into it (View.cpp:545–547)", () => {
	const child = explosiveChild();
	const root = view([child]);
	// Answering "yes" must come from the identity test, before the recursion.
	assert.equal(root.containsView(child), true);
	// Asking about something the child does not hold still recurses — the other half.
	assert.throws(() => root.containsView(view()), /descended into the child/u);
});
