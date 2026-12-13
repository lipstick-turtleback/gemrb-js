// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Actor, EffectQueue, IE, SPLExtHeader, Spell } from "../../../packages/engine/src/index.js";

test("actor cast delay uses the active round and the signed dword including IWD:EE high words", () => {
	const spl = new Spell();
	spl.ext_headers = [new SPLExtHeader()];
	const game = { time: { round_size: 90 } };
	const caster = new Actor({
		game,
		getSpell: () => spl,
		makeEffectQueue: () => new EffectQueue({ roll: () => 0 }),
	});
	caster.Modified[IE.IE_AVATARREMOVAL] = 1;
	caster.SpellResRef = "TRACE";
	for (const [low, high, ticks] of [
		[4, 0, 36],
		[4, 10, 90],
		[0, 65535, 0],
		[1, 4, 90],
	]) {
		spl.ext_headers[0].CastingTime = low + high * 65536;
		assert.equal(caster.spellCast(false, null, 1), ticks);
	}
	spl.ext_headers[0].CastingTime = 4;
	game.time.round_size = 60;
	assert.equal(caster.spellCast(false, null, 1), 24);
	assert.equal(caster.spellCast(true, null, 1), 0);
});
