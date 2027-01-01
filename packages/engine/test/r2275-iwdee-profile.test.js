// SPDX-FileCopyrightText: 2026 Contributors to the GemRB.js project
//
// SPDX-License-Identifier: GPL-2.0-or-later

// r2275: the IWD:EE game profile (decisions.md r2275). GemRB has no iwdee type
// (GUIScript.cpp:13241–13242); the port composes it the way upstream composed bgee:
// detection from engine.lua's engine_mode, the iwd + bg2ee unhardcoded union with four
// adapted files, override/bgee's single wildmag.2da, and the bg2 GUI scripts.
import assert from "node:assert/strict";
import test from "node:test";
import { createResourceCache, textEncodingLabelFor } from "../src/boot.js";
import { detectGameType, readEngineMode } from "../src/core/Resources/game-sources.js";
import { GUI_SCRIPT_GAME_DIR } from "../src/data/installations.js";
// upstream's own files: the port's corrections for BG2:EE are not IWD:EE's (CREATUREART-1)
import { UNHARDCODED_BG2EE } from "../src/data/unhardcoded/bg2ee.js";
import { UNHARDCODED_BGEE } from "../src/data/unhardcoded/bgee.js";
import { UNHARDCODED_IWD, UNHARDCODED_IWDEE } from "../src/data/unhardcoded/index.js";
import { UNHARDCODED_IWDEE_PATCH } from "../src/data/unhardcoded/iwdee-patch.js";
import {
	hasTOB,
	isAnyEE,
	isBG2EE,
	isBG2OrEE,
	isIWD1,
	isIWDEE,
	usesBG2GUI,
} from "../src/GUIScripts/GameCheck.js";
import { createScrollbarArgs } from "../src/GUIScripts/GUIClasses.js";
import { gameProfile } from "../src/games/index.js";

/** A host filesystem holding only engine.lua (readInstallText's openSync/readSync shape). */
function installWith(engineLua) {
	const bytes = engineLua == null ? null : new TextEncoder().encode(engineLua);
	return {
		existsSync: (name) => name === "engine.lua" && bytes !== null,
		openSync: () => ({
			size: bytes.length,
			readSync: (offset, length) => bytes.subarray(offset, offset + length),
			close() {},
		}),
	};
}

test("readEngineMode reads engine.lua's engine_mode line", () => {
	assert.equal(
		readEngineMode('engine_name = "x"\nengine_mode = 2 -- 0 = BGEE, 1 = BG2EE, 2 = IWDEE'),
		2,
	);
	assert.equal(readEngineMode("engine_mode=1"), 1);
	assert.equal(readEngineMode('engine_name = "x"'), null, "no mode line");
	assert.equal(readEngineMode(null), null);
});

test("detectGameType: engine_mode 2 is iwdee, 0 is bgee; other EE installs stay bg2ee; no engine.lua is bg2", () => {
	assert.equal(detectGameType(installWith("engine_mode = 2 -- IWDEE")), "iwdee");
	assert.equal(detectGameType(installWith("engine_mode = 1")), "bg2ee");
	assert.equal(detectGameType(installWith("engine_mode = 0")), "bgee", "r2276: BG:EE");
	assert.equal(
		detectGameType(installWith("engine_mode = 7")),
		"bg2ee",
		"an unknown mode keeps bg2ee",
	);
	assert.equal(detectGameType(installWith('engine_name = "x"')), "bg2ee", "no mode keeps bg2ee");
	assert.equal(detectGameType(installWith(null)), "bg2");
	assert.equal(
		detectGameType(installWith("engine_mode = 2"), { gameType: "bg2ee" }),
		"bg2ee",
		"an explicit GameType still wins",
	);
});

test("UNHARDCODED_IWDEE: bg2ee wins every overlap, iwd fills the rest, the patch wins last", () => {
	for (const name of Object.keys(UNHARDCODED_BG2EE)) {
		// content tables that stay iwd's: r2279 IRT-1 randitem.2da
		// (r2279-iwdee-random-treasure.test.js), r2301 IWE-6 pictures.2da
		// (r2301-iwdee-portraits.test.js)
		if (name === "modal.2da") {
			const rows = (table) =>
				table
					.trim()
					.split("\n")
					.map((line) => line.trim().split(/\s+/));
			const expected = rows(UNHARDCODED_BG2EE[name]);
			const messages = {
				DETECTTRAPS: ["34619", "34620"],
				BARDSONG: ["34624", "34625"],
				TURNUNDEAD: ["34621", "34622"],
				SHAMANDANCE: ["40882", "40883"],
			};
			for (const row of expected)
				if (Object.hasOwn(messages, row[0])) row.splice(3, 2, ...messages[row[0]]);
			assert.deepEqual(
				rows(UNHARDCODED_IWDEE[name]),
				expected,
				"IWDMODAL-1: only message columns change",
			);
			continue;
		}
		if (
			name in UNHARDCODED_IWDEE_PATCH ||
			name === "randitem.2da" ||
			name === "pictures.2da" ||
			name === "gemprjtl.ids" || // IWDPRO-1: without the rows the game has itself (iwdee-own-texts.test.js)
			name === "guils.chu" ||
			// IWDCREATURE-1 (creature-art.test.js)
			["avatars.2da", "stances.2da", "pdolls.2da", "shtable.2da", "walksnd.2da"].includes(name) ||
			// IWDTEXT-1 (iwdee-own-texts.test.js)
			name === "guibtact.2da" ||
			name === "magesch.2da"
		)
			continue;
		const own = UNHARDCODED_BG2EE[name];
		// BGEE-EQUIP-1: with the one action that the end of the character creation runs
		let wanted = name === "gemact.ids" ? `${own}499 EquipWeapon()\n` : own;
		// SEQUENCER-1: op 260 has a handler here
		if (name === "effects.ids")
			wanted = own.replace("0x104 *Crash*", "0x104 Sequencer:ActivatePoint");
		assert.equal(UNHARDCODED_IWDEE[name], wanted, `${name} comes from bg2ee`);
	}
	for (const name of Object.keys(UNHARDCODED_IWD)) {
		if (name in UNHARDCODED_BG2EE || name in UNHARDCODED_IWDEE_PATCH) continue;
		assert.equal(UNHARDCODED_IWDEE[name], UNHARDCODED_IWD[name], `${name} comes from iwd`);
	}
	assert.deepEqual(Object.keys(UNHARDCODED_IWDEE_PATCH).sort(), [
		"clskills.2da",
		"gemrb.ini",
		"gender.2da",
		"strings.2da",
	]);
	for (const [name, text] of Object.entries(UNHARDCODED_IWDEE_PATCH)) {
		if (name !== "strings.2da") {
			assert.equal(UNHARDCODED_IWDEE[name], text, `${name} is the adapted copy`);
			continue;
		}
		// DMGTEXT-1: only the messages of the profile differ from the adapted copy
		const rows = (table) => table.split("\n").map((line) => line.trim().split(/\s+/).join(" "));
		const before = rows(text);
		const changed = rows(UNHARDCODED_IWDEE[name]).filter((line, i) => line !== before[i]);
		const { messages } = gameProfile({ gameType: "iwdee" }).tableTexts;
		assert.deepEqual(
			changed.sort(),
			Object.entries(messages)
				.map(([key, ref]) => `${key} ${ref}`)
				.sort(),
		);
	}
	assert.ok("vcremap.2da" in UNHARDCODED_IWDEE, "an iwd-only table is present");
	// IWDEE-LOAD-1 + GTRBPCAP-1: the load screen is no longer a borrowed window. IWD:EE ships no
	// GUILS.CHU and upstream ships none for it, so the port authors one out of IWD:EE's own art
	// (`iwdee-load-screen.test.js` pins its shape) — neither bg2ee's nor BG1:EE's.
	assert.notDeepEqual(UNHARDCODED_IWDEE["guils.chu"], UNHARDCODED_BG2EE["guils.chu"]);
	assert.notDeepEqual(UNHARDCODED_IWDEE["guils.chu"], UNHARDCODED_BGEE["guils.chu"]);
});

test("the iwdee gemrb.ini is bg2ee's with WindowTitle and SpawnIni changed only", () => {
	const ee = UNHARDCODED_BG2EE["gemrb.ini"].split(/\r?\n/);
	const iwdee = UNHARDCODED_IWDEE["gemrb.ini"].split(/\r?\n/);
	assert.equal(iwdee.length, ee.length);
	const changed = iwdee.filter((line, i) => line !== ee[i]);
	assert.deepEqual(changed, ["WindowTitle = Icewind Dale EE", "SpawnIni = 1"]);
	assert.match(
		UNHARDCODED_IWDEE["gemrb.ini"],
		/^HasContinuation = 1$/m,
		"IWD:EE song lists use -1",
	);
});

test("the remapped strref tables keep bg2ee's rows and stay inside IWD:EE's TLK range", () => {
	for (const name of ["strings.2da", "gender.2da"]) {
		const rows = (text) =>
			text
				.split(/\r?\n/)
				.slice(3)
				.map((l) => l.trim().split(/\s+/)[0])
				.filter(Boolean);
		assert.deepEqual(rows(UNHARDCODED_IWDEE[name]), rows(UNHARDCODED_BG2EE[name]), `${name} rows`);
		const refs = UNHARDCODED_IWDEE[name]
			.split(/\r?\n/)
			.slice(3)
			.flatMap((l) => l.trim().split(/\s+/).slice(1))
			.map(Number)
			.filter((n) => Number.isInteger(n) && n > 0);
		// IWD:EE's dialog.tlk has 41,288 entries (test-zones.md); BG2:EE's 103xxx refs are gone.
		assert.ok(
			refs.every((n) => n < 41288),
			`${name} refs fit IWD:EE's TLK`,
		);
	}
});

test("GameCheck and the GUI script alias treat iwdee like bgee", () => {
	const svc = { gameType: "iwdee" };
	assert.equal(isIWDEE(svc), true);
	assert.equal(
		hasTOB({ ...svc, hasResource: () => true }),
		false,
		"a matching map alone cannot enable ToB campaigns",
	);
	assert.equal(isAnyEE(svc), true);
	assert.equal(isBG2EE(svc), false, "shared window layouts do not imply BG2 identity");
	assert.equal(isBG2EE({ gameType: "bg2ee" }), true);
	assert.equal(usesBG2GUI(svc), true);
	assert.equal(isIWD1(svc), false, "the classic IWD GUI paths stay off");
	assert.equal(isBG2OrEE(svc), false, "BG2 content checks stay off, as for bgee");
	assert.equal(
		GUI_SCRIPT_GAME_DIR.iwdee,
		undefined,
		"a folder of its own, over the shared scripts",
	);
	assert.equal(textEncodingLabelFor("iwdee"), "UTF-8", "Interface.cpp:1614–1618 ee suffix");
	assert.deepEqual(createScrollbarArgs(svc), { bam: "GUISCRCW", frames: [0, 1, 2, 3, 5, 4] });
});

test("r2276: bgee mounts upstream's own unhardcoded/bgee and override/bgee sets", async () => {
	const { UNHARDCODED_BGEE } = await import("../src/data/unhardcoded/index.js");
	const { OVERRIDE_BGEE, OVERRIDE_BG2EE } = await import("../src/data/override/index.js");
	assert.match(UNHARDCODED_BGEE["gemrb.ini"], /^WindowTitle = Baldur's Gate 1 EE$/m);
	assert.deepEqual(Object.keys(OVERRIDE_BGEE), ["wildmag.2da"]);
	assert.equal(
		OVERRIDE_BGEE["wildmag.2da"],
		OVERRIDE_BG2EE["wildmag.2da"],
		"override/bgee = bg2ee's wildmag",
	);
	// iwdee's clskills.2da is upstream's bgee one verbatim (vendor-iwdee.mjs)
	assert.equal(UNHARDCODED_IWDEE["clskills.2da"], UNHARDCODED_BGEE["clskills.2da"]);
	assert.equal(textEncodingLabelFor("bgee"), "UTF-8");
});

// r2280: EE installs ship the EE-format ITEMTYPE.2DA (TAKESOUND/DROPSOUND/SLOT) in their BIFs,
// which beats GemRB's unhardcoded slot table; read as one it admits only shields to equipment
// slots. Upstream's override/bg2ee/itemtype.2da fixes BG2:EE; bgee and iwdee mount it too.
test("BGEE-MODAL-1: the lasting actions say the texts of BG1:EE, and keep their other columns", async () => {
	const { UNHARDCODED_BGEE } = await import("../src/data/unhardcoded/index.js");
	const row = (table, name) =>
		UNHARDCODED_BGEE[table]
			.split("\n")
			.map((line) => line.trim().split(/\s+/))
			.find(([key]) => key === name)
			.slice(1);
	assert.deepEqual(
		row("modal.2da", "DETECTTRAPS"),
		"FINDTRAP FindTraps 24496 24497 -1 1 0".split(" "),
	);
	assert.deepEqual(row("modal.2da", "TURNUNDEAD"), "TURN Turn 24499 24500 -1 1 1".split(" "));
	assert.deepEqual(
		row("modal.2da", "BARDSONG"),
		"BARDSONG BattleSong 24503 24504 -1 1 1".split(" "),
	);
	assert.deepEqual(row("modal.2da", "SHAMANDANCE"), "SPSH004 * 32399 32400 -1 0 1".split(" "));
	assert.deepEqual(row("modal.2da", "STEALTH"), "SNEAK Hide 19944 4188 17120 0 0".split(" "));
	assert.deepEqual(row("guibtact.2da", "Dance"), "72 73 74 75 32398 guibtact".split(" "));
});

test("r2280: every EE profile mounts upstream's EE itemtype.2da above the game data", async () => {
	const { OVERRIDE_BG2EE } = await import("../src/data/override/index.js");
	const { OVERRIDE_BY_TYPE } = await import("../src/core/Resources/game-sources.js");
	const { ItemTypeTable } = await import("../src/core/Interface.js");
	const { parse2da } = await import("@gemrb-js/formats/plugins/2DAImporter/2DAImporter.js");
	const { Table } = await import("../src/core/Table.js");
	for (const type of ["bg2ee", "bgee", "iwdee"]) {
		assert.equal(
			OVERRIDE_BY_TYPE[type]["itemtype.2da"],
			OVERRIDE_BG2EE["itemtype.2da"],
			`${type} mounts override/bg2ee/itemtype.2da`,
		);
	}
	// SURGETEXT-1 (iwdee-own-texts.test.js): only the numbers of the messages are the game's own
	const spells = (table) => table.split("\n").map((line) => line.trim().split(/\s+/)[1]);
	for (const type of ["bgee", "iwdee"])
		assert.deepEqual(
			spells(OVERRIDE_BY_TYPE[type]["wildmag.2da"]),
			spells(OVERRIDE_BG2EE["wildmag.2da"]),
		);
	// The mounted table maps ARMOR (type 2) to the armor slot (SLOT_ARMOUR = 2), unlike the
	// EE-format table, whose SLOT column set only the shield bit for every type.
	const types = new ItemTypeTable(
		new Table(parse2da(OVERRIDE_BY_TYPE.iwdee["itemtype.2da"], "itemtype.2da"), "itemtype.2da"),
	);
	assert.ok(types.slotmatrix[2] & 2, "armor (type 2) enters the armor slot (SLOT_ARMOUR)");
	assert.equal(types.slotmatrix[2] & 4, 0, "and not the shield slot");
});

test("UE-RES-3: an unknown or missing engine_mode still boots bg2ee, but logs it (rule 12)", async () => {
	const { mainLogger } = await import("@gemrb-js/formats/core/Logging/MainLogger.js");
	const events = [];
	const stop = mainLogger.subscribe((entry) => events.push(entry));
	try {
		// Mode 3 is PST:EE's since 2026-12-14 (pstee); mode 4 stands for any other EE game.
		assert.equal(detectGameType(installWith("engine_mode = 4")), "bg2ee");
		assert.equal(detectGameType(installWith('engine_name = "x"')), "bg2ee");
		assert.equal(detectGameType(installWith("engine_mode = 1")), "bg2ee");
	} finally {
		stop(); // rule 21: the subscription does not outlive the test
	}
	const warned = events
		.map((entry) => String(entry.message))
		.filter((message) => message.includes("is not a known EE game"));
	assert.equal(warned.length, 2, "mode 4 and a missing mode warn; BG2:EE's own mode 1 does not");
	assert.ok(warned[0].includes("engine_mode 4"));
	assert.ok(warned[1].includes("(none)"));
});

test("IWDDIAL-1: the round face keeps its hour tooltip without a rectangular underlay", async () => {
	const { updateClock } = await import("../src/GUIScripts/Clock.js");
	for (const gameType of ["iwdee", "iwd2", "bg2ee", "bgee"]) {
		const tokens = new Map();
		const loads = [];
		const button = {
			isVisible: () => true,
			setPicture(pic) {
				this.picture = pic;
			},
			setTooltip(text) {
				this.tooltip = text;
			},
		};
		const svc = {
			gameType,
			isIWD2: gameType === "iwd2",
			getView: (name) =>
				name === "OPTWIN"
					? { getControl: (id) => (id === (gameType === "iwd2" ? 10 : 9) ? button : null) }
					: null,
			gs: {
				gameData: {
					getAnySprite(...args) {
						loads.push(args);
						return args[0];
					},
				},
				getString: () => tokens.get("HOUR"),
			},
			GetGameTime: () => 900,
			SetToken: (k, v) => tokens.set(k, v),
			getString: String,
		};
		assert.equal(updateClock(svc), true);
		assert.equal(button.tooltip, "3");
		assert.deepEqual(loads, gameType === "iwdee" ? [] : [["CDIAL", 0, 15, true]], gameType);
	}
});

test("missing shadow tables fall back to the mounted game (Interface.cpp:388–402)", async () => {
	const { findAvatarRow } = await import("../src/core/Avatars.js");
	for (const gameType of ["bg2ee", "iwdee"]) {
		const cache = createResourceCache(
			{ getTextSync: () => null },
			{ gameType, hasFeature: () => false },
		);
		assert.equal(
			findAvatarRow(cache.peekAvatarRows(), 0x6405).shadowAnimation,
			"", // DOOMSHADOW-1: the files of both games leave it empty
			gameType,
		);
	}
});
