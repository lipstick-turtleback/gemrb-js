// r1586 — verify HibernateIfAble (Actor.cpp:8360–8386) and UpdateModalState
// (:7975–8060) in Actor.js against upstream. HibernateIfAble: every excuse returns false
// (ENABLEOFFSCREENAI, LastTarget, valid LastTargetPos, LastSpellTarget, IF_JUSTDIED,
// CurrentAction, third+MC_IGNORE_INHIBIT_AI, InMove, GetNextAction, GetWait); else
// InternalFlags |= IF_IDLE and true. UpdateModalState: LastApplyTime==gameTime → return;
// roundFraction = uint32(gameTime-LastApplyTime) % getAdjustedTime(attack_round_size);
// InParty+AUTOSEARCH_HIDDEN (+third or fraction%defaultTicksPerSec==0) → ApplySpell
// "detect"; LastTarget && lastAttack < uint32(gameTime-1) → dead/gone/walking target →
// StopAttack else COMBAT log "(Leaving attack)" (:8001–8003, restored r1586), lastAttack=0;
// Modal None && !LingeringCount → return; roundFraction==0 → lingering spell-- + ApplyModal,
// immobile/bad-state gate, LastApplyTime=gameTime, empty Spell → WARNING + "*", else skill
// check → ApplyModal + feedback msg (repeat_msg || FirstApply) or failed msg + State=None;
// finally game->ResetPartyCommentTimes.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "@gemrb-js/formats/core/Logging/Logging.js";
import { Modal } from "../src/core/Scriptable/Actor.js";
import { IF } from "../src/core/Scriptable/Scriptable.js";
import { Actor, IE } from "../src/index.js";

function captureLogs(fn) {
	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage(m) {
			const levelName = Object.keys(LogLevel).find((k) => LogLevel[k] === m.level) ?? m.level;
			lines.push(`${levelName} [${m.owner ?? ""}] ${m.message ?? ""}`);
		},
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		return { result: fn(), lines };
	} finally {
		setMainLogLevel(previous);
		toggleLogging(false);
	}
}

function mkHib(over = {}) {
	const a = new Actor({});
	a.Modified = { [IE.IE_ENABLEOFFSCREENAI]: 0, [IE.IE_MC_FLAGS]: 0 };
	a.objects = { LastTarget: null, LastTargetPos: { isInvalid: () => true }, LastSpellTarget: null };
	a.InternalFlags = 0;
	a.CurrentAction = null;
	a.third = false;
	a.inMove = () => false;
	a.getNextAction = () => null;
	a.getWait = () => 0;
	Object.assign(a, over);
	return a;
}

test("r1586: HibernateIfAble — every excuse returns false, else IF_IDLE + true (:8362–8385)", () => {
	const ok = mkHib({});
	assert.equal(ok.hibernateIfAble(), true);
	assert.ok(ok.InternalFlags & IF.IDLE, "InternalFlags |= IF_IDLE (:8385)");

	const cases = [
		["ENABLEOFFSCREENAI", (a) => (a.Modified[IE.IE_ENABLEOFFSCREENAI] = 1)],
		["LastTarget", (a) => (a.objects.LastTarget = "X")],
		["LastTargetPos valid", (a) => (a.objects.LastTargetPos = { isInvalid: () => false })],
		["LastSpellTarget", (a) => (a.objects.LastSpellTarget = "SPL")],
		["JUSTDIED", (a) => (a.InternalFlags = IF.JUSTDIED)],
		["CurrentAction", (a) => (a.CurrentAction = { tag: 1 })],
		[
			"third+MC_IGNORE_INHIBIT_AI",
			(a) => {
				a.third = true;
				a.Modified[IE.IE_MC_FLAGS] = IE.MC_IGNORE_INHIBIT_AI;
			},
		],
		["InMove", (a) => (a.inMove = () => true)],
		["GetNextAction", (a) => (a.getNextAction = () => ({}))],
		["GetWait", (a) => (a.getWait = () => 5)],
	];
	for (const [label, mut] of cases) {
		const a = mkHib({});
		mut(a);
		assert.equal(a.hibernateIfAble(), false, `${label} → false`);
		assert.equal(a.InternalFlags & IF.IDLE, 0, `${label} → no IF_IDLE`);
	}
	// non-third ignores MC_IGNORE_INHIBIT_AI
	const nonThird = mkHib({});
	nonThird.Modified[IE.IE_MC_FLAGS] = IE.MC_IGNORE_INHIBIT_AI;
	assert.equal(nonThird.hibernateIfAble(), true, "!third → MC flag irrelevant (:8374)");
});

function mkModal({
	gameTime = 100,
	lastApply = 94,
	state = Modal.None,
	spell = "",
	lingering = 0,
	lingeringSpell = "",
	inParty = 1,
	features = [],
	third = false,
	attackRound = 6,
	ticksPerSec = 15,
	immobile = false,
	stateId = 0,
	skillCheck = true,
	lastTarget = null,
	lastAttack = 0,
	target = null,
	extendedParty = true,
	feedback = true,
	repeatMsg = false,
	firstApply = true,
} = {}) {
	const calls = { spells: [], modals: [], stops: 0, resets: 0, msgs: [], warnings: [] };
	const game = { resetPartyCommentTimes: () => calls.resets++ };
	const a = new Actor({
		hasFeature: (f) => features.includes(f),
		hasFeedback: () => feedback,
		game,
		attackRoundSize: attackRound,
		defaultTicksPerSec: ticksPerSec,
		modalStates: [{ repeat_msg: repeatMsg, entering_str: 100, failed_str: 101 }],
		applySpell: (...args) => calls.spells.push(args),
		displaymsg: { displayStringNameRef: (...args) => calls.msgs.push(args) },
	});
	a.InParty = inParty;
	a.third = third;
	a.Modal = {
		LastApplyTime: lastApply,
		State: state,
		Spell: spell,
		LingeringCount: lingering,
		LingeringSpell: lingeringSpell,
		FirstApply: firstApply,
	};
	a.Modified = { [IE.IE_STATE_ID]: stateId };
	a.objects = { LastTarget: lastTarget };
	a.Timers = { lastAttack };
	a.area = { getActorByGlobalID: () => target };
	a.immobile = () => immobile;
	a.getAdjustedTime = (t) => t;
	a.modalSpellSkillCheck = () => skillCheck;
	a.applyModal = (s) => calls.modals.push(s);
	a.stopAttack = () => calls.stops++;
	a.isInExtendedParty = () => extendedParty;
	return { a, calls };
}

test("r1586: UpdateModalState — round fraction, detect autosearch, LastApplyTime gate (:7976–7992)", () => {
	const same = mkModal({ gameTime: 94, lastApply: 94 });
	same.a.updateModalState(94);
	assert.equal(
		same.calls.spells.length + same.calls.modals.length,
		0,
		"LastApplyTime == gameTime → return (:7976–7978)",
	);

	// roundFraction = (100-94) % 6 = 0 → detect fires (InParty+AUTOSEARCH, third → no tick gate)
	const det = mkModal({ features: [GFFlags.AUTOSEARCH_HIDDEN], third: true });
	det.a.updateModalState(100);
	assert.deepEqual(
		det.calls.spells[0],
		["detect", det.a, det.a, 0],
		'ApplySpell("detect", this, this, 0) (:7987–7989)',
	);

	// non-third: fraction % 15 == 0 required — fraction 6 → no detect
	const noDet = mkModal({ features: [GFFlags.AUTOSEARCH_HIDDEN], third: false });
	noDet.a.updateModalState(100); // fraction (100-94)%6 = 0... 0%15==0 → fires; use lastApply 93 → fraction 1
	const noDet2 = mkModal({ features: [GFFlags.AUTOSEARCH_HIDDEN], third: false, lastApply: 99 });
	noDet2.a.updateModalState(100); // fraction (100-99)%6 = 1 → 1%15 != 0 → no detect
	assert.equal(noDet2.calls.spells.length, 0, "non-third && fraction%15!=0 → no detect (:7988)");
});

test("r1586: UpdateModalState — leaving-attack hack + COMBAT log (:7994–8004, r1586 fix)", () => {
	const gone = mkModal({ lastTarget: "T", lastAttack: 50, gameTime: 100, target: null });
	const r1 = captureLogs(() => gone.a.updateModalState(100));
	assert.equal(gone.calls.stops, 1, "target gone → StopAttack (:8000)");
	assert.equal(gone.a.Timers.lastAttack, 0, "lastAttack = 0 (:8004)");
	assert.equal(r1.lines.length, 0);

	const alive = mkModal({
		lastTarget: "T",
		lastAttack: 50,
		gameTime: 100,
		target: { getStat: () => 0, getStance: () => 1, getAnims: () => ({ getAnimType: () => 0 }) },
	});
	const r2 = captureLogs(() => alive.a.updateModalState(100));
	assert.equal(alive.calls.stops, 0);
	assert.ok(
		r2.lines.some((l) => l.includes("COMBAT") && l.includes("(Leaving attack)")),
		`else → COMBAT log (Actor.cpp:8001–8003): ${r2.lines}`,
	);
	assert.equal(alive.a.Timers.lastAttack, 0);
});

test("r1586: UpdateModalState — modal apply per round, skill check, feedback, resets (:8006–8058)", () => {
	// roundFraction 0, modal set, skill ok → applyModal + entering msg (FirstApply) + resets
	const m = mkModal({
		gameTime: 96,
		lastApply: 90,
		state: 1,
		spell: "SPL1",
		firstApply: true,
		repeatMsg: false,
	});
	m.a.updateModalState(96); // fraction (96-90)%6 = 0
	assert.deepEqual(m.calls.modals, ["SPL1"], "ApplyModal(Modal.Spell) (:8041)");
	assert.equal(m.a.Modal.LastApplyTime, 96, "LastApplyTime = gameTime (:8031)");
	assert.equal(m.a.Modal.FirstApply, false);
	assert.equal(m.calls.msgs.length, 1, "FirstApply → entering msg (:8044–8048)");
	assert.equal(m.calls.resets, 1, "ResetPartyCommentTimes (:8058)");

	// skill check fails → failed msg + State = None
	const f = mkModal({ gameTime: 96, lastApply: 90, state: 1, spell: "SPL1", skillCheck: false });
	f.a.updateModalState(96);
	assert.equal(f.calls.modals.length, 0);
	assert.equal(f.a.Modal.State, Modal.None, "skill fail → State = None (:8055)");
	assert.equal(f.calls.msgs.length, 1, "failed_str msg (:8050–8053)");

	// immobile → return before applying
	const im = mkModal({ gameTime: 96, lastApply: 90, state: 1, spell: "SPL1", immobile: true });
	im.a.updateModalState(96);
	assert.equal(im.calls.modals.length, 0, "Immobile → no modal (:8027–8030)");

	// empty spell → WARNING + "*"
	const e = mkModal({ gameTime: 96, lastApply: 90, state: 1, spell: "" });
	const re = captureLogs(() => e.a.updateModalState(96));
	assert.equal(e.a.Modal.Spell, "*");
	assert.ok(
		re.lines.some((l) => l.includes("Modal Spell Effect was not set")),
		"WARNING log (:8035–8036)",
	);

	// lingering spell decrements and applies even when State == None
	const l = mkModal({
		gameTime: 96,
		lastApply: 90,
		state: Modal.None,
		lingering: 2,
		lingeringSpell: "SONG",
	});
	l.a.updateModalState(96);
	assert.deepEqual(l.calls.modals, ["SONG"]);
	assert.equal(l.a.Modal.LingeringCount, 1, "LingeringCount-- (:8012–8014)");

	// roundFraction != 0 → no modal work
	const nf = mkModal({ gameTime: 97, lastApply: 90, state: 1, spell: "SPL1" });
	nf.a.updateModalState(97); // fraction 1
	assert.equal(nf.calls.modals.length, 0);
	assert.equal(nf.calls.resets, 0);
});
