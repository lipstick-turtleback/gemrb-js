// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import "../../scripts/jsx-hooks.mjs";

const { openPrepareWizard, Picture } = await import("./prepare-wizard.jsx");

/** All elements of a drawn page; the parts that paint a canvas stay closed. */
function elements(node, found = []) {
	if (Array.isArray(node)) for (const one of node) elements(one, found);
	else if (node?.type) {
		const { type, props } = node;
		if (typeof type !== "function") found.push(node);
		else if (type === Picture || type.name === "Shown") return found;
		else return elements(type(props), found);
		elements(props.children, found);
	}
	return found;
}
const words = (node) =>
	Array.isArray(node)
		? node.map(words).join("")
		: node?.type
			? words(typeof node.type === "function" ? "" : node.props.children)
			: node === null || node === undefined || typeof node === "boolean"
				? ""
				: String(node);

function open() {
	const [closes, looks, frames] = [[], [], []];
	let page = null;
	const dialog = { showModal: () => {}, querySelector: () => null };
	const wizard = openPrepareWizard(
		dialog,
		[
			{
				id: "windows",
				title: "Windows",
				text: "Frames",
				entries: Array(3),
				ready: { pictures: 0, bytes: 0 },
			},
			{
				id: "icons",
				title: "Icons",
				text: "Items",
				entries: Array(9),
				ready: { pictures: 1200, bytes: 3e6 },
			},
		],
		{ close: (play) => closes.push(play), look: () => looks.push(1) },
		{
			show: (node) => {
				page = node;
			},
			frame: (draw) => frames.push(draw),
		},
	);
	const all = () => elements(page);
	return {
		wizard,
		dialog,
		closes,
		looks,
		frames,
		all,
		text: () =>
			all()
				.map(({ props }) =>
					[props.children]
						.flat()
						.filter((c) => !c?.type)
						.map(words)
						.join(""),
				)
				.join("|"),
		button: (label) =>
			all().find(({ type, props }) => type === "button" && words(props.children) === label),
		draw: () => {
			for (const draw of frames.splice(0)) draw();
		},
	};
}
const work = {
	kinds: [{ id: "icons", title: "Icons", total: 4, done: 1, pictures: 2, failed: 1, bytes: 2e6 }],
	recent: [{ id: 7, name: "SW1H04", title: "Long Sword" }],
};

test("the player chooses the kinds, and sees what is there already", async () => {
	const { wizard, all, text, button, draw, frames } = open();
	assert.match(text(), /Not made yet/);
	assert.match(text(), /From 3 game files/);
	assert.match(text(), /1,200 kept/);
	const boxes = () => all().filter(({ type }) => type === "input");
	assert.deepEqual(
		boxes().map(({ props }) => props.checked),
		[true, true],
	);
	boxes()[0].props.onChange();
	boxes()[1].props.onChange();
	assert.equal(frames.length, 1, "drawn once for each picture of the screen");
	draw();
	assert.equal(button("Start").props.disabled, true, "nothing to do");
	boxes()[1].props.onChange();
	draw();
	button("Start").props.onClick();
	assert.deepEqual(
		(await wizard.chosen).map(({ id }) => id),
		["icons"],
	);
});

test("it tells how far it is, stops once, and then offers the pictures and the game", () => {
	const { wizard, dialog, closes, looks, all, text, button, draw } = open();
	button("Start").props.onClick();
	assert.match(text(), /Looking for pictures/);
	wizard.changed(work);
	draw();
	assert.match(text(), /1 of 4 done, 3 to go · 2 pictures, 2\.0 MB/);
	assert.match(text(), /, 1 left out/);
	assert.match(text(), /Long Sword/, "by its name in the game");
	assert.ok(all().some(({ type, props }) => type === "progress" && props.value === 0.25));
	let kept = false;
	const pressed = { target: dialog, preventDefault: () => (kept = true) };
	dialog.oncancel(pressed);
	draw();
	assert.ok(kept && wizard.signal.aborted, "Escape stops and does not close");
	assert.equal(button("Finishing the last ones…").props.disabled, true);
	assert.deepEqual(closes, []);
	wizard.end("stopped");
	assert.match(text(), /Stopped/);
	button("See the pictures").props.onClick();
	button("Play now").props.onClick();
	button("Back to the title page").props.onClick();
	dialog.oncancel(pressed);
	assert.deepEqual([looks, closes], [[1], [true, false, false]]);
	for (const end of ["done", "full", "failed"]) wizard.end(end);
	wizard.end("unable");
	assert.equal(button("Play now"), undefined, "the way on is the title page");
});
