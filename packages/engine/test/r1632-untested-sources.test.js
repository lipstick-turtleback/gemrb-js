// r1632 — L-5: the gameplay-relevant sources that no test mentioned (wave-9 audit
// `docs/engine/archive/audits/audit-wave9-report.md` L-5). Each module here carries real behavior
// and was reachable from the engine with nothing pinning it:
//   core/ServiceCache.js    memoSvc — the Scriptable svc() memoiser every actor uses
//   core/Video/RgbaSurface.js the software RGBA blitter (host-independent reference)
//   core/VarFile.js         var.var record decode (LoadInitialValues input)
//   core/Audio/PlaybackConfig.js AudioPoint/AudioPlaybackConfig defaults
//   GUIScripts/BGCommon.js  SetReputation (starting reputation by alignment)
//   GUIScripts/ImportGame.js OnLoad two-step Done button
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { AudioPlaybackConfig, AudioPoint } from "@gemrb-js/formats/core/Audio/PlaybackConfig.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { ButtonState } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { memoSvc, settleServices } from "../src/core/ServiceCache.js";
import { parseVar, VAR_RECORD_SIZE } from "../src/core/VarFile.js";
import { RgbaSurface } from "../src/core/Video/RgbaSurface.js";

// ── core/ServiceCache.js ────────────────────────────────────────────────────

test("r1632 L-5: memoSvc rebuilds only when the services map changes (identity or value)", () => {
	const owner = { services: { a: 1, b: 2 } };
	let builds = 0;
	const build = () => {
		builds++;
		return { n: builds };
	};
	const first = memoSvc(owner, "cache", null, build);
	assert.equal(first, memoSvc(owner, "cache", null, build), "same map → same object");
	assert.equal(builds, 1);
	// a changed value inside the map allocates a new layer
	owner.services.b = 3;
	const second = memoSvc(owner, "cache", null, build);
	assert.notEqual(second, first);
	assert.equal(builds, 2);
	// an added key does too
	owner.services.c = 4;
	memoSvc(owner, "cache", null, build);
	assert.equal(builds, 3);
	// a replaced map object does too
	owner.services = { a: 1 };
	memoSvc(owner, "cache", null, build);
	assert.equal(builds, 4);
	// a different base layer invalidates
	const baseA = {};
	const layered = (base) => memoSvc(owner, "layer", base, build);
	layered(baseA);
	layered(baseA);
	assert.equal(builds, 5, "second call with the same base is a hit");
	layered({});
	assert.equal(builds, 6, "a new base layer rebuilds");
	// the layers of an actor: a change anywhere in the services reaches the top one,
	// and the values are compared once for all three
	let reads = 0;
	const services = {
		get a() {
			return ++reads && value;
		},
	};
	let value = 1;
	const actor = { services };
	const top = () => {
		const low = memoSvc(actor, "low", null, () => ({ ...services }));
		const mid = memoSvc(actor, "mid", low, () => ({ ...low }));
		return memoSvc(actor, "top", mid, () => ({ ...mid }));
	};
	const before = top();
	reads = 0;
	assert.equal(top(), before);
	assert.equal(reads, 1, "one look at the services, not one for each layer");
	value = 2;
	assert.equal(top().a, 2);
	services.b = 7;
	assert.equal(top().b, 7);
	// a frozen list cannot change and is not looked at again; one with a getter still is
	const frozen = { services: Object.freeze({ a: 1 }) };
	const kept = memoSvc(frozen, "low", null, build);
	assert.equal(memoSvc(frozen, "low", null, build), kept);
	Object.freeze(services);
	value = 3;
	assert.equal(top().a, 3);
	const late = { services: { a: 1 } };
	const early = memoSvc(late, "low", null, build);
	Object.freeze(late.services);
	assert.equal(memoSvc(late, "low", null, build), early);
	late.services = { a: 2 };
	assert.notEqual(memoSvc(late, "low", null, build), early, "another list is another matter");
});

test("SVCSETTLE-1: the services of all actors are closed, and a getter among them is refused", () => {
	const services = settleServices({ a: 1, b: () => 2 });
	assert.ok(Object.isFrozen(services));
	const list = {
		a: 1,
		get late() {
			return 2;
		},
	};
	assert.throws(
		() => settleServices(list),
		/not getters: late/,
		"it would be compared on every call",
	);
});

// ── core/Video/RgbaSurface.js ────────────────────────────────────────────────

test("r1632 L-5: RgbaSurface rejects a degenerate size and blits source-over", () => {
	assert.throws(() => new RgbaSurface(0, 4), TypeError);
	assert.throws(() => new RgbaSurface(4.5, 4), TypeError);
	const surface = new RgbaSurface(2, 1);
	surface.data.set([10, 20, 30, 255, 40, 50, 60, 255]);
	// an opaque 1x1 pixel overwrites the first destination pixel
	surface.blit({ width: 1, height: 1, rgba: new Uint8Array([200, 100, 50, 255]) }, 0, 0);
	assert.deepEqual([...surface.data.slice(0, 4)], [200, 100, 50, 255]);
	// a fully transparent source leaves the destination untouched
	surface.blit({ width: 1, height: 1, rgba: new Uint8Array([1, 2, 3, 0]) }, 1, 0);
	assert.deepEqual([...surface.data.slice(4, 8)], [40, 50, 60, 255]);
	// alpha 0 disables the whole blit
	surface.blit({ width: 1, height: 1, rgba: new Uint8Array([9, 9, 9, 255]) }, 0, 0, { alpha: 0 });
	assert.deepEqual([...surface.data.slice(0, 4)], [200, 100, 50, 255]);
	// off-surface draws are clipped, never thrown
	surface.blit({ width: 1, height: 1, rgba: new Uint8Array([1, 1, 1, 255]) }, 10, 10);
	assert.deepEqual([...surface.data.slice(0, 1)], [200]);
	// a half-transparent source blends toward the source
	const blended = new RgbaSurface(1, 1);
	blended.data.set([0, 0, 0, 255]);
	blended.blit({ width: 1, height: 1, rgba: new Uint8Array([255, 255, 255, 255]) }, 0, 0, {
		alpha: 0.5,
	});
	const [r] = blended.data;
	assert.ok(r > 100 && r < 160, `50% white over black ≈ 128, got ${r}`);
});

// ── core/VarFile.js ─────────────────────────────────────────────────────────

function varRecord(scope, name, value) {
	const bytes = new Uint8Array(VAR_RECORD_SIZE);
	bytes.set(new TextEncoder().encode(scope).slice(0, 8), 0);
	bytes.set(new TextEncoder().encode(name).slice(0, 32), 8);
	new DataView(bytes.buffer).setUint32(40, value, true);
	return bytes;
}

test("r1632 L-5: parseVar decodes 44-byte scope/name/value records (Interface.cpp:1874–1888)", () => {
	const body = new Uint8Array(VAR_RECORD_SIZE * 2);
	body.set(varRecord("GLOBAL", "RndTreasure", 7), 0);
	body.set(varRecord("LOCALS", "Spawned", 0xdeadbeef), VAR_RECORD_SIZE);
	const parsed = parseVar(body, "test.var");
	assert.equal(parsed.name, "test.var");
	assert.equal(parsed.variables.length, 2);
	assert.deepEqual(parsed.variables[0], { scope: "GLOBAL", name: "RndTreasure", value: 7 });
	assert.equal(parsed.variables[1].scope, "LOCALS");
	assert.equal(parsed.variables[1].value, 0xdeadbeef);
	// a truncated tail is a loud BinaryFormatError, not a silent partial parse
	assert.throws(() => parseVar(new Uint8Array(VAR_RECORD_SIZE + 3)));
});

// ── core/Audio/PlaybackConfig.js ────────────────────────────────────────────

test("r1632 L-5: AudioPlaybackConfig defaults match PlaybackConfig.h:29–44", () => {
	const config = new AudioPlaybackConfig();
	assert.equal(config.loop, false);
	assert.equal(config.efx, false);
	assert.equal(config.masterVolume, 100);
	assert.equal(config.channelVolume, 100);
	assert.equal(config.spatial, false);
	assert.equal(config.muteDistance, 1);
	assert.equal(config.directional, false);
	assert.deepEqual(config.direction, [0, 0, 0]);
	assert.equal(config.cone, 0);
	assert.deepEqual([config.position.x, config.position.y, config.position.z], [0, 0, 0]);
	const point = AudioPoint.fromPoint({ x: 3, y: 4 }, 5);
	assert.deepEqual([point.x, point.y, point.z], [3, 4, 5]);
});

// ── GUIScripts/BGCommon.js ──────────────────────────────────────────────────

test("r1632 L-5: BGCommon SetReputation uses the alignment's repstart row ×10 (BGCommon.py:10–27)", async () => {
	const { setReputation } = await import("../src/GUIScripts/BGCommon.js");
	const { loadCommonTables } = await import("../src/GUIScripts/CommonTables.js");
	// CommonTables' Aligns table: FindTableValue(3, alignment) → the row name
	const aligns = {
		findTableValue: (column, value) => (column === 3 && value === 2 ? "NEUTRAL" : "*"),
	};
	loadCommonTables({ gameType: "bg2", loadTable: () => aligns, hasResource: () => true });
	const written = [];
	const actor = {
		getStat: (stat) => {
			if (stat === IE.IE_ALIGNMENT) return 2;
			if (stat === IE.IE_REPUTATION) return 0; // a fresh character
			return 0;
		},
		setBase(stat, value) {
			written.push([stat, value]);
		},
		createDerivedStats() {},
	};
	const reputations = [];
	const svc = {
		gameType: "bg2",
		// repstart NEUTRAL row, column 0 → 9 → 90 (Table.GetValue(row, col))
		loadTable: () => ({
			getRowIndex: (row) => (row === "NEUTRAL" ? 0 : -1),
			getColumnIndex: (col) => (col === 0 || col === "0" ? 0 : -1),
			queryField: (row, col) => (row === 0 && col === 0 ? "9" : "*"),
		}),
		gameData: null,
		getVar: (name) => (name === "Slot" ? 1 : 0),
		getPlayer: () => actor,
		game: { setReputation: (value) => reputations.push(value) },
	};
	setReputation(svc);
	// the alignment's row value 9 → ×10 → the actor stat, then GameSetReputation
	assert.deepEqual(written, [[IE.IE_REPUTATION, 90]]);
	assert.deepEqual(reputations, [90], "GameSetReputation with the ×10 starting value");
	// a missing repstart is a rule-12 refusal, and the party value stays untouched
	const refusals = [];
	setReputation({ ...svc, loadTable: () => null, game: { setReputation: () => refusals.push(1) } });
	assert.deepEqual(refusals, [], "no reputation write without the table");
});

// ── GUIScripts/ImportGame.js ────────────────────────────────────────────────

test("r1632 L-5: ImportGame OnLoad arms the two-step Done button (ImportGame.py:12–55)", async () => {
	const { onLoad } = await import("../src/GUIScripts/ImportGame.js");
	const calls = [];
	const mkControl = () => ({
		text: "",
		state: null,
		disabled: false,
		hotKey: 0,
		action: null,
		setText(v) {
			this.text = v;
		},
		setState(v) {
			this.state = v;
		},
		setDisabled(v) {
			this.disabled = v;
		},
		setHotKey(v) {
			this.hotKey = v;
		},
		setAction(type, fn) {
			this.action = fn;
		},
	});
	const controls = { 0: mkControl(), 1: mkControl(), 2: mkControl(), 4: mkControl() };
	const window = {
		windowId: 20,
		focused: false,
		frame: null,
		getControl: (id) => controls[id] ?? null,
		focus() {
			this.focused = true;
		},
		close() {
			calls.push("close");
		},
		setFrameOrigin() {},
	};
	const svc = {
		loadWindow: () => window,
		getString: (ref) => `str${ref}`,
		setNextScript: (name) => calls.push(name),
		positionCharGenWin: null,
	};
	const page = onLoad(svc);
	assert.equal(page, window, "the GUICG import window loads");
	assert.equal(window.focused, true);
	const done = controls[0];
	// the first state is disabled with the import label (ImportFile.py:30–33)
	assert.equal(done.text, "str2610");
	assert.equal(done.disabled, true);
	// ImportGame.py:44–54 — pressing Done relabels, disables and re-arms as Close
	done.action();
	assert.equal(done.text, "str11973");
	assert.equal(done.state, ButtonState.DISABLED);
	done.action();
	assert.deepEqual(calls, ["close", "Start"]);
	void ControlAction;
});
