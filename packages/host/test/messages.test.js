// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { IE, ScriptableType } from "@gemrb-js/engine";
import { bindMessages, readText } from "../src/messages.js";

const actor = (name, ea) => ({
	Type: ScriptableType.ST_ACTOR,
	getName: () => name,
	getStat: (id) => (id === IE.IE_EA ? ea : 0),
});
const engine = (texts = {}) => ({
	async prefetchString(ref) {
		if (!(ref in texts)) throw new Error("no such text");
		return texts[ref];
	},
});

test("the first words of a game wait for its message window, in their order", () => {
	const eng = engine();
	const messages = bindMessages(eng, { travel() {} });
	eng.onDisplayString("one", null, null);
	eng.onDisplayString("two", null, { color: { packed: () => 0xff0000ff } });
	const shown = [];
	messages.showIn({ appendMessage: (markup) => shown.push(markup) });
	assert.deepEqual(shown, ["[p]one[/p]", "[p][color=FF0000FF]two[/color][/p]"]);
	eng.onDisplayString("[p]three[/p]", null, null);
	assert.deepEqual(shown.slice(2), ["[p]three[/p]"], "markup of the engine is not wrapped again");
});

test("a place that a script needs is asked for", () => {
	const eng = engine();
	const asked = [];
	bindMessages(eng, { travel: (ref) => asked.push(ref) });
	eng.onDebugEvent({ type: "travel-unavailable", area: "AR0300" });
	eng.onDebugEvent({ type: "damage", damage: 4, target: actor("Imoen", 2), hitter: null });
	eng.onDebugEvent({
		type: "attack-roll",
		attacker: actor("Orc", 255),
		target: null,
		roll: 9,
		rollMod: -2,
	});
	assert.deepEqual(asked, ["AR0300"]);
});

test("a line of a conversation that cannot be read does not stop it", async () => {
	const eng = engine({ 5: "Greetings" });
	bindMessages(eng, { travel() {} });
	await eng.onDialogEvent({ type: "line", strRef: 5, entity: actor("Gaelan", 128) });
	await eng.onDialogEvent({ type: "line", strRef: 6, entity: { Type: ScriptableType.ST_TRIGGER } });
	assert.equal(await readText(eng, 6), "");
});
