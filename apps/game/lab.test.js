import assert from "node:assert/strict";
import test from "node:test";
import { LAB_PRESETS, quotedRefs } from "./lab.js";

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
