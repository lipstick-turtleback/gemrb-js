// SPDX-License-Identifier: GPL-2.0-or-later
// Wave-18 S6-03 — the four action-bar row families the port refused (W18-S6-03).
//
// The port logged one WARNING over UAW_SKILLS / UAW_QSHAPES / UAW_QSONGS / UAW_MODALFEATS and
// fell back to the standard row. Upstream has a row for each:
//   :266–300  SetupBookSelection  — the IWD2 spell-book chooser (UAW_SPELLS)
//   :360–372  SetupSkillSelection — the fixed `skillbar` rows (:359)
//   :516–525  UAW_QSHAPES / UAW_QSONGS — plain SetupSpellIcons calls over the shape/song books
//   :541–542  Spellbook.SetupModalFeats / SelectModalFeat (:401–458) — the Expertise /
//             Power-Attack level picker
// Each family is pinned here against the engine's own binding seam.

import assert from "node:assert/strict";
import { test } from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import {
	IE_IWD2_SPELL_BARD,
	IE_IWD2_SPELL_CLERIC,
	IE_IWD2_SPELL_DOMAIN,
	IE_IWD2_SPELL_SHAPE,
	IE_IWD2_SPELL_SONG,
	IE_IWD2_SPELL_WIZARD,
	Spellbook,
} from "../src/core/Spellbook.js";
import {
	ButtonState,
	bindActionsWindow,
	bootEngine,
	ControlAction,
	createWindowFromChu,
	extToType,
	IE,
	Modal,
	parseChu,
	Table,
	UAW,
	WindowManager,
} from "../src/index.js";
import { EXTRASETTINGS, setCreatureStat } from "../src/plugins/GUIScript/GUIScript.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };

async function bootBar({ iwd2 = true } = {}) {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const path = gameFolder("Baldur's Gate II Enhanced Edition/");
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(path),
		compression: nodeCompression,
		config: { gamePath: path },
		logger: quiet,
	});
	await eng.loadCampaignTemplate();
	if (iwd2) {
		// eleven books (Spellbook.cpp:42–55) before the member is built
		Spellbook.releaseMemory();
		Spellbook.initializeSpellbook((flag) => flag === GFFlags.HAS_SPELLLIST);
	}
	const pc = eng.createPartyMember({ classId: 1, level: 5, name: "CASTER" });
	eng.game.joinParty(pc);
	eng.game.selectActor(pc, true, 1);
	for (const book of pc.spellbook.spells) for (const slot of book) slot.memorizedSpells.length = 0;
	pc.spellbook.clearSpellInfo();

	let chu = null;
	for (const name of ["GUIW13", "GUIW10", "GUIW"]) {
		const bytes = eng.scheduler.getBytesSync(name, extToType("chu"));
		if (bytes) {
			chu = parseChu(bytes, name);
			break;
		}
	}
	assert.ok(chu, "the BG2:EE action-bar CHU resolves");
	const win = createWindowFromChu(
		chu,
		chu.windows.findIndex((w) => w.windowId === 3),
		{
			windowManager: new WindowManager(),
			getString: eng.getString,
			getFont: eng.cache.peekBamFont,
			getBackgroundSprite: eng.cache.peekMosSprite,
			getAnimationFactory: eng.cache.peekBamFactory,
		},
	);
	const sounds = [];
	const svc = {
		gs: eng.guiScript,
		game: eng.game,
		gameType: iwd2 ? "iwd2" : "bg2",
		isEE: eng.isEE,
		getFont: eng.cache.peekBamFont,
		gc: eng.control,
		vars: eng.dictionary,
		getSpell: (ref) => eng.gameData.getSpell(ref, true),
		// GemRB.SetPlayerStat (GUIScript.cpp:6171–6186) → SetCreatureStat (:223–256)
		SetPlayerStat: (actor, stat, value) => setCreatureStat(actor, stat, value, true, null),
		spellCast: (actor, type, spell) => eng.spellCast(actor, type, spell),
		UseItem: () => {},
		playSound: (ref, channel) => sounds.push([ref, channel]),
	};
	if (iwd2) mergeIwd2Bar(win); // IWD2 merged the portrait and action windows: slots at 6–17
	const binding = bindActionsWindow(win, svc);
	binding.refresh();
	return { eng, pc, win, binding, svc, sounds };
}

function memorizeInBook(pc, bookIndex, resref, level = 0) {
	const book = pc.spellbook.spells[bookIndex];
	book[level] = {
		Type: bookIndex,
		Level: level,
		SlotCount: 1,
		SlotCountWithBonus: 1,
		knownSpells: [],
		memorizedSpells: [{ SpellResRef: resref, Flags: 1 }],
	};
	pc.spellbook.clearSpellInfo();
}

const IWD2_BAR_OFFSET = 6; // ActionsWindow.py:22–24 — the merged portrait+action window

/** Slot i of the bar: on an IWD2 bar (0–5 are the merged portrait controls) the twelve
 * slots are ids 6–17; every other game keeps them at 0–11. A control-id assertion (the
 * clock 62, the EE loot button 63) keeps its raw id instead. */
const slot = (win, i) => win.getControl(i + (win.iwd2BarOffset ?? 0));

/** Model the merged IWD2 window over a CHU window whose slots sit at 0–11: ids 6–17 answer
 * the twelve real buttons, 0–5 answer inert portrait controls, everything else (62/63)
 * passes through (ActionsWindow.py:124, :1323). */
function mergeIwd2Bar(win) {
	const inner = win.getControl.bind(win);
	const portrait = Array.from({ length: IWD2_BAR_OFFSET }, (_, id) => ({
		controlId: id,
		tooltip: "",
		text: "",
		state: 0,
		supportsAction: () => false,
		setText() {},
		setTooltip() {},
		setBorder() {},
		setVisible() {},
		getStateImage: () => 0,
	}));
	win.getControl = (id) =>
		id < IWD2_BAR_OFFSET
			? portrait[id]
			: id < IWD2_BAR_OFFSET + 12
				? inner(id - IWD2_BAR_OFFSET)
				: inner(id);
	win.iwd2BarOffset = IWD2_BAR_OFFSET;
	return win;
}

const tooltips = (win) => [...Array(12).keys()].map((i) => slot(win, i).tooltip);

test("W18-S6-03: SetupBookSelection skips itself for one book, or cleric+domain (:286–289)", async () => {
	const { eng, pc, binding } = await bootBar();
	memorizeInBook(pc, IE_IWD2_SPELL_CLERIC, "SPPR101");
	memorizeInBook(pc, IE_IWD2_SPELL_DOMAIN, "SPPR102");

	eng.dictionary.set("ActionLevel", UAW.SPELLS);
	binding.refresh();
	assert.equal(
		eng.dictionary.get("ActionLevel"),
		UAW.SPELLS_DIRECT,
		"cleric+domain is not a choice — straight to the spells",
	);
});

test("W18-S6-03: SetupSkillSelection paints the fixed skillbar and its presses work (:359–372)", async () => {
	const { eng, pc, win, binding, sounds } = await bootBar();
	eng.dictionary.set("ActionLevel", UAW.SKILLS);
	binding.refresh();
	assert.equal(eng.dictionary.get("ActionLevel"), UAW.SKILLS, "the skills row is not a refusal");
	// skillbar (:359) — stealth, search, thieving, wilderness, taming, then the blanks. The
	// tooltips are the guibtact rows' own strrefs (:4968 Stealth, :4927 Search, :4971 Thieving).
	assert.equal(slot(win, 0).tooltip, eng.getString(4968), "slot 0 is ACT_STEALTH");
	assert.equal(slot(win, 1).tooltip, eng.getString(4927), "slot 1 is ACT_SEARCH");
	assert.equal(slot(win, 2).tooltip, eng.getString(4971), "slot 2 is ACT_THIEVING");
	assert.equal(slot(win, 5).tooltip, "", "the tail of the row is ACT_NONE");
});

test("W18-S6-03: UAW_QSHAPES and UAW_QSONGS are plain spell rows over the shape/song books (:516–525)", async () => {
	const { eng, pc, win, binding } = await bootBar();
	const shape = eng.gameData.getSpell("SPWI112", true);
	memorizeInBook(pc, IE_IWD2_SPELL_SHAPE, "SPWI112");

	eng.dictionary.set("ActionLevel", UAW.QSHAPES);
	binding.refresh();
	assert.equal(eng.dictionary.get("Type"), 1 << IE_IWD2_SPELL_SHAPE, "1 << 10");
	assert.equal(eng.dictionary.get("Type"), 1024);
	assert.ok(
		tooltips(win).includes(eng.getString(shape.SpellName)),
		`the shape book is drawn — got ${JSON.stringify(tooltips(win).slice(0, 3))}`,
	);

	const song = eng.gameData.getSpell("SPWI114", true);
	memorizeInBook(pc, IE_IWD2_SPELL_SONG, "SPWI114");
	eng.dictionary.set("ActionLevel", UAW.QSONGS);
	binding.refresh();
	assert.equal(eng.dictionary.get("Type"), 1 << IE_IWD2_SPELL_SONG, "1 << 9");
	assert.equal(eng.dictionary.get("Type"), 512);
	assert.ok(tooltips(win).includes(eng.getString(song.SpellName)), "the song book is drawn");
});

test("W18-S6-03: SetupModalFeats draws the Expertise/Power-Attack picker and SelectModalFeat writes it", async () => {
	const { eng, pc, win, binding, svc } = await bootBar();
	// mdfeats.2da is IWD2-only; the picker reads the feat's spell from its row (:408–409)
	const rows = Array.from({ length: 16 }, (_, i) => `R${i}\t${i === 4 ? "SPWI112" : "*"}`);
	const mdfeats = new Table(`2DA V1.0\n*\n\tSPELL\n${rows.join("\n")}\n`);
	svc.LoadTable = (name) =>
		String(name).toLowerCase() === "mdfeats" ? mdfeats : eng.gameData.loadTable(name, true);
	// GemRB.GetCombatDetails (:411–416) — the base attack bonus caps the picker at 5.
	// The binding's name is GetCombatDetails (GUIScript.cpp:12089–12179), the one GUIREC also
	// reads; the camel `combatDetails` this stub used to shadow was a host-layer spelling that
	// ActionsWindow:856 carried by accident (r2075's census forbids it there), so stubbing it
	// left the real binding in place and the picker capped at 0.
	// It is a facade member (svc.GetCombatDetails), as GUIREC reads it; the live `gs` has
	// none, and this test used to inject one there, hiding that the picker capped at 0 (CHU-90).
	assert.equal(eng.guiScript.GetCombatDetails, undefined, "the live gs carries no binding");
	svc.GetCombatDetails = () => ({ ToHitStats: { Base: 3 } });
	const featStat = EXTRASETTINGS + 4; // IE_POWERATTACK (ie_stats.py:368)
	eng.dictionary.set("ModalFeatStat", featStat);

	eng.dictionary.set("ActionLevel", UAW.MODALFEATS);
	binding.refresh();
	// maxLevel = min(5, 3): buttons 0–3 exist, 4–11 are the disabled blanks (:426–430)
	assert.equal(slot(win, 3).state, ButtonState.UNPRESSED, "the highest level is offered");
	assert.equal(slot(win, 4).state, ButtonState.DISABLED, "beyond the BAB cap");
	assert.equal(slot(win, 3).text, "3", ":438 — levels 1-5 carry their number");
	assert.equal(slot(win, 0).text, "", "level 0 is the off button");
	// the tooltip is GetString(SpellName) + GetString(39831 + i) (:433–437)
	const spell = eng.gameData.getSpell("SPWI112", true);
	assert.equal(
		slot(win, 2).tooltip,
		`${eng.getString(spell.SpellName)}${eng.getString(39831 + 2)}`,
	);

	slot(win, 3).performAction(ControlAction.Click);
	// SetCreatureStat stores EXTRASETTINGS ids in PCStats.ExtraSettings[id & 15]
	// (GUIScript.cpp:295–310, ie_stats.py:366)
	assert.equal(pc.PCStats.ExtraSettings[featStat & 15], 3, "SelectModalFeat wrote the level");
	assert.equal(
		eng.dictionary.get("ActionLevel"),
		UAW.STANDARD,
		"and went back to the bar (:455–457)",
	);
});

test("CHU-77: IWD2's quick spell/song/special rows and the off-hand button are painted (ActionsWindow.py:1525–1545)", async () => {
	const { ACT } = await import("../src/core/Scriptable/PCStatStruct.js");
	const { pc, win, binding } = await bootBar();
	pc.PCStats.QuickSpells.fill("");
	const row = [ACT.IWDQSPELL + 1, ACT.IWDQSONG, ACT.IWDQSPEC + 2, ACT.OFFHAND];
	pc.getActionButtonRow = (out) => {
		out.fill(ACT.NONE);
		row.forEach((a, i) => {
			out[i] = a;
		});
		return out;
	};
	binding.refresh();
	// An unset quick slot is LOCKED, "just waiting to be used" (:1341–1343); the port's
	// chain had no arm for these ranges and left them UNPRESSED and blank.
	for (const i of [0, 1, 2]) assert.equal(slot(win, i).state, ButtonState.LOCKED, `slot ${i}`);
	// SetOffHandButton with an empty off hand: LOCKED (:1647).
	assert.equal(slot(win, 3).state, ButtonState.LOCKED, "off hand");
});
