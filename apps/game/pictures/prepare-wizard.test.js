// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import "../testing/jsx-hooks.mjs";

const { Compare, Picture, Shown } = await import("./dialog-parts.jsx");
const { openPrepareWizard } = await import("./prepare-wizard.jsx");
/** These paint a canvas, so they stay closed here. */
const PAINTERS = [Compare, Picture, Shown];

/** All elements of a drawn page, the closed parts among them. */
function elements(node, found = []) {
	if (Array.isArray(node)) for (const one of node) elements(one, found);
	else if (node?.type) {
		const { type, props } = node;
		if (typeof type === "function" && !PAINTERS.includes(type)) return elements(type(props), found);
		found.push(node);
		if (typeof type === "function") return found;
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
	const boxes = () => all().filter(({ props }) => props.type === "checkbox");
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

test("icons have two qualities, windows one", async () => {
	const { wizard, all, button, draw } = open();
	const radio = (id) => all().find(({ props }) => props["data-prepare"] === id);
	assert.equal(radio("fast").props.checked, true);
	radio("super").props.onChange();
	draw();
	assert.equal(radio("super").props.checked, true);
	const icons = all().filter(({ props }) => props.type === "checkbox")[1];
	const field = () => all().find(({ type }) => type === "fieldset");
	assert.equal(field().props.disabled, false);
	icons.props.onChange();
	draw();
	assert.equal(field().props.disabled, true, "there is nothing to choose for windows alone");
	button("Start").props.onClick();
	await wizard.chosen;
	assert.equal(wizard.quality, "super");
	const text = () =>
		all()
			.map(({ props }) => words(props.children))
			.join("|");
	wizard.changed({ ...work, at: 0 });
	wizard.end("unable");
	assert.match(text(), /Super quality does not work here/);
	wizard.changed({ kinds: [{ ...work.kinds[0], id: "windows" }], recent: [], at: 0 });
	wizard.end("unable");
	assert.match(text(), /This computer can’t enlarge pictures/);
});

test("it tells how far it is, stops once, and then offers the pictures and the game", () => {
	const { wizard, dialog, closes, looks, all, text, button, draw } = open();
	button("Start").props.onClick();
	assert.match(text(), /Looking for pictures/);
	wizard.changed(work);
	draw();
	assert.match(text(), /1 of 4 done, 3 to go · 2 pictures, 2\.0 MB/);
	assert.match(text(), /, 1 left out/);
	const [latest] = all().filter(({ type }) => type === Shown);
	assert.equal(latest.props.picture.title, "Long Sword", "by its name in the game");
	assert.ok(all().some(({ type, props }) => type === "progress" && props.value === 0.25));
	let kept = false;
	assert.match(text(), /25%/);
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

test("the large picture is one worth a look, and it stays long enough for one", (t) => {
	const clock = { now: 1000 };
	t.mock.method(performance, "now", () => clock.now);
	const { wizard, all, button, draw } = open();
	button("Start").props.onClick();
	const show = (...recent) => {
		wizard.changed({ ...work, recent });
		draw();
		return all().find(({ type }) => type === Compare)?.props.picture.id;
	};
	const picture = (id, side) => ({ id, name: `P${id}`, before: { w: side, h: side } });
	assert.equal(show(picture(1, 4)), undefined, "a speck fills no square");
	assert.equal(show({ id: 2, name: "P2", before: null }), undefined, "nothing to compare with");
	assert.equal(show(picture(4, 4), picture(3, 64)), 3);
	clock.now += 1000;
	assert.equal(show(picture(5, 64)), 3, "a moment later it is still there");
	clock.now += 3000;
	assert.equal(show(picture(6, 4)), 3, "there is no better one");
	assert.equal(show(picture(7, 64)), 7);
});
