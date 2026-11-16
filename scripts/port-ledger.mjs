// port-ledger.mjs — the mechanical completeness ledger (single source of truth).
//
// Scans the read-only GemRB oracle checkout (_blobs_/gemrb-master) and records
// EVERY core/plugin source file in port-manifest.json under `files`, with LOC,
// an approximate function count, a wave assignment and a disposition
// (port | parser | seam | replaced). Regeneration preserves any recorded
// disposition and port progress per file, so the ledger is durable across runs.
//
// The curated `entries` layer (behavioral source→target mappings) is untouched;
// files covered by an entry are auto-seeded `partial` when no explicit status
// exists yet. Human-readable progress is rendered by scripts/port-status.mjs.
//
// Usage: node scripts/port-ledger.mjs [--dry]
// SPDX-License-Identifier: GPL-2.0-or-later

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { loadManifest, saveManifest } from "./manifest-io.mjs";

const ROOT = new URL("..", import.meta.url).pathname;
const ORACLE = join(ROOT, "_blobs_/gemrb-master/gemrb");
const MANIFEST = join(ROOT, "port-manifest.json");
const DRY = process.argv.includes("--dry");

if (!existsSync(ORACLE)) {
	console.error("oracle checkout missing: _blobs_/gemrb-master (see docs/bg2-demo-data.md)");
	process.exit(1);
}

// ---------------------------------------------------------------------------
// Disposition + wave rules (directory defaults, then per-file overrides).
// kind: port = faithful 1:1 JS counterpart required
//       parser = importer/reader covered by a packages/core format parser
//       seam = platform boundary: interface ported, implementation host-side
//       replaced = deliberately not ported (reason recorded in notes)
// ---------------------------------------------------------------------------

const DIR_RULES = [
	// foundations (wave 0)
	[/^core\/Streams\//, { kind: "port", wave: 0 }],
	[
		/^core\/(RNG|Geometry|Region|Core|Debug|Cache|Bitmap|Palette|StringView|EnumFlags|Holder|Callback)\./,
		{ kind: "port", wave: 0 },
	],
	[/^includes\//, { kind: "port", wave: 0 }],
	// data & formats (wave 1)
	[
		/^core\/(Item|Spell|Effect|Store|Inventory|Spellbook|SaveGameIterator|Calendar|GlobalTimer|GameData|TableMgr|ResourceManager|DataFileMgr|ActorMgr|AnimationMgr|CharAnimations|WorldMap|Ambient|MusicLoop|Playback|AudioSettings|SpatialMonitor|BufferCache|AudioBackend)/,
		{ kind: "port", wave: 1 },
	],
	// scriptables (wave 2)
	[/^core\/Scriptable\//, { kind: "port", wave: 2 }],
	[/^core\/(IniSpawn|Map|Game|Interface)\./, { kind: "port", wave: 5 }],
	// effects (wave 3)
	[/^core\/(EffectQueue|Effect)\./, { kind: "port", wave: 3 }],
	[/^plugins\/(FXOpcodes|IWDOpcodes|PSTOpcodes)\//, { kind: "port", wave: 3 }],
	// gamescript (wave 4)
	[/^core\/GameScript\//, { kind: "port", wave: 4 }],
	// projectiles & animation (wave 6)
	[
		/^core\/(Projectile|ProjectileServer|Animation|AnimationFactory|ScriptedAnimation|AreaAnimation|VEFObject|Particles|Light|TileMap|TileOverlay|Polygon|FogRenderer|Video|FontManager)/,
		{ kind: "port", wave: 6 },
	],
	// host seams (wave 7)
	[/^core\/GUI\//, { kind: "seam", wave: 7 }],
	[/^core\/Audio\//, { kind: "seam", wave: 7 }],
	[/^core\/Video\//, { kind: "seam", wave: 7 }],
	// importers/readers → core parsers (wave 1)
	[/^plugins\/[A-Z0-9]+(Importer|Reader)\//, { kind: "parser", wave: 1 }],
	// platform/plugin replacements (wave 7/8)
	[
		/^plugins\/(SDLVideo|SDLAudio|OpenALAudio|NullSound|NullSource|BIKPlayer|MVEPlayer|VLCPlayer|Tracy|GUIScript|ZLibManager|BMPWriter|DirectoryImporter)\//,
		{ kind: "replaced", wave: 7 },
	],
];

// Per-file overrides where the directory default is wrong.
const OVERRIDES = {
	"core/GUI/GameControl.cpp": {
		kind: "port",
		wave: 7,
		notes: "interaction/cursor/default-action law is behavior — port; window chrome stays DOM",
	},
	"core/GUI/GameControl.h": { kind: "port", wave: 7 },
	"core/CharAnimations.cpp": {
		kind: "port",
		wave: 6,
		notes: "stance/animation selection law (sim-side); raster is host",
	},
	"core/CharAnimations.h": { kind: "port", wave: 6 },
	"core/Animation.cpp": { kind: "port", wave: 6 },
	"core/WorldMap.cpp": { kind: "port", wave: 5 },
	"core/SaveGameAREExtractor.cpp": { kind: "port", wave: 8 },
	"plugins/FXOpcodes/FXOpcodes.cpp": {
		kind: "port",
		wave: 3,
		notes: "~400 handlers; sim carries ~100 behavioral ports — structural 1:1 pass pending",
	},
	"plugins/GUIScript/GUIScript.cpp": {
		kind: "replaced",
		wave: 8,
		notes:
			"Python GUI layer replaced by direct JS hosts (AGENTS.md mock table); behavioral equivalence for what scripts observe",
	},
	"plugins/SDLVideo/SDLVideo.cpp": {
		kind: "replaced",
		wave: 7,
		notes: "SDL/OpenGL video driver → platform-web canvas adapter (platform-interface.md)",
	},
	"plugins/OpenALAudio/OpenALAudio.cpp": {
		kind: "replaced",
		wave: 7,
		notes: "OpenAL driver → platform audio adapter",
	},
	"plugins/SDLAudio/SDLAudio.cpp": {
		kind: "replaced",
		wave: 7,
		notes: "SDL audio driver → platform audio adapter",
	},
	"plugins/NullSound/NullSound.cpp": {
		kind: "replaced",
		wave: 7,
		notes: "null driver — the headless sim's audio-recorder stands in",
	},
	"plugins/NullSource/NullSource.cpp": { kind: "replaced", wave: 7, notes: "null video source" },
	"plugins/BIKPlayer/BIKPlayer.cpp": {
		kind: "replaced",
		wave: 8,
		notes: "movie playback — host <video>/skip (PlayMovie stub, mock table)",
	},
	"plugins/MVEPlayer/MVEPlayer.cpp": {
		kind: "replaced",
		wave: 8,
		notes: "Interplay MVE movies — host-side/skip",
	},
	"plugins/VLCPlayer/VLCPlayer.cpp": {
		kind: "replaced",
		wave: 8,
		notes: "VLC movie backend — host-side/skip",
	},
	"plugins/Tracy/Tracy.cpp": {
		kind: "replaced",
		wave: 8,
		notes: "profiling instrumentation — not engine behavior",
	},
	"plugins/ZLibManager/ZLibManager.cpp": {
		kind: "replaced",
		wave: 1,
		notes: "zlib wrapper → platform compression adapters (node:zlib / CompressionStream)",
	},
	"plugins/BMPWriter/BMPWriter.cpp": {
		kind: "replaced",
		wave: 8,
		notes: "save-preview BMPs omitted (mock table); portraits carried as bytes",
	},
	"plugins/DirectoryImporter/DirectoryImporter.cpp": {
		kind: "port",
		wave: 1,
		notes: "loose-file/override source — core scheduler directory-source.js",
	},
};

// Known faithful/partial counterparts seeded from the existing port. Status
// here means: behavioral coverage exists (partial) until a structural 1:1
// counterpart lands (ported/verified).
const SEED_PARTIAL = new Set([
	"core/Scriptable/Actor.cpp",
	"core/Scriptable/Scriptable.cpp",
	"core/Scriptable/Movable.cpp",
	"core/Scriptable/Door.cpp",
	"core/Scriptable/Container.cpp",
	"core/Scriptable/InfoPoint.cpp",
	"core/EffectQueue.cpp",
	"core/Game.cpp",
	"core/Map.cpp",
	"core/Interface.cpp",
	"core/Inventory.cpp",
	"core/Item.cpp",
	"core/Spellbook.cpp",
	"core/Spell.cpp",
	"core/Store.cpp",
	"core/Projectile.cpp",
	"core/ProjectileServer.cpp",
	"core/SaveGameIterator.cpp",
	"core/WorldMap.cpp",
	"core/Calendar.cpp",
	"core/GlobalTimer.cpp",
	"core/IniSpawn.cpp",
	"core/GameScript/Actions.cpp",
	"core/GameScript/Triggers.cpp",
	"core/GameScript/GSUtils.cpp",
	"core/GameScript/GameScript.cpp",
	"core/GameScript/Objects.cpp",
	"core/GameScript/Matching.cpp",
	"core/GameScript/Targets.cpp",
	"core/DisplayMessage.cpp",
	"core/DialogHandler.cpp",
	"core/Dialog.cpp",
	"core/GUI/GameControl.cpp",
	"plugins/FXOpcodes/FXOpcodes.cpp",
]);

// Importer/reader plugins whose format pipeline already lives in packages/core
// (byte-exact parsers with synthetic + real-disc tests). The parser IS the port
// of the importer's decode path; creature-stat seeding etc. rides the Actor
// layer (wave 2), tracked there.
const PARSER_TARGETS = {
	"2DAImporter": "packages/core/src/formats/table-2da.js",
	ACMReader: "packages/core/src/formats/acm.js",
	AREImporter: "packages/core/src/formats/are.js",
	BAMImporter: "packages/core/src/formats/bam.js",
	BIFImporter: "packages/core/src/formats/bif.js",
	BMPImporter: "packages/core/src/formats/bmp.js",
	CHUImporter: "packages/core/src/formats/chu.js",
	CREImporter: "packages/core/src/formats/cre.js",
	DLGImporter: "packages/core/src/formats/dlg.js",
	EFFImporter: "packages/core/src/formats/effect.js",
	GAMImporter: "packages/core/src/formats/gam.js",
	IDSImporter: "packages/core/src/formats/ids.js",
	ITMImporter: "packages/core/src/formats/itm.js",
	KEYImporter: "packages/core/src/formats/key.js",
	MOSImporter: "packages/core/src/formats/mos.js",
	PLTImporter: "packages/core/src/formats/paperdoll.js",
	PNGImporter: "packages/core/src/formats/png.js",
	PROImporter: "packages/core/src/formats/pro.js",
	SAVImporter: "packages/core/src/formats/sav.js",
	SPLImporter: "packages/core/src/formats/spl.js",
	STOImporter: "packages/core/src/formats/sto.js",
	TISImporter: "packages/core/src/formats/tis.js",
	TLKImporter: "packages/core/src/formats/tlk.js",
	WEDImporter: "packages/core/src/formats/wed.js",
	WMPImporter: "packages/core/src/formats/wmp.js",
};

// ---------------------------------------------------------------------------
// Scan
// ---------------------------------------------------------------------------

function walk(dir, out = []) {
	for (const name of readdirSync(dir)) {
		const p = join(dir, name);
		const st = statSync(p);
		if (st.isDirectory()) walk(p, out);
		else if (/\.(cpp|h)$/.test(name) && name !== "CMakeLists.txt") out.push(p);
	}
	return out;
}

// Approximate definition count: `Class::method(` at line start (member
// definitions) plus plugin free handlers (`int fx_*(`). Comments/strings can
// produce rare false positives — LOC is the authoritative size metric.
function countFunctions(text, rel) {
	const member = text.match(/^[A-Za-z_][\w:<>,\s*&~]*?\b[A-Za-z_]\w*::~?[A-Za-z_]\w*\s*\(/gm);
	let n = member ? member.length : 0;
	if (rel.startsWith("plugins/") && /Opcodes\//.test(rel)) {
		const free = text.match(/^int fx_\w+\s*\(/gm);
		n += free ? free.length : 0;
	}
	return n;
}

function ruleFor(rel) {
	if (OVERRIDES[rel]) return OVERRIDES[rel];
	for (const [re, rule] of DIR_RULES) if (re.test(rel)) return rule;
	return { kind: "port", wave: 8 }; // unclassified → campaign/variants wave
}

const files = {};
const roots = ["core", "plugins", "includes"];
let totalLoc = 0;
for (const root of roots) {
	const base = join(ORACLE, root);
	if (!existsSync(base)) continue;
	for (const abs of walk(base)) {
		const rel = relative(ORACLE, abs).split("\\").join("/");
		const text = readFileSync(abs, "utf8");
		const loc = text.split("\n").length;
		totalLoc += loc;
		const rule = ruleFor(rel);
		const rec = {
			loc,
			functions: countFunctions(text, rel),
			kind: rule.kind,
			wave: rule.wave,
			status: SEED_PARTIAL.has(rel) ? "partial" : "not-started",
			...(rule.notes ? { notes: rule.notes } : {}),
		};
		// Importer decode paths already ported as byte-exact core parsers.
		const pluginDir = rel.split("/")[1];
		if (rec.kind === "parser" && PARSER_TARGETS[pluginDir]) {
			const target = PARSER_TARGETS[pluginDir];
			if (existsSync(join(ROOT, target))) {
				rec.status = "ported";
				rec.target = target;
			}
		}
		files[rel] = rec;
	}
}

// ---------------------------------------------------------------------------
// Merge with the existing manifest (preserve recorded progress + curated layer)
// ---------------------------------------------------------------------------

const manifest = existsSync(MANIFEST)
	? loadManifest()
	: { reference: { project: "gemrb" }, entries: [] };

const prev = manifest.files ?? {};
const durable = new Set(["kind", "wave", "status", "target", "tests", "round", "notes", "purpose"]);
let preserved = 0;
for (const [rel, rec] of Object.entries(files)) {
	const old = prev[rel];
	if (!old) continue;
	preserved++;
	// Durable fields win over regenerated defaults.
	for (const [key, value] of Object.entries(old)) {
		if (durable.has(key)) rec[key] = value;
	}
}

// Auto-seed `partial` where a curated entry names this file as its source and
// no explicit status was recorded yet.
const entrySources = new Set();
for (const e of manifest.entries ?? []) {
	for (const m of String(e.source).matchAll(/(?:core|plugins|includes)\/[\w/.-]+\.(?:cpp|h)/g)) {
		entrySources.add(m[0]);
	}
}
let seeded = 0;
for (const [rel, rec] of Object.entries(files)) {
	if (rec.status === "not-started" && entrySources.has(rel) && rec.kind !== "replaced") {
		rec.status = "partial";
		seeded++;
	}
}

// Percentages are durable only for already assessed partial work. Whole-file
// states determine their own endpoints so a status change cannot leave stale data.
for (const [rel, rec] of Object.entries(files)) {
	rec.portPercent =
		rec.status === "partial"
			? prev[rel]?.status === "partial"
				? (prev[rel].portPercent ?? null)
				: null
			: rec.status === "not-started"
				? 0
				: 100;
}

manifest.$comment =
	"Single source of truth for porting progress. `files` = mechanical completeness ledger (regenerate: npm run port:ledger; report: npm run port:status). File status: not-started | partial (behavioral coverage exists, no 1:1 counterpart) | ported (faithful counterpart) | verified (ported + unit tests). kind: port | parser | seam | replaced. `entries` = curated behavioral source→target mappings. `pending` = prioritized work queue. See docs/engine/full-port-roadmap.md.";
manifest.files = Object.fromEntries(Object.entries(files).sort(([a], [b]) => a.localeCompare(b)));
manifest.meta = {
	...(manifest.meta ?? {}),
	oracleFiles: Object.keys(files).length,
	oracleLoc: totalLoc,
	ledgerGenerated: new Date().toISOString().slice(0, 10),
};

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

const tally = {};
const locByStatus = {};
for (const rec of Object.values(files)) {
	tally[rec.status] = (tally[rec.status] ?? 0) + 1;
	locByStatus[rec.status] = (locByStatus[rec.status] ?? 0) + rec.loc;
}
console.log(
	`ledger: ${Object.keys(files).length} files, ${totalLoc} LOC (${preserved} preserved, ${seeded} auto-seeded partial)`,
);
console.log("status:", JSON.stringify(tally));
console.log("LOC by status:", JSON.stringify(locByStatus));
const kinds = {};
for (const rec of Object.values(files)) kinds[rec.kind] = (kinds[rec.kind] ?? 0) + 1;
console.log("kinds:", JSON.stringify(kinds));

if (DRY) {
	console.log("--dry: manifest not written");
} else {
	saveManifest(manifest);
	console.log(`wrote ${relative(ROOT, MANIFEST)} (+ unverified/done splits)`);
}
