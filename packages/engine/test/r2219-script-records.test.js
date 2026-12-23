// SCRIPTMEM-1: the names of one string (GameScript.h:121–139,155–163) share their accessors, so a
// place's tens of thousands of script records do not carry closures of their own.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { defineStringUnion } from "../src/core/GameScript/ActionParams.js";
import { makeObject } from "../src/core/GameScript/GameScript.js";

const getter = (record, name) => Object.getOwnPropertyDescriptor(record, name).get;

test("an action's string has one value under all its names, separate from other records", () => {
	const one = defineStringUnion({ string0Parameter: "a", string1Parameter: "b" });
	const two = defineStringUnion({ string0Parameter: "c", string1Parameter: "d" });
	one.resref0Parameter = "SPWI304";
	assert.deepEqual([one.string0Parameter, one.variable0Parameter], ["SPWI304", "SPWI304"]);
	assert.deepEqual([two.resref0Parameter, two.variable1Parameter], ["c", "d"]);
	assert.deepEqual(
		Object.keys(one),
		["string0Parameter", "string1Parameter"],
		"aliases stay hidden",
	);
	assert.equal(getter(one, "resref0Parameter"), getter(two, "resref0Parameter"), "shared");
});

test("an object's name is cut to the length of the name it is read by", () => {
	const [one, two] = [makeObject(), makeObject()];
	one.objectNameVar = "a name longer than eight";
	assert.equal(one.objectName, "a name longer than eight");
	assert.equal(one.objectNameRef, "a name l");
	assert.equal(two.objectName, "");
	assert.equal(getter(one, "objectNameRef"), getter(two, "objectNameRef"), "shared");
});
