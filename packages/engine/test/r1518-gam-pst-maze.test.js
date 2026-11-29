// r1518 — the PST GAM header layout and its maze block, both of which the port never read.
//
// Two distinct defects, one branch:
//  1. "GAMEV1.1" is shared by IWD, PST and ToTSC and upstream tells them apart by game features
//     (HAS_KAPUTZ → PST, SOUNDFOLDERS → IWD, else BG — GAMImporter.cpp:53–64). The port mapped that
//     signature to nothing at all, and read the BG2 header unconditionally.
//  2. The PST header is a *different layout* from offset 0x40: MazeOffset, Reputation, AnotherArea,
//     the kill-variable table, the bestiary offset, a second area resref and 64 padding bytes
//     (:111–130) where BG2 has LastMasterArea/ControlStatus/Expansion/RealTime. Reading it as BG2
//     shifts every later field, so a PST save was not merely missing the maze — it was misparsed.
//
// The fixture below is hand-built to the documented layout, so the assertions are the byte law.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Game, MAZE_ENTRY_COUNT, MAZE_ENTRY_SIZE } from "../src/core/Game.js";
import {
	GAMVersion,
	GFFlags,
	installMazeData,
	mazeFromData,
	parseGam,
	resolveSavedGameArea,
	serializeGam,
} from "../src/index.js";
import { exportGame } from "../src/plugins/GAMImporter/GAMImporter.js";

// 0x54 bytes of common header (through JournalOffset) plus the PST-only block: MazeOffset,
// Reputation, AnotherArea, KillVarsOffset, KillVarsCount, FamiliarsOffset, a second area resref
// and 64 padding bytes (GAMImporter.cpp:111–130) = 184.
const HEADER_SIZE = 0x54 + 4 + 4 + 8 + 4 + 4 + 4 + 8 + 64;
const MAZE_RECORD = 26; // packed maze_entry
const MAZE_HEADER = 56; // 14 dwords

/** Build a minimal PST GAM: header, no rosters/globals/journal, and an optional maze block. */
const buildPstGam = ({
	reputation = 0,
	anotherArea = "ARG0101",
	killVars = [],
	wantMaze = false,
} = {}) => {
	const killVarsOffset = killVars.length ? HEADER_SIZE : 0;
	const killVarsSize = killVars.length * 84;
	const base = HEADER_SIZE + killVarsSize;
	const mazeOffset = wantMaze ? base : 0;
	const buf = new Uint8Array(base + (wantMaze ? MAZE_ENTRY_COUNT * MAZE_RECORD + MAZE_HEADER : 0));
	const dv = new DataView(buf.buffer);
	buf.set(new TextEncoder().encode("GAMEV1.1"), 0);
	let o = 8;
	const u32 = (v) => {
		dv.setUint32(o, v, true);
		o += 4;
	};
	const u16 = (v) => {
		dv.setUint16(o, v, true);
		o += 2;
	};
	const rr = (s) => {
		buf.set(new TextEncoder().encode(s.padEnd(8, "\0").slice(0, 8)), o);
		o += 8;
	};
	u32(1234); // gameTimeSeconds
	u16(2); // whichFormation (PST keeps the party formation here; the importer swaps it)
	for (let i = 0; i < 5; i++) u16(10 + i); // formations
	u32(555); // partyGold
	u16(3); // npcAreaViewed
	u16(0b101); // weatherBits
	u32(0); // pcOffset
	u32(0); // pcCount
	u32(0); // unused party inventory offset
	u32(0); // unused party inventory count
	u32(0); // npcOffset
	u32(0); // npcCount
	u32(0); // globalOffset
	u32(0); // globalCount
	rr("WORLDMAP"); // worldMapArea
	u32(77); // currentLink
	u32(0); // journalCount
	u32(0); // journalOffset
	// --- PST branch ---
	u32(mazeOffset); // MazeOffset
	u32(reputation); // Reputation
	rr(anotherArea); // AnotherArea
	u32(killVarsOffset); // KillVarsOffset
	u32(killVars.length); // KillVarsCount
	u32(0); // FamiliarsOffset (bestiary)
	rr("AR0100"); // "yet another area"
	// SavedLoc/PPLoc are forced to 0 by the importer; 64 bytes of padding follow.
	o += 64;
	assert.equal(o, HEADER_SIZE, "the PST header is 184 bytes");

	// The kill-variable table uses the global-variable record shape: 32-byte name, 8 pad, dword
	// value, 40 pad (GAMImporter.cpp:218–231).
	killVars.forEach(([name, value], i) => {
		const at = killVarsOffset + i * 84;
		buf.set(new TextEncoder().encode(name.slice(0, 31)), at);
		dv.setUint32(at + 40, value, true);
	});

	if (mazeOffset) {
		let m = mazeOffset;
		for (let i = 0; i < MAZE_ENTRY_COUNT; i++) {
			dv.setUint32(m, i, true); // me_override
			dv.setUint32(m + 4, i % 2, true); // valid
			dv.setUint32(m + 8, 1, true); // accessible
			dv.setUint32(m + 12, i % 3 === 0 ? 1 : 0, true); // trapped
			dv.setUint32(m + 16, i % 4, true); // traptype
			dv.setUint16(m + 20, i % 16, true); // walls
			dv.setUint32(m + 22, i * 7, true); // visited
			m += MAZE_RECORD;
		}
		const h = mazeOffset + MAZE_ENTRY_COUNT * MAZE_RECORD;
		const header = [3, 4, 11, 12, 21, 22, 31, 32, 41, 42, 17, 1, 0x2c, 0x30];
		header.forEach((v, i) => {
			dv.setUint32(h + i * 4, v, true);
		});
	}
	return buf;
};

const PST_FEATURES = (flag) => flag === GFFlags.HAS_KAPUTZ;
const gamOf = (bytes) => ({ name: "BALDUR.gam", bytes });

test("r1518: GAMEV1.1 resolves by feature, not by signature", () => {
	const pst = parseGam(gamOf(buildPstGam()), { hasFeature: PST_FEATURES });
	assert.equal(pst.gamVersion, GAMVersion.PST);

	// The BG/IWD header is a different layout, so those two cases use a zeroed 180-byte header:
	// resolution happens before any field is read, and zero offsets mean no tables to walk.
	const blank = (sig) => {
		const bytes = new Uint8Array(0xb4);
		bytes.set(new TextEncoder().encode(sig), 0);
		return { name: "BALDUR.gam", bytes };
	};
	const iwd = parseGam(blank("GAMEV1.1"), { hasFeature: (f) => f === GFFlags.SOUNDFOLDERS });
	assert.equal(iwd.gamVersion, GAMVersion.IWD);

	// Neither feature: ToTSC/BG fallback (GAMImporter.cpp:62–64).
	const bg = parseGam(blank("GAMEV1.1"), { hasFeature: () => false });
	assert.equal(bg.gamVersion, GAMVersion.BG);
});

test("r1518: an unknown signature is refused, not silently accepted", () => {
	const bad = buildPstGam();
	bad.set(new TextEncoder().encode("NOPE1.0"), 0);
	assert.throws(() => parseGam({ name: "bad.gam", bytes: bad }), /Not a valid GAM signature/);
});

test("r1518: the PST header fields land where upstream reads them", () => {
	const gam = parseGam(
		gamOf(
			buildPstGam({
				reputation: 4321,
				anotherArea: "ARG0111",
				killVars: [
					["SKELETON_DEAD", 3],
					["KILL_GOLEM", 7],
				],
			}),
		),
		{ hasFeature: PST_FEATURES },
	);
	assert.equal(gam.version, "GAMEV1.1");
	assert.equal(gam.gameTimeSeconds, 1234);
	// GAMImporter.cpp:96–99: PST swaps WhichFormation into Formations[0] and zeroes the former.
	assert.equal(gam.whichFormation, 0);
	assert.deepEqual(gam.formations, [2, 11, 12, 13, 14]);
	assert.equal(gam.partyGold, 555);
	assert.equal(gam.npcAreaViewed, 3);
	assert.equal(gam.weatherBits, 0b101);
	assert.equal(gam.worldMapArea, "WORLDMAP");
	assert.equal(gam.currentLink, 77);
	assert.equal(gam.reputation, 4321);
	assert.equal(
		gam.anotherArea,
		"AR0100",
		"the second PST area resref wins, as upstream overwrites it",
	);
	assert.equal(gam.killVarsOffset, HEADER_SIZE, "the kill-variable table follows the header");
	assert.equal(gam.killVarsCount, 2);
	assert.deepEqual(
		[...gam.kaputz],
		[
			["SKELETON_DEAD", 3],
			["KILL_GOLEM", 7],
		],
		"the PST kill counters are read, not skipped",
	);
	// PST has no last-master-area / control-status / expansion / real-time fields at all.
	assert.equal(gam.lastMasterArea, undefined);
	assert.equal(gam.controlStatus, 0);
	assert.equal(gam.expansion, 0);
	assert.equal(gam.realTime, 0);
	assert.equal(gam.maze, null, "no MazeOffset means no maze");
});

test("r1518: the maze block is 64 packed 26-byte entries plus a 56-byte header", () => {
	const gam = parseGam(gamOf(buildPstGam({ wantMaze: true })), { hasFeature: PST_FEATURES });
	assert.equal(gam.mazeOffset, HEADER_SIZE);
	assert.equal(gam.maze.entries.length, MAZE_ENTRY_COUNT);
	assert.equal(gam.maze.entries[5].me_override, 5);
	assert.equal(gam.maze.entries[5].valid, 1);
	assert.equal(gam.maze.entries[5].accessible, 1);
	assert.equal(gam.maze.entries[6].trapped, 1);
	assert.equal(gam.maze.entries[6].traptype, 2);
	assert.equal(gam.maze.entries[5].walls, 5);
	assert.equal(gam.maze.entries[5].visited, 35);
	assert.deepEqual(
		Object.values(gam.maze.header),
		[3, 4, 11, 12, 21, 22, 31, 32, 41, 42, 17, 1, 0x2c, 0x30],
	);
});

test("r1518: installMazeData writes the 28-byte in-memory stride, not the 26-byte record", () => {
	const gam = parseGam(gamOf(buildPstGam({ wantMaze: true })), { hasFeature: PST_FEATURES });
	const game = new Game({});
	assert.equal(
		MAZE_ENTRY_SIZE,
		28,
		"sizeof(maze_entry) — five dwords, a word, two pad bytes, a dword",
	);
	const data = installMazeData(game, gam.maze);

	assert.equal(data.length, MAZE_ENTRY_COUNT * MAZE_ENTRY_SIZE + 56);
	const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
	// Entry 6 of the packed record: override 6, valid 0, accessible 1, trapped 1, traptype 2,
	// walls 0, visited 42.
	const base = 6 * MAZE_ENTRY_SIZE;
	assert.equal(view.getUint32(base, true), 6);
	assert.equal(view.getUint32(base + 4, true), 0);
	assert.equal(view.getUint32(base + 8, true), 1);
	assert.equal(view.getUint32(base + 12, true), 1);
	assert.equal(view.getUint32(base + 16, true), 2);
	assert.equal(view.getUint16(base + 20, true), 6);
	assert.equal(view.getUint32(base + 24, true), 42, "visited sits after the two alignment bytes");
	// The header lives past all 64 entries.
	assert.equal(view.getUint32(MAZE_ENTRY_COUNT * MAZE_ENTRY_SIZE, true), 3);
	assert.equal(view.getUint32(MAZE_ENTRY_COUNT * MAZE_ENTRY_SIZE + 40, true), 17, "trapcount");
});

test("r1518: a BG2 GAM still parses its own header (no regression)", () => {
	// The importer grows a second header layout; the BG2 one must still land on its own fields.
	const bytes = serializeGam({
		gameTimeSeconds: 600,
		whichFormation: 1,
		reputation: 250,
		lastMasterArea: "AR0602",
		controlStatus: 0xdead,
		expansion: 2,
		realTime: 900,
	});

	const gam = parseGam({ name: "BALDUR.gam", bytes });
	assert.equal(gam.gamVersion, GAMVersion.BG2);
	assert.equal(gam.gameTimeSeconds, 600);
	assert.equal(gam.whichFormation, 1, "BG2 does not apply the PST formation swap");
	assert.equal(gam.reputation, 250);
	assert.equal(gam.lastMasterArea, "AR0602");
	assert.equal(gam.controlStatus, 0xdead);
	assert.equal(gam.expansion, 2);
	assert.equal(gam.realTime, 900);
	assert.equal(gam.mazeOffset, 0);
	assert.equal(gam.maze, null);
	assert.deepEqual([...gam.kaputz], [], "only PST reads a kill-variable table");
});

test("r1518: PST ignores the NPCAreaViewed party override when resolving the saved area", () => {
	// GAMImporter.cpp:176–180: the party-record override is explicitly skipped for PST, which picks
	// the area from STARTARE instead. "GAMEV1.1" only means PST through the feature table, so the
	// resolved GAM version — not the signature — must drive that branch.
	const gam = {
		version: "GAMEV1.1",
		gamVersion: GAMVersion.PST,
		npcAreaViewed: 1,
		party: [{ partyOrder: 1, area: "ar0010" }],
	};
	const table = {
		getRowCount: () => 6,
		queryField: (row, col) => (row === 0 && col === 0 ? "ar0100" : ""),
	};
	assert.equal(
		resolveSavedGameArea(gam, {
			loadTable: () => table,
			getDictionary: () => 0,
		}),
		"AR0100",
		"PST leaves CurrentArea to STARTARE",
	);
	// The same record read as BG2 still honours the party override.
	assert.equal(
		resolveSavedGameArea({ ...gam, gamVersion: GAMVersion.BG2 }, { loadTable: () => table }),
		"AR0010",
	);
});

test("r1518: a PST actor record is 0x168 with five quick-item slots, so name and stats shift", () => {
	// GAMImporter.cpp:335–455 — the 0x2a-byte header is shared, Interact[24] follows, and PST's
	// quick-item block is five slots plus five headers (MAX_QUICKITEMSLOT, PCStatStruct.h:19)
	// instead of three plus three. That +8 bytes is exactly the PST stride premium (0x168 vs 0x160)
	// and it moves the saved display name to 0xc8 and the statistics block to 0xec.
	const HEAD = HEADER_SIZE;
	const ACTOR = 0x168;
	const bytes = new Uint8Array(HEAD + ACTOR);
	const dv = new DataView(bytes.buffer);
	bytes.set(new TextEncoder().encode("GAMEV1.1"), 0);
	// Shared header up to the PST block, then the PC roster pointer.
	dv.setUint32(0x20, HEAD, true); // pcOffset
	dv.setUint32(0x24, 1, true); // pcCount
	dv.setUint32(0x54, 0, true); // MazeOffset
	dv.setUint32(0x64, 0, true); // KillVarsOffset
	dv.setUint32(0x68, 0, true); // KillVarsCount

	let o = HEAD;
	const u16 = (v) => {
		dv.setUint16(o, v, true);
		o += 2;
	};
	const u32 = (v) => {
		dv.setUint32(o, v, true);
		o += 4;
	};
	u16(1); // Selected
	u16(0); // PartyOrder
	u32(0); // OffsetToCRE — 0 keeps the actor external, no embedded CRE to resolve
	u32(0); // CRESize
	bytes.set(new TextEncoder().encode("IMOEN10"), o);
	o += 8; // CREResRef
	u32(5); // Orientation
	bytes.set(new TextEncoder().encode("AR0100"), o);
	o += 8; // Area
	u16(100); // Pos.x
	u16(200); // Pos.y
	u16(0); // ViewPos.x
	u16(0); // ViewPos.y
	u16(0); // ModalState
	u16(42); // Happiness
	for (let i = 0; i < 24; i++) u32(1000 + i); // Interact
	for (let i = 0; i < 4; i++) u16(0xffff); // QuickWeaponSlots
	for (let i = 0; i < 4; i++) u16(0xffff); // QuickWeaponHeaders
	for (let i = 0; i < 3; i++) {
		bytes.set(new TextEncoder().encode("SPWI101"), o);
		o += 8; // QuickSpells
	}
	for (let i = 0; i < 5; i++) u16(400 + i); // QuickItemSlots — PST keeps five
	for (let i = 0; i < 5; i++) u16(500 + i); // QuickItemHeaders
	assert.equal(o, HEAD + 0xc8, "PST's saved display name sits at 0xc8");
	bytes.set(new TextEncoder().encode("Imoen"), o);
	o += 32; // Name
	u32(7); // TalkCount
	assert.equal(o, HEAD + 0xec, "the statistics block starts at 0xec");
	o = HEAD + ACTOR; // the statistics block stays opaque to this importer

	const gam = parseGam({ name: "BALDUR.gam", bytes }, { hasFeature: PST_FEATURES });
	assert.equal(gam.party.length, 1);
	const [record] = gam.party;
	assert.equal(record.name, "Imoen", "the name must not be read eight bytes early");
	assert.equal(record.talkCount, 7);
	assert.equal(record.quickData.length, 0xc8 - 0x2a, "the quick block runs to the PST name offset");
	assert.equal(record.statistics.length, ACTOR - 0xec);
	// readPCStats consumes that many slots/headers: with the BG2 three it would leave slot 4's
	// enabler (504) unread and misalign nothing else, since the block is already sliced by offset.
	assert.equal(record.itemSlots, 5);
});

test("r1518: a PST GAM writes the 0xb8 header, the packed maze, KAPUTZ and 0x168 actors", () => {
	// Write side: GetStoredFileSize (:568–664) + PutHeader's PST case (:813–822) + PutMaze
	// (:1146–1161) + PutKillVars (:760–773) + PutActor's PST quick-item variant (:931–940).
	const maze = {
		entries: Array.from({ length: MAZE_ENTRY_COUNT }, (_, i) => ({
			me_override: i + 1,
			valid: i % 2,
			accessible: 1,
			trapped: 0,
			traptype: i % 5,
			walls: i % 16,
			visited: i * 3,
		})),
		header: {
			mazeSizex: 6,
			mazeSizey: 7,
			pos1x: 1,
			pos1y: 2,
			pos2x: 3,
			pos2y: 4,
			pos3x: 5,
			pos3y: 6,
			pos4x: 7,
			pos4y: 8,
			trapcount: 9,
			initialized: 1,
			unknown2c: 0x2c,
			unknown30: 0x30,
		},
	};
	const bytes = serializeGam({
		version: "GAMEV1.1",
		gameTimeSeconds: 4242,
		formations: [3, 0, 0, 0, 0],
		partyGold: 77,
		npcAreaViewed: 2,
		weatherBits: 1,
		worldMapArea: "WORLDMAP",
		currentLink: 12,
		reputation: 19,
		currentArea: "AR0100",
		kaputz: new Map([
			["SKELETON_DEAD", 4],
			["KILL_GOLEM", 2],
		]),
		globals: new Map([["CHAPTER", 5]]),
		maze,
		party: [
			{
				pos: { x: 10, y: 20 },
				creResRef: "IMOEN10",
				area: "AR0100",
				name: "Imoen",
				talkCount: 3,
			},
		],
	});

	// Offsets, straight from GetStoredFileSize's PST branch.
	const PC = 0xb8;
	const MAZE = PC + 0x168;
	const GLOBALS = MAZE + 1720;
	const KILLVARS = GLOBALS + 84;
	assert.equal(MAZE, 0xb8 + 0x168);
	const gam = parseGam({ name: "PST.gam", bytes }, { hasFeature: PST_FEATURES });
	assert.equal(gam.gamVersion, GAMVersion.PST);
	assert.equal(gam.gameTimeSeconds, 4242);
	// The PST formation law on the write side: Formations[0] fills the WhichFormation slot and the
	// read-side swap then puts it back into Formations[0].
	assert.equal(gam.whichFormation, 0);
	assert.deepEqual(gam.formations, [3, 0, 0, 0, 0]);
	assert.equal(gam.partyGold, 77);
	assert.equal(gam.reputation, 19);
	assert.equal(gam.anotherArea, "AR0100", "PST stores the current area twice");
	assert.equal(gam.mazeOffset, MAZE);
	assert.equal(gam.killVarsOffset, KILLVARS);
	assert.equal(gam.killVarsCount, 2);
	assert.deepEqual(
		[...gam.kaputz],
		[
			["SKELETON_DEAD", 4],
			["KILL_GOLEM", 2],
		],
	);
	assert.equal(gam.globals.get("CHAPTER"), 5);

	// The maze is written packed (26-byte records), not as the 28-byte in-memory strides.
	assert.equal(gam.maze.entries[9].me_override, 10);
	assert.equal(gam.maze.entries[9].visited, 27);
	assert.equal(gam.maze.header.mazeSizex, 6);
	assert.equal(gam.maze.header.unknown30, 0x30);

	// The party record is a PST actor: name at 0xc8 within the record.
	const [actor] = gam.party;
	assert.equal(actor.name, "Imoen");
	assert.equal(actor.talkCount, 3);
	assert.equal(actor.itemSlots, 5);
	assert.equal(actor.creResRef, "IMOEN10");
	// header + actor + 1720 maze + one global + two kill vars + the 400-byte familiar block.
	assert.equal(
		bytes.length,
		KILLVARS + 2 * 84 + 400,
		"no journal entries, then the familiar block",
	);
});

test("r1518: mazeFromData unpacks the 28-byte in-memory strides back to the record shape", () => {
	const game = new Game({});
	const data = game.allocateMazeData();
	const view = new DataView(data.buffer);
	view.setUint32(3 * MAZE_ENTRY_SIZE, 33, true); // me_override of entry 3
	view.setUint16(3 * MAZE_ENTRY_SIZE + 20, 7, true); // walls
	view.setUint32(3 * MAZE_ENTRY_SIZE + 24, 99, true); // visited
	view.setUint32(MAZE_ENTRY_COUNT * MAZE_ENTRY_SIZE, 8, true); // mazeSizex

	const maze = mazeFromData(data);
	assert.equal(maze.entries.length, MAZE_ENTRY_COUNT);
	assert.equal(maze.entries[3].me_override, 33);
	assert.equal(maze.entries[3].walls, 7);
	assert.equal(maze.entries[3].visited, 99, "visited must come from +24, past the alignment bytes");
	assert.equal(maze.header.mazeSizex, 8);
	assert.equal(mazeFromData(null), null);
	assert.equal(mazeFromData(new Uint8Array(10)), null);
});

test("r1518: a PST game saves through putGame, carrying its maze and KAPUTZ scope", () => {
	// PutGame (GAMImporter.cpp:1186–1249) used to refuse every version but BG2/ToB. With the PST
	// branch in place the live state round-trips: mazedata (in-memory 28-byte strides) → packed
	// records, and the KAPUTZ scope → the kill-variable table.
	const game = new Game({});
	game.version = GAMVersion.PST;
	game.currentArea = "AR0200";
	game.locals.set("CHAPTER", 2);
	game.kaputz.set("SKELETON_DEAD", 6);
	const data = game.allocateMazeData();
	const view = new DataView(data.buffer);
	view.setUint32(1 * MAZE_ENTRY_SIZE, 0xdead, true);
	view.setUint32(1 * MAZE_ENTRY_SIZE + 24, 5, true);

	const services = { putActor: () => new Uint8Array(0) };
	const bytes = serializeGam(exportGame(game, services));
	const written = parseGam({ name: "PST.gam", bytes }, { hasFeature: PST_FEATURES });
	assert.equal(written.gamVersion, GAMVersion.PST);
	assert.equal(written.anotherArea, "AR0200");
	assert.equal(written.kaputz.get("SKELETON_DEAD"), 6);
	assert.equal(written.globals.get("CHAPTER"), 2);
	assert.equal(written.maze.entries[1].me_override, 0xdead);
	assert.equal(written.maze.entries[1].visited, 5);

	// And the loader path installs it back into the live buffer at the 28-byte stride.
	const restored = new Game({});
	installMazeData(restored, written.maze);
	const restoredView = new DataView(restored.mazedata.buffer);
	assert.equal(restoredView.getUint32(1 * MAZE_ENTRY_SIZE, true), 0xdead);
	assert.equal(restoredView.getUint32(1 * MAZE_ENTRY_SIZE + 24, true), 5);
});
