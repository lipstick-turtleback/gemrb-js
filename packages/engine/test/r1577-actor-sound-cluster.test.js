// r1577 — verify GetSoundFromFile (Actor.cpp:8883–8895), GetSoundFrom2DA (:8898–8963),
// GetSoundFromINI (:8966–9035), SetSoundFolder (:9190–9216) in Actor.js, incl. the r1577
// fixes: (1) anisndex override gated only by !IsStar — an empty File cell overrides the
// prefix to "" (:8910–8911); (2) restored the "Getting sound 2da {} entry: {}" MESSAGE log
// (:8955); (3) SetSoundFolder scans only names ending in "01" (upstream EndsWithFilter)
// (:9200–9201).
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
import { getPlatformFilesystem, setPlatformFilesystem } from "@gemrb-js/formats/core/System/VFS.js";
import { Verbal } from "../src/core/Scriptable/Actor.js";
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
		fn();
	} finally {
		setMainLogLevel(previous);
	}
	return lines;
}

function mkActor({
	features = [],
	anims = { ResRefBase: "MONS" },
	tables = {},
	ini = null,
	oneByte = false,
} = {}) {
	const a = new Actor({
		hasFeature: (f) => features.includes(f),
		gameData: { loadTable: (ref) => tables[ref] ?? null },
		getResDataINI: () => ini,
		roll: (n, d, b) => b + 1, // Roll(1, count, -1) → 0 (first element)
	});
	a.getAnims = () => anims;
	a.Modified[IE.IE_STATE_ID] = 0;
	a.Modified[IE.IE_ANIMATION_ID] = 0x6000;
	a.BaseStats[IE.IE_ANIMATION_ID] = 0x6000;
	a.getLongName = () => "TESTMONSTER";
	a.PCStats = { SoundSet: "", SoundFolder: "" };
	return a;
}

const V = Verbal;

test("r1577: GetSoundFromFile — CANTLISTEN blocks all but Die; RESDATA_INI routes to INI (:8886–8894)", () => {
	const a = mkActor({});
	a.Modified[IE.IE_STATE_ID] = IE.STATE_CANTLISTEN;
	const snd = { ref: "" };
	assert.equal(a.getSoundFromFile(snd, V.Damage), false, "CANTLISTEN → false");
	assert.equal(
		a.getSoundFromFile(snd, V.Die),
		false,
		"Die ignores CANTLISTEN, but no sound table → false anyway",
	);
	// give it a 2da table so the Die path resolves
	const tables = {
		MONS: {
			getColumnCount: () => 1,
			queryField: (r) => (r === 10 ? "MONDIE" : "*"),
			getRowName: (r) => `ROW${r}`,
		},
	};
	const b = mkActor({ tables });
	b.Modified[IE.IE_STATE_ID] = IE.STATE_CANTLISTEN;
	const s2 = { ref: "" };
	assert.equal(b.getSoundFromFile(s2, V.Die), true);
	assert.equal(s2.ref, "MONDIE", "Verbal::Die → row 10 (:8928)");

	const c = mkActor({
		features: [GFFlags.RESDATA_INI],
		ini: { getKeyAsString: (sec, key) => (key === "dfbsound" ? "INIDIE" : "") },
	});
	const s3 = { ref: "" };
	assert.equal(c.getSoundFromFile(s3, V.Die), true);
	assert.equal(s3.ref, "INIDIE", "RESDATA_INI → GetSoundFromINI (:8892)");
});

test("r1577: GetSoundFrom2DA — row per Verbal index, anisndex override, MESSAGE log, star/nosound (:8898–8963)", () => {
	const rows = {
		0: "ATK0",
		8: "DMG",
		10: "DIE",
		16: "SHOOT",
		22: "SLASH",
		24: "BACKSLASH",
		26: "JAB",
		34: "CRY",
		36: "SEL",
	};
	const tables = {
		MONS: {
			getColumnCount: () => 1,
			queryField: (r) => rows[r] ?? "*",
			getRowName: (r) => `ROW${r}`,
		},
		anisndex: { queryField: () => "*" },
	};
	const a = mkActor({ tables });
	const expect = [
		[V.Attack0, 0, "ATK0"],
		[V.Damage, 8, "DMG"],
		[V.Die, 10, "DIE"],
		[V.BattleCry, 34, "CRY"],
		[V.Dialog, 36, "SEL"],
		[V.Select, 36, "SEL"],
		[V.Select7, 36, "SEL"],
		[V.Attack4, 16, "SHOOT"],
		[V.Attack1, 22, "SLASH"],
		[V.Attack2, 24, "BACKSLASH"],
		[V.Attack3, 26, "JAB"],
	];
	for (const [idx, row, want] of expect) {
		const s = { ref: "" };
		let lines;
		lines = captureLogs(() => a.getSoundFrom2DA(s, idx));
		assert.equal(s.ref, want, `Verbal ${idx} → row ${row}`);
		assert.ok(
			lines.some(
				(l) => l.startsWith("MESSAGE") && l.includes("Getting sound 2da MONS entry: ROW" + row),
			),
			`restored log :8955 — ${lines.join("|")}`,
		);
	}

	// anisndex override with a real file
	const t2 = {
		MONS: tables.MONS,
		anisndex: { queryField: (row, col) => (row === "0x6000" && col === "File" ? "OVERRIDE" : "*") },
		OVERRIDE: { getColumnCount: () => 1, queryField: () => "OVRSND", getRowName: () => "R" },
	};
	const b = mkActor({ tables: t2 });
	const s = { ref: "" };
	assert.equal(b.getSoundFrom2DA(s, V.Damage), true);
	assert.equal(s.ref, "OVRSND", "anisndex File overrides the prefix (:8906–8911)");

	// r1577 fix: empty File cell overrides prefix to "" → table missing → false
	const t3 = {
		MONS: tables.MONS,
		anisndex: { queryField: (row, col) => (col === "File" ? "" : "*") },
	};
	const c = mkActor({ tables: t3 });
	assert.equal(
		c.getSoundFrom2DA({ ref: "" }, V.Damage),
		false,
		'empty File cell → prefix "" → no table → false (upstream !IsStar gate)',
	);

	// star/nosound → empty ref, still true; unknown index → WARNING + false
	const t4 = {
		MONS: { getColumnCount: () => 1, queryField: () => "nosound", getRowName: () => "R" },
		anisndex: { queryField: () => "*" },
	};
	const d = mkActor({ tables: t4 });
	const s4 = { ref: "X" };
	assert.equal(d.getSoundFrom2DA(s4, V.Damage), true);
	assert.equal(s4.ref, "", "nosound → reset (:8960–8961)");
	// SNDROW-1: MSAL's DIE row, one cell with three names; ADER's ATTACK row, silent twice over
	const picks = (cell) => {
		t4.MONS.queryField = () => cell;
		const refs = new Set();
		for (let i = 0; i < 200; i++) {
			d.getSoundFrom2DA(s4, V.Die);
			refs.add(s4.ref);
		}
		return [...refs].sort();
	};
	assert.deepEqual(picks("salam09b salam10a salam10b"), ["salam09b", "salam10a", "salam10b"]);
	assert.deepEqual(picks("nosound nosound"), [""]);
	assert.deepEqual(picks(""), [""]);
	const s5 = { ref: "" };
	const lines = captureLogs(() => d.getSoundFrom2DA(s5, 200));
	assert.equal(d.getSoundFrom2DA(s5, 200), false);
	assert.ok(
		lines.some((l) => l.startsWith("WARNING") && l.includes("Cannot determine 2DA rowcount")),
		":8954",
	);
});

test("r1577: GetSoundFromINI — section = animid, key per index, EE/iwd gates, multi-pick roll (:8966–9035)", () => {
	const ini = {
		getKeyAsString: (sec, key) => {
			assert.equal(sec, "24576", "section = decimal animid 0x6000");
			return (
				{ at1sound: "A1", hitsound: "HIT SND1 SND2", dfbsound: "DFB", at2sound: "A2" }[key] ?? ""
			);
		},
	};
	const a = mkActor({ features: [GFFlags.RESDATA_INI], ini });
	const s = { ref: "" };
	assert.equal(a.getSoundFromINI(s, V.Damage), true);
	assert.equal(s.ref, "HIT", "whitespace-split, Roll(1,3,-1)→0 picks first (:9031–9033)");
	assert.equal(a.getSoundFromINI({ ref: "" }, V.Attack1).valueOf() !== undefined, true);
	const s2 = { ref: "" };
	a.getSoundFromINI(s2, V.Attack0);
	assert.equal(s2.ref, "A1", "Attack0 → at1sound when no HAS_EE_EFFECTS");

	const ee = mkActor({ features: [GFFlags.RESDATA_INI, GFFlags.HAS_EE_EFFECTS], ini });
	const s3 = { ref: "" };
	assert.equal(
		ee.getSoundFromINI(s3, V.Attack0),
		false,
		"HAS_EE_EFFECTS disables Attack0 sound (:8983–8985)",
	);

	const iwd = mkActor({ features: [GFFlags.RESDATA_INI, GFFlags.SOUNDS_INI], ini });
	const iniIwd = {
		getKeyAsString: (sec, key) =>
			({ selected: "SEL", btlcry: "CRY", damage: "D", death: "X", att2: "A2", att1: "A1" })[key] ??
			"",
	};
	iwd.services.getResDataINI = () => iniIwd;
	const s4 = { ref: "" };
	assert.equal(iwd.getSoundFromINI(s4, V.Select), true);
	assert.equal(s4.ref, "SEL", "SOUNDS_INI → 'selected' key (:9000–9002)");
	const s5 = { ref: "" };
	assert.equal(
		mkActor({ features: [GFFlags.RESDATA_INI], ini }).getSoundFromINI(s5, V.Select),
		false,
		"non-iwd: Select not in PST (:8998–9000)",
	);

	const oneByte = mkActor({ features: [GFFlags.RESDATA_INI, GFFlags.ONE_BYTE_ANIMID], ini });
	oneByte.BaseStats[IE.IE_ANIMATION_ID] = 0xe123;
	let sec = null;
	oneByte.services.getResDataINI = () => ({
		getKeyAsString: (s2, k) => {
			sec = s2;
			return k === "dfbsound" ? "D" : "";
		},
	});
	const s6 = { ref: "" };
	oneByte.getSoundFromINI(s6, V.Die);
	assert.equal(sec, "35", "ONE_BYTE_ANIMID → animid & 0xff = 0x23 = 35 (:8968–8971)");
});

test("r1577: SetSoundFolder — no SOUNDFOLDERS → SoundSet; else folder scan with 01 filter (r1577 fix) (:9190–9216)", () => {
	const a = mkActor({ features: [] });
	a.setSoundFolder("HaFT");
	assert.equal(a.PCStats.SoundSet, "HaFT");
	assert.equal(a.PCStats.SoundFolder, "", "no SoundFolder without the feature");

	// r1708: the scan is upstream's own DirectoryIterator over <GamePath>/sounds/<folder>
	// (Actor.cpp:9199–9214) through the VFS host filesystem: EndsWithFilter("01") ignores
	// the extension (FileFilters.h:29–50) and the Directories flag lists directories only.
	const tree = {
		"sounds/HaFT": {
			"readme.txt": false,
			"HaFT_01.wav": false,
			"HaFT_01.d": true,
			"zz_01.x": true,
		},
		"sounds/2df": { "2df_007.wav": false, "2df_007.d": true },
	};
	const isDir = (p) => {
		if (tree[p]) return true;
		const cut = p.lastIndexOf("/");
		return tree[p.slice(0, cut)]?.[p.slice(cut + 1)] === true;
	};
	const previous = getPlatformFilesystem();
	setPlatformFilesystem({ isDirectorySync: isDir, listSync: (p) => Object.keys(tree[p] ?? {}) });
	try {
		const b = mkActor({ features: [GFFlags.SOUNDFOLDERS] });
		b.setSoundFolder("HaFT");
		assert.equal(b.PCStats.SoundFolder, "HaFT");
		// the files are skipped (Directories flag); the first 01-suffixed directory with a dot
		// gives name[0 .. dot−2]: "HaFT_01.d" → "HaFT_" (the `{:.{}}` precision, :9210)
		assert.equal(b.PCStats.SoundSet, "HaFT_");

		const d = mkActor({ features: [GFFlags.SOUNDFOLDERS] });
		d.setSoundFolder("2df");
		assert.equal(d.PCStats.SoundSet, "", "no 01-suffixed directory → SoundSet untouched");

		const e = mkActor({ features: [GFFlags.SOUNDFOLDERS] });
		e.setSoundFolder("NOPE");
		assert.equal(e.PCStats.SoundSet, "", "a missing folder lists nothing");
	} finally {
		setPlatformFilesystem(previous);
	}
});
