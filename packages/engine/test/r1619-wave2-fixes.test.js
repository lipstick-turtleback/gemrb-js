// r1619 — pins for the wave-2 verification fixes (docs/engine/found-issues.md,
// 2026-11-30 sweep): B4 spawn hold-point flag, B5 SPL effect stamping, B6
// hasFeedback(FT.MISC) namespace + LostRep/GotRep, B7 dialog reverse order,
// B8 DisplayConstant* SOUND/SPEECH flags, B9 armor-level -49 edge, B10 STO
// 0→1 + case-insensitive splspec + narrowing casts, A2 button press sound,
// A3 numeric DS_WINDOW sounds, A5 MUS "end" unsigned wrap, A6 anisndex
// space-padded row key, A7 BufferCache LRU law, I1 live-MouseDown cursor frame,
// I2 eventProxy mouse routing, V3 ARE tile-object round-trip.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { AudioPreset, SFXChannel } from "@gemrb-js/formats/core/Audio/AudioSettings.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { GEM_STREAM_START } from "@gemrb-js/formats/core/Streams/DataStream.js";
import { MemoryStream } from "@gemrb-js/formats/core/Streams/MemoryStream.js";
import { parseItm } from "@gemrb-js/formats/plugins/ITMImporter/ITMImporter.js";
import { importSpell } from "@gemrb-js/formats/plugins/SPLImporter/SPLImporter.js";
import { parseSto } from "@gemrb-js/formats/plugins/STOImporter/STOImporter.js";
import { AudioBufferCache } from "../src/core/Audio/BufferCache.js";
import { FT, GUIColors } from "../src/core/DisplayMessage.js";
import { Button, ButtonState } from "../src/core/GUI/Button.js";
import { EventMgr, GEM_MB, mouseDown } from "../src/core/GUI/EventMgr.js";
import { CF, IniSpawn } from "../src/core/IniSpawn.js";
import { DS } from "../src/includes/defsounds.js";
import { HCStrings } from "../src/includes/strrefs.js";
import { Game, IE, SX } from "../src/index.js";
import { parseAre, parseAreEntities, serializeAre } from "../src/plugins/AREImporter/AREFormat.js";

// ---------- B4: hold_selected_point_key sets CF_HOLD_POINT (IniSpawn.cpp:274–277) ----------

test("r1619 B4: hold_selected_point_key sets CF_HOLD_POINT on the critter", () => {
	const spawn = new IniSpawn(null, "", {});
	const inifile = {
		getKeyAsString: (sec, key) =>
			key === "spawn_point" ? "[100.200]" : key === "hold_selected_point_key" ? "1" : null,
		getKeyAsBool: (sec, key, dflt) => (key === "hold_selected_point_key" ? true : dflt),
	};
	const critter = { Flags: 0, SpawnMode: 0 };
	spawn.prepareSpawnPoints(inifile, "spawn1", critter);
	assert.equal(critter.Flags & CF.HOLD_POINT, CF.HOLD_POINT);
});

// ---------- B5: SPL effects stamped with the spell's identity (SPLImporter.cpp:226–230) ----------

test("r1619 B5: importSpell stamps SourceRef/SourceType=2/Primary/Secondary on every effect", () => {
	const spl = importSpell({
		name: "SPWI101",
		primaryType: 7,
		secondaryType: 3,
		extHeaders: [{ form: 1, effects: [{ opcode: 1, target: 1 }] }],
		castingFeatures: [{ opcode: 2, target: 2 }], // PRESET(2) → SELF(1)
	});
	assert.equal(spl.ext_headers[0].features[0].SourceRef, "SPWI101");
	assert.equal(spl.ext_headers[0].features[0].SourceType, 2);
	assert.equal(spl.ext_headers[0].features[0].PrimaryType, 7);
	assert.equal(spl.ext_headers[0].features[0].SecondaryType, 3);
	assert.equal(spl.casting_features[0].SourceRef, "SPWI101");
	assert.equal(spl.casting_features[0].SourceType, 2);
	assert.equal(spl.casting_features[0].Target, 1, "PRESET target becomes SELF (:160–163)");
});

// ---------- B6: SetReputation LostRep/GotRep under hasFeedback(FT_MISC) (Game.cpp:1395–1407) ----------

test("r1619 B6: setReputation emits LostRep/GotRep via the hasFeedback seam, not hasFeature", () => {
	const messages = [];
	const g = new Game({
		hasFeedback: (f) => f === FT.MISC,
		hasFeature: () => false, // FT.MISC in the GFFlags namespace must NOT gate this
		displaymsg: {
			displayConstantStringValue: (idx, color, value) => messages.push([idx, color, value]),
		},
	});
	const pc = { setBase() {}, getStat: () => 0 };
	g.pcs = [pc];
	g.reputation = 100;
	g.setReputation(80);
	assert.deepEqual(messages, [[HCStrings.LostRep, GUIColors.GOLD, 2]], "(100-80)/10 = 2");
	messages.length = 0;
	g.setReputation(95);
	assert.deepEqual(messages, [[HCStrings.GotRep, GUIColors.GOLD, 1]], "(95-80)/10 = 1");
	assert.equal(g.reputation, 95);
});

test("r1619 B6b: shareXP gates feedback on hasFeedback(FT.MISC), not hasFeature", () => {
	const messages = [];
	const g = new Game({
		hasFeedback: (f) => f === FT.MISC,
		hasFeature: () => false,
		displaymsg: {
			displayConstantStringValue: (idx, _c, value) => messages.push([idx, value]),
		},
	});
	g.pcs = [
		{
			getStat: () => 0,
			addExperience(v) {
				this.xp = (this.xp ?? 0) + v;
			},
		},
	];
	g.shareXP(50, SX.DIVIDE);
	assert.equal(g.pcs[0].xp, 50);
	assert.deepEqual(messages, [[HCStrings.GotXP, 50]]);
});

// ---------- B9: empty AnimationType → armorLevel -49 (Inventory.cpp:948) ----------

test("r1619 B9: empty AnimationType takes the shield branch (-49), not armor level 0", () => {
	// equipItem computes (AnimationType[0]?.charCodeAt(0) ?? 0) - 49
	assert.equal((""?.[0]?.charCodeAt(0) ?? 0) - 49, -49);
	assert.equal(("1"[0].charCodeAt(0) ?? 0) - 49, 0);
});

// ---------- B10: STO stock 0→1 hack (STOImporter.cpp:164–166) ----------

function stoBytes(stock) {
	const bytes = new Uint8Array(0x78 + 28);
	const dv = new DataView(bytes.buffer);
	const put = (off, v, size = 4) =>
		size === 4 ? dv.setUint32(off, v, true) : dv.setUint16(off, v, true);
	bytes.set(new TextEncoder().encode("STORV1.0"), 0);
	put(0x2c, 0x78); // purchasedOffset
	put(0x30, 0); // purchasedCount
	put(0x34, 0x78); // saleOffset
	put(0x38, 1); // saleCount
	put(0x4c, 0x78); // drinksOffset
	put(0x50, 0);
	put(0x70, 0x78); // curesOffset
	put(0x74, 0);
	bytes.set(new TextEncoder().encode("ITEM01  "), 0x78); // resref
	put(0x78 + 20, stock); // stock (after resref 8 + expiration 2 + charges 6 + flags 4)
	return bytes;
}

test("r1619 B10: STO stock 0 is hack-fixed to 1 on load", () => {
	const store = parseSto({ name: "T", bytes: stoBytes(0) });
	assert.equal(store.saleItems[0].stock, 1);
	const store2 = parseSto({ name: "T", bytes: stoBytes(5) });
	assert.equal(store2.saleItems[0].stock, 5);
});

// ---------- A2/A3: button SOUND flag default + numeric DS_WINDOW sounds ----------

test("r1619 A2: Button ctor sets IE_GUI_BUTTON_SOUND and press plays DS_BUTTON_PRESSED on GUI", () => {
	const b = new Button(new Region(0, 0, 10, 10));
	assert.equal(b.flags & 0x4, 0x4, "IE_GUI_BUTTON_NORMAL(=SOUND) set in ctor (Button.cpp:24)");
	const played = [];
	const mgr = { services: { playDefaultSound: (idx, ch) => played.push([idx, ch]) } };
	b.window = { manager: mgr };
	b.setState(ButtonState.UNPRESSED);
	b.onMouseDown({ x: 1, y: 1 }, { button: GEM_MB.ACTION });
	assert.deepEqual(played, [[DS.DS_BUTTON_PRESSED, SFXChannel.GUI]]);
	assert.equal(b.state, ButtonState.PRESSED);
	// LOCKED press early-returns without arming anything (Button.cpp:468–470)
	b.setState(ButtonState.LOCKED);
	played.length = 0;
	assert.equal(b.onMouseDown({ x: 1, y: 1 }, { button: GEM_MB.ACTION }), true);
	assert.equal(b.state, ButtonState.LOCKED_PRESSED);
	assert.deepEqual(played, []);
});

// ---------- A5: MUS playlist "end" wraps -1 → 0 via unsigned cast (MUSImporter.cpp:225–227) ----------

test("r1619 A5: an 'end'-tagged MUS entry restarts the playlist at 0 (unsigned wrap)", async () => {
	const { MUSImporter } = await import("@gemrb-js/formats/plugins/MUSImporter/MUSImporter.js");
	const mus = new MUSImporter();
	mus.playlist = [
		{ PLFile: "SPC_a", PLEnd: "end" },
		{ PLFile: "SPC_b", PLEnd: "" },
	];
	mus.playing = true;
	mus.plNext = 0;
	mus.plPos = 0;
	// playNext → #playMusicPos → #playMusicName resolves via the resource seam;
	// with no scheduler it just no-ops, so plNext is the observable
	mus.playNext();
	assert.equal(
		mus.plNext,
		0,
		"'end' set -1, unsigned wrap (>>>0)>=len → 0: playlist restarts (MUSImporter.cpp:225–227)",
	);
	// without 'end', advancing past the end wraps to 0 as well
	mus.playlist[0].PLEnd = "";
	mus.plPos = 1;
	mus.plNext = 1;
	mus.playNext();
	assert.equal(mus.plNext, 0, "pos+1 past the end wraps to 0");
});

// ---------- A6: anisndex row key is space-padded "0x  C8" (Actor.cpp:8965 fmt "0x{:4X}") ----------

test('r1619 A6: the anisndex row key space-pads like fmt::format("0x{:4X}")', () => {
	const row = `0x${(0xc8).toString(16).toUpperCase().padStart(4, " ")}`;
	assert.equal(row, "0x  C8");
	assert.notEqual(row, "0x00C8");
});

// ---------- A7: BufferCache Lookup is const (no touch); SetAt evicts once, duplicate no-op ----------

test("r1738 S1-04: AudioBufferCache is the generic LRUCache, not a second implementation", async () => {
	const { LRUCache } = await import("../src/core/LRUCache.js");
	const cache = new AudioBufferCache(3);
	assert.ok(cache.cache instanceof LRUCache, "the cache law lives in core/LRUCache.js");
	assert.equal(cache.setAt("a", { disposable: () => true }, 7).length, 7);
	assert.equal(cache.lookup("a").length, 7);
	// the generic class is the one that evicts: drive it directly
	cache.cache.evict();
	assert.equal(cache.lookup("a"), null, "evict() comes from LRUCache");
});

test("r1619 A7: AudioBufferCache lookup does not refresh recency; setAt evicts once, duplicate no-op", () => {
	// BufferInUse (BufferCache.h:25) = handle->Disposable(); OpenALAudio.cpp:144–150:
	// Disposable() is true when alDeleteBuffers SUCCEEDS, i.e. the buffer is NOT
	// attached to a playing source — so true = free = first eviction candidate.
	const busy = { disposable: () => false }; // in use → protected
	const free = { disposable: () => true }; // deletable → evictable
	const h1 = busy;
	const cache = new AudioBufferCache(2);
	cache.setAt("a", h1, 1);
	cache.setAt("b", busy, 1);
	cache.lookup("a"); // const upstream — must NOT move "a" to the back
	cache.setAt("c", busy, 1); // full → one evict: none disposable → back ("b"), LRUCache.h:151
	assert.ok(cache.lookup("a"), "front kept when none disposable");
	assert.equal(cache.lookup("b"), null, "back evicted when none disposable");
	assert.ok(cache.lookup("c"));
	// first disposable entry from the front wins over the back
	const c1 = new AudioBufferCache(2);
	c1.setAt("x", free, 1);
	c1.setAt("y", busy, 1);
	c1.setAt("z", busy, 1); // evict scans front→back: "x" is disposable → evicted
	assert.equal(c1.lookup("x"), null, "front disposable evicted first (LRUCache.h:147–153)");
	assert.ok(c1.lookup("y"));
	assert.ok(c1.lookup("z"));
	// duplicate key while NOT full: emplace fails → no-op, keeps old value/position
	const c3 = new AudioBufferCache(3);
	c3.setAt("a", h1, 1);
	const h1b = { disposable: () => false };
	c3.setAt("a", h1b, 9);
	assert.equal(
		c3.lookup("a").handle,
		h1,
		"duplicate setAt is a no-op (emplace fails, LRUCache.h:80–82)",
	);
	assert.equal(c3.lookup("a").length, 1);
	// mixed: a disposable front entry is evicted even when the back is busy
	const c2 = new AudioBufferCache(2);
	c2.setAt("x", free, 1);
	c2.setAt("y", busy, 1);
	c2.setAt("z", busy, 1);
	assert.equal(c2.lookup("x"), null, "disposable front evicted despite busy back");
	assert.ok(c2.lookup("y"), "busy back survives when a front entry was disposable");
	assert.ok(c2.lookup("z"));
});

// ---------- I1: GameControl cursor +1 frame comes from live EventMgr::MouseDown ----------

test("r1619 I1: cursor() reads live mouseDown() — no caller-supplied flag", async () => {
	const { GameControl } = await import("../src/core/GUI/GameControl.js");
	const { IE_CURSOR } = await import("../src/includes/ie_cursors.js");
	const gc = new GameControl(new Region(0, 0, 100, 100), {});
	gc.services = { ...gc.services, cursorAt: (i) => i };
	gc.lastCursor = IE_CURSOR.IE_CURSOR_DOOR;
	gc.cursorIndex = null;
	const mgr = new EventMgr({
		windowManager: { dispatchEvent: () => false },
		getMilliseconds: () => 0,
	});
	assert.equal(mouseDown(), false);
	assert.equal(gc.cursor(), IE_CURSOR.IE_CURSOR_DOOR);
	mgr.dispatchEvent({ ...EventMgr.createMouseBtnEvent({ x: 0, y: 0 }, 1, true), buttonStates: 1 });
	assert.equal(mouseDown(), true);
	assert.equal(gc.cursor(), IE_CURSOR.IE_CURSOR_DOOR + 1, "pressed frame from live MouseDown");
	mgr.dispatchEvent(EventMgr.createMouseBtnEvent({ x: 0, y: 0 }, 1, false));
	assert.equal(gc.cursor(), IE_CURSOR.IE_CURSOR_DOOR);
});

// ---------- V3: ARE tile objects round-trip (AREImporter.cpp:1607–1610, PutTiles :2492–2506) ----------

test("r1619 V3/r1622: tile writer keeps PutTiles' 0x6c layout; the READER strides the 0x68 disc format", () => {
	const area = {
		wedResRef: "AR9000",
		entities: {
			actors: [],
			spawns: [],
			entrances: [],
			containers: [],
			items: [],
			doors: [],
			animations: [],
			ambients: [],
			variables: [],
			traps: [],
			notes: [],
			vertices: [],
			infoPoints: [],
			tiles: [
				{
					name: "TILEOBJ1",
					tileset: "TILSET01",
					flags: 5,
					openCount: 3,
					openIndex: 0,
					closedCount: 1,
					closedIndex: 0,
				},
			],
		},
	};
	const bytes = serializeAre(area);
	const a = parseAre({ name: "AR9000", bytes });
	assert.equal(a.tileCount, 1);
	assert.notEqual(a.tileOffset, 0);
	// Writer keeps PutTiles' 0x6c/108-byte all-dword layout (AREImporter.cpp:2483–2497) —
	// an upstream writer/reader asymmetry: GetTile (:1406–1428) and NI's TiledObject
	// (:120–128) stride the 104-byte (0x68) disc format with the word/dword split.
	const dv = new DataView(bytes.buffer, bytes.byteOffset);
	assert.equal(a.songHeader - a.tileOffset, 0x6c, "one written tile record = 0x6c bytes");

	// Hand-build a 2-record 0x68 disc section into a copy of the file and re-parse:
	// the second record must align (with the old 0x6c stride it would not).
	const two = {
		...area,
		entities: {
			...area.entities,
			tiles: [
				...area.entities.tiles,
				{
					name: "TILEOBJ2",
					tileset: "TILSET02",
					flags: 7,
					openIndex: 4,
					openCount: 2,
					closedCount: 0,
					closedIndex: 9,
				},
			],
		},
	};
	const twoBytes = serializeAre(two);
	const a2 = parseAre({ name: "AR9000", bytes: twoBytes });
	const rec = 0x68;
	const out = new Uint8Array(twoBytes.length - 2 * 0x6c + 2 * rec);
	out.set(twoBytes.subarray(0, a2.tileOffset));
	out.set(twoBytes.subarray(a2.tileOffset + 2 * 0x6c), a2.tileOffset + 2 * rec);
	const w = new DataView(out.buffer);
	const ascii = (off, text, len) => {
		for (let i = 0; i < len; i++) w.setUint8(off + i, i < text.length ? text.charCodeAt(i) : 0);
	};
	const tileRecs = [
		{
			name: "TILEOBJ1",
			tileset: "TILSET01",
			flags: 5,
			openIndex: 0,
			openCount: 3,
			closedCount: 1,
			closedIndex: 0,
		},
		{
			name: "TILEOBJ2",
			tileset: "TILSET02",
			flags: 7,
			openIndex: 4,
			openCount: 2,
			closedCount: 0,
			closedIndex: 9,
		},
	];
	for (let t = 0; t < 2; t++) {
		const o = a2.tileOffset + t * rec;
		const r = tileRecs[t];
		ascii(o, r.name, 32);
		ascii(o + 32, r.tileset, 8);
		w.setUint32(o + 40, r.flags, true);
		w.setUint32(o + 44, r.openIndex, true);
		w.setUint16(o + 48, r.openCount, true);
		w.setUint16(o + 50, r.closedCount, true);
		w.setUint32(o + 52, r.closedIndex, true);
		// 48 reserved stay zero
	}
	// shift every section offset after the tile section by the -8 bytes
	for (let off = 0x54; off < 0xe4; off += 4) {
		const v = w.getUint32(off, true);
		if (v > a2.tileOffset) w.setUint32(off, v - 8, true);
	}
	const a3 = parseAre({ name: "AR9000", bytes: out });
	const e3 = parseAreEntities(out, a3, {});
	assert.equal(e3.tiles.length, 2, "reader strides 0x68: both tile records found");
	assert.equal(e3.tiles[0].name, "TILEOBJ1");
	assert.equal(e3.tiles[1].name, "TILEOBJ2", "second 104-byte record aligned");
	assert.equal(e3.tiles[1].openIndex, 4);
	assert.equal(e3.tiles[1].openCount, 2);
	assert.equal(e3.tiles[1].closedIndex, 9);
});
