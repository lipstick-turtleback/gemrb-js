// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { LAB_PRESETS, mountLab, quotedRefs } from "./lab.js";

test("quotedRefs extracts resource names, upper-cased, ignoring long strings", () => {
	assert.deepEqual(quotedRefs('CreateVisualEffectObject("spfirepi",Myself)'), ["SPFIREPI"]);
	assert.deepEqual(quotedRefs('ForceSpellPointRES("SPWI304",[500.600])'), ["SPWI304"]);
	assert.deepEqual(quotedRefs("MoveToPoint([1.2])"), []);
	assert.deepEqual(quotedRefs('SetGlobal("THIS_IS_TOO_LONG_FOR_A_RESREF",GLOBAL,1)'), []);
});

test("lab presets are well formed: unique labels, balanced brackets, placeholders only {x}/{y}", () => {
	const labels = new Set();
	for (const p of LAB_PRESETS) {
		assert.ok(p.group && p.label && p.action, `${p.label} has all fields`);
		assert.ok(!labels.has(p.label), `duplicate label ${p.label}`);
		labels.add(p.label);
		assert.equal(
			(p.action.match(/\(/g) ?? []).length,
			(p.action.match(/\)/g) ?? []).length,
			p.action,
		);
		assert.equal(
			(p.action.match(/\[/g) ?? []).length,
			(p.action.match(/\]/g) ?? []).length,
			p.action,
		);
		const unknown = [...p.action.matchAll(/\{(\w+)\}/g)]
			.map((m) => m[1])
			.filter((n) => n !== "x" && n !== "y");
		assert.deepEqual(unknown, [], p.action);
	}
});

test("rebooting the Lab replaces presets and leaves only the current engine's handlers", (t) => {
	class Element extends EventTarget {
		children = [];
		append(item) {
			this.children.push(item);
		}
		replaceChildren(...items) {
			this.children = items;
		}
	}
	for (const [name, value] of Object.entries({
		document: { createElement: () => new Element() },
		Option: class {},
	})) {
		const original = Object.getOwnPropertyDescriptor(globalThis, name);
		Object.defineProperty(globalThis, name, { value, configurable: true });
		t.after(() => {
			if (original) Object.defineProperty(globalThis, name, original);
			else delete globalThis[name];
		});
	}
	const nodes = new Map(
		["preset", "action", "run", "stop"].map((id) => [`#lab-${id}`, new Element()]),
	);
	const root = { querySelector: (id) => nodes.get(id) };
	const calls = [];
	const mount = (name, signal) =>
		mountLab({
			root,
			signal,
			eng: {},
			getActor: () => ({ clearActions: () => calls.push(name) }),
			setStatus() {},
		});
	const first = new AbortController();
	const second = new AbortController();
	mount("previous", first.signal);
	const count = nodes.get("#lab-preset").children.length;
	first.abort();
	mount("current", second.signal);
	assert.equal(nodes.get("#lab-preset").children.length, count);
	nodes.get("#lab-stop").dispatchEvent(new Event("click"));
	assert.deepEqual(calls, ["current"]);
	second.abort();
});
