// SPDX-License-Identifier: GPL-2.0-or-later
// DisplayMessage's two DisplayString overloads (core/DisplayMessage.cpp:194–198 and
// :262–265). The GUIColors overload resolves the enum through GetColor and delegates
// to the Color overload; every script call site passes the enum (Actions.cpp:305,314,
// 323,330, 2632), so a port that skipped the conversion called `Color.packed()` on a
// number and threw TypeError inside ProcessActions once the MsgSys window resolved.
import assert from "node:assert/strict";
import test from "node:test";
import { Color, ColorBlack } from "@gemrb-js/formats/core/RGBAColor.js";
import { DisplayMessage, format, GUIColors, STRREF_INVALID } from "../src/core/DisplayMessage.js";
import { TextArea } from "../src/core/GUI/TextArea.js";

const WHITE = new Color(0xff, 0xff, 0xff, 0xff);
const ORANGE = new Color(0xff, 0x80, 0x00, 0xff);

/** A TextArea sink that records the markup DisplayString writes (instanceof holds). */
function textAreaStub() {
	const stub = Object.assign(Object.create(TextArea.prototype), {
		visible: false,
		appended: [],
		scriptingRefs: [],
	});
	stub.isVisible = () => stub.visible;
	stub.setText = () => {};
	stub.appendText = (t) => {
		stub.appended.push(String(t));
	};
	return stub;
}

/** colors.2da stand-in: only WHITE resolves; every other row name is unknown. */
const colorsTable = {
	getRowName: (c) => (c === GUIColors.WHITE ? "WHITE" : `ROW${c}`),
};

function messageDouble({ messageTextArea = true } = {}) {
	const seen = { colorNames: [], strrefs: [] };
	const markup = [];
	const ta0 = textAreaStub();
	const services = {
		loadTable: (name) => (name === "colors" ? colorsTable : null),
		getColor: (name) => {
			seen.colorNames.push(name);
			return name === "WHITE" ? WHITE : ColorBlack;
		},
		getString: (ref) => {
			seen.strrefs.push(ref);
			return `line ${ref}`;
		},
		displayMarkup: (t) => markup.push(t),
		getMessageLabel: () => null,
		getMessageTextArea: (which) => (which === 0 && messageTextArea ? ta0 : null),
	};
	return { dm: new DisplayMessage(services), ta0, markup, seen, services };
}

test("displayStringRef resolves a GUIColors enum through GetColor (DisplayMessage.cpp:257–260)", () => {
	const { dm, markup, seen } = messageDouble();
	// Actions.cpp:305 — the shape every script uses.
	assert.doesNotThrow(() => dm.displayStringRef(42, GUIColors.WHITE, 2 /* SOUND */));
	assert.deepEqual(seen.colorNames, ["WHITE"], "the enum is looked up by its colors.2da row name");
	assert.deepEqual(seen.strrefs, [42], "the strref is resolved through GetString");
	assert.deepEqual(markup, [format(WHITE, "line 42")], "the packed colour reaches the markup");
});

test("an unknown GUIColors row falls back to ColorBlack, never to a number", () => {
	const { dm, markup } = messageDouble();
	dm.displayStringRef(7, 25 /* a row colors.2da does not carry */, 0);
	assert.deepEqual(markup, [format(ColorBlack, "line 7")]);
});

test("the Color overload passes a Color through untouched (:194–198)", () => {
	const { dm, markup, seen } = messageDouble();
	dm.displayStringRef(9, ORANGE, 0);
	assert.deepEqual(seen.colorNames, [], "no colors.2da lookup for an already-resolved Color");
	assert.deepEqual(markup, [format(ORANGE, "line 9")]);
});

test("an INVALID strref returns before any sink or colour work (:196)", () => {
	const { dm, markup, seen } = messageDouble();
	dm.displayStringRef(STRREF_INVALID, GUIColors.WHITE, 0);
	assert.deepEqual(markup, []);
	assert.deepEqual(seen.strrefs, [], "GetString is never reached");
	assert.deepEqual(seen.colorNames, [], "GetColor is never reached");
});

test("the host sink observes a Color, not a GUIColors number (DisplayMessage.cpp:229–231)", () => {
	const { dm, services } = messageDouble({ messageTextArea: false });
	const observed = [];
	services.displayMessage = (text, color, target) => observed.push([text, color, target]);
	dm.displayStringRef(11, GUIColors.WHITE, 0);
	assert.equal(observed.length, 1);
	assert.ok(observed[0][1] instanceof Color, "the seam receives a Color");
	assert.equal(observed[0][1].packed(), WHITE.packed());
});

test("displayStringName's GUIColors overload resolves through the same GetColor (:364–372)", () => {
	const { dm, markup, seen } = messageDouble();
	dm.displayStringName("hello", GUIColors.WHITE, null);
	assert.deepEqual(seen.colorNames, ["WHITE"]);
	// no speaker name → the text arm, routed to the message textarea with the same colour
	assert.deepEqual(markup, [format(WHITE, "hello")]);
});
