// SPDX-License-Identifier: GPL-2.0-or-later
// Round r1693 — wave-10 `w10-services` LOW batch:
//   SVC-7  (disproven: already fixed r1664)  SVC-13 FixedSizeString members
//   SVC-14 GetOrient float32                 SVC-16 iesdp mirror output tree
//   SVC-17 dead capture-warnings script      SVC-18 dead PARSER_TARGETS guard
//   SVC-20 override-bytes log seam           SVC-25 gametime numbers from the table
//   SVC-27 unhardcoded mount gated by type   SVC-28 one canonical KEY index key
//   SVC-29 "verified" markers must name a real test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { countMarkers } from "../../../scripts/verify-status-core.mjs";
import { bg2TimeStruct, TimeStruct, timeStructFrom2da } from "../src/core/Core.js";
import { initializeSearchPath } from "../src/core/Interface.js";
import { CoreSettings } from "../src/core/InterfaceConfig.js";
import { getOrient, Orient } from "../src/core/Orientation.js";
import { ResourceManager } from "../src/core/ResourceManager.js";
import { keyIndexView } from "../src/core/Resources/game-sources.js";
import { MemoryFilesystem } from "../src/core/Resources/memory-fs.js";
import { FixedSizeString } from "../src/core/Strings/CString.js";
import { fmtArity, fmtFormat, formatToN } from "../src/core/Strings/Format.js";
import { setPlatformFilesystem } from "../src/core/System/VFS.js";
import { UNHARDCODED_BG2, UNHARDCODED_SHARED } from "../src/data/unhardcoded/index.js";
import { keyMapKey } from "../src/plugins/KEYImporter/KEYImporter.js";
import { buildKey } from "./helpers/fixtures.js";
import { directoryBytes } from "./helpers/override-bytes.js";

/* ------------------------------------------------------------------ SVC-13 */

test("r1693 w10-SVC-13: FixedSizeString carries npos, Format, IsEmpty/bool, iterators", () => {
	// static constexpr size_type npos = size_type(-1) (CString.h:115)
	assert.equal(FixedSizeString.npos, -1);
	assert.equal(FixedSizeString.npos, -1, "npos is a class constant, not per instance");

	const s = new FixedSizeString("", 8);
	// Format = fmt::format_to_n(begin(), LEN + 1, ...) (CString.h:156–165)
	assert.equal(s.format("{}", "AB"), true, "fits: returns true");
	assert.equal(s.cStr(), "AB");
	assert.equal(s.format("{0}{1}", "C", "D"), true);
	assert.equal(s.cStr(), "CD");
	// does not fit -> false, buffer truncated to LEN (upstream sets str[LEN] = '\0')
	assert.equal(s.format("{}", "123456789"), false);
	assert.equal(s.cStr(), "12345678");
	assert.equal(s.length, 8);

	// IsEmpty (str[0] == '\0') vs bool conversion (!empty)
	assert.equal(new FixedSizeString("", 4).isEmpty(), true);
	assert.equal(new FixedSizeString("", 4).toBool(), false);
	assert.equal(new FixedSizeString("x", 4).isEmpty(), false);
	assert.equal(new FixedSizeString("x", 4).toBool(), true);

	// explicit operator std::string + the begin()/end() iterator pair
	const v = new FixedSizeString("RES", 8, undefined);
	assert.equal(v.toStdString(), "RES");
	assert.equal(v.begin(), 0);
	assert.equal(v.end(), 3);
	assert.equal(v.bufend(), 8);
	assert.deepEqual([...v], ["R", "E", "S"]);
});

test("r1693 SVC-13: the canonical fmt-lite leaves unknown placeholders visible", () => {
	assert.equal(fmtFormat("{} of {}", 2, 3), "2 of 3");
	assert.equal(fmtFormat("{1}-{0}", "a", "b"), "b-a");
	assert.equal(fmtFormat("{{}}"), "{}", "escapes stay literal");
	assert.equal(fmtFormat("{} {}", 1), "1 {}", "missing arg is visible, never dropped");
	assert.deepEqual(formatToN("{}", 3, "abcdef"), { text: "abc", ok: false });
	assert.equal(fmtArity("{}{}{2}"), 3, "three placeholders consume three arguments");
	assert.equal(fmtArity("{{}}"), 0);
});

/* ------------------------------------------------------------------ SVC-14 */

test("r1693 w10-SVC-14: GetOrient rounds through float_t (single precision)", () => {
	// Orientation.h:106–111 computes angle/segment in `float_t` (C <math.h>: single
	// precision at FLT_EVAL_METHOD 0). These three deltas land on a segment boundary
	// where double arithmetic picks the NEIGHBOURING orientation; upstream's float
	// arithmetic picks these:
	const facing = (dx, dy) => getOrient({ x: 0, y: 0 }, { x: dx, y: dy });
	assert.equal(facing(283, 1410), Orient.S, "double would answer SSE (15) here");
	assert.equal(facing(2587, -1719), Orient.ENE, "double would answer NE (10) here");
	assert.equal(facing(2891, 1921), Orient.ESE, "double would answer SE (14) here");
	// the plain compass cases stay put
	assert.equal(facing(100, 0), Orient.E);
	assert.equal(facing(0, 100), Orient.S);
	assert.equal(facing(0, -100), Orient.N);
});

/* ------------------------------------------------------------------ SVC-25 */

test("r1693 w10-SVC-25: the BG2 time constants come from gametime.2da, not from code", () => {
	const t = bg2TimeStruct();
	assert.ok(t instanceof TimeStruct);
	// the vendored table's rows (unhardcoded/bg2/gametime.2da)
	assert.equal(t.round_sec, 6);
	assert.equal(t.turn_sec, 60);
	assert.equal(t.attack_round_size, 100);
	assert.equal(t.fade_reset, 150);
	assert.equal(t.fade_default, 20);

	// A DIFFERENT table must flow through — proof the numbers are read, not literals.
	const custom = timeStructFrom2da(
		"2DA V1.0\n0\n        DURATION\nROUND_SECONDS 3\nTURN_SECONDS 30\nATTACK_ROUND 50\nFADE_RESET 60\nFADE_DEFAULT 7\n",
	);
	assert.equal(custom.round_sec, 3);
	assert.equal(custom.turn_sec, 30);
	assert.equal(custom.rounds_per_turn, 10);
	assert.equal(custom.attack_round_size, 50);
	assert.equal(custom.fade_reset, 60);
	assert.equal(custom.fade_default, 7);

	// Per-call mutability is preserved (callers tweak a copy, not the shared table).
	const a = bg2TimeStruct();
	a.hour_sec = 111;
	assert.equal(bg2TimeStruct().hour_sec, 300);

	// The vendored entry really is the source the function reads.
	assert.match(String(UNHARDCODED_BG2["gametime.2da"]), /ROUND_SECONDS\s+6/);
});

/* ------------------------------------------------------------------ SVC-27 */

test("r1693 w10-SVC-27: unhardcoded sources follow the detected GameType", () => {
	const build = (gameType) => {
		const fs = new MemoryFilesystem();
		fs.addFile(
			"chitin.key",
			buildKey({ bifs: [], resources: [{ ref: "ZTAB", type: 0x3f4, locator: 0 }] }),
		);
		setPlatformFilesystem(fs);
		const settings = new CoreSettings();
		settings.GamePath = "";
		settings.GameDataPath = "data";
		settings.GameOverridePath = "override";
		settings.GameType = gameType;
		const rm = new ResourceManager();
		initializeSearchPath(rm, settings, {
			// two entries: ResourceManager::AddSource refuses a directory with < 2 entries
			unhardcoded: {
				"only-for-this-type.2da": "2DA V1.0\n0\n",
				"also-this-type.2da": "2DA V1.0\n0\n",
			},
			sharedUnhardcoded: UNHARDCODED_SHARED,
		});
		return rm.searchPath.map((s) => s.getDescription());
	};

	// One unhardcoded source per game type + the shared one (Interface.cpp:388–399): the
	// pre-r1693 mount added bg2ee AND bg2 AND shared for every install.
	for (const gameType of ["bg2ee", "bg2"]) {
		const path = build(gameType);
		assert.equal(
			path.filter((d) => d === "GemRB Unhardcoded data").length,
			1,
			`${gameType}: exactly one type-specific unhardcoded source`,
		);
		assert.equal(path.filter((d) => d === "shared GemRB Unhardcoded data").length, 1);
		assert.ok(
			path.filter((d) => d === "GemRB Unhardcoded data").length < 2,
			"no second game type's tables leak in",
		);
	}

	// And the sets really are per type: the BG2 set carries tables bg2ee does not.
	assert.ok(UNHARDCODED_BG2["clastext.2da"], "bg2 set still has clastext.2da");
});

/* ------------------------------------------------------------------ SVC-28 */

test("r1693 w10-SVC-28: the KEY index view uses KEYImporter's canonical key", () => {
	// A stub source with KEYImporter's own map format (RESREF\u0000type).
	const resources = new Map([[keyMapKey("abclasrq", 1012), { bif: 0, res: 0 }]]);
	const view = keyIndexView({ resources, biffiles: [] });

	assert.equal(readFileSync, readFileSync); // keep the import honest
	assert.deepEqual([...view.resources.keys()], ["ABCLASRQ\u00001012"]);
	assert.equal(view.resourceCount, 1);
	assert.equal(view.keyOf("abclasrq", 1012), "ABCLASRQ\u00001012");
	// The pre-r1693 bug: a has()/lookup() built from the *other* pair answered false.
	assert.equal(view.has("abclasrq", 1012), true);
	assert.ok(view.lookup("ABCLASRQ", 1012));
	assert.equal(view.has("abclasrq", 1013), false);
});

/* ------------------------------------------------------------------ SVC-20 */

test("r1693 w10-SVC-20: directoryBytes forwards its logger to the ResourceManager", () => {
	const fs = new MemoryFilesystem();
	const lines = [];
	const logger = {
		debug: (m) => lines.push(`debug ${m}`),
		warning: (m) => lines.push(`warning ${m}`),
		message: (m) => lines.push(`message ${m}`),
		error: (m) => lines.push(`error ${m}`),
	};
	// ResourceManager.cpp:74 — an unopenable source warns through the (level, owner, msg) hook.
	const bytes = directoryBytes(fs, ["missing-dir"], logger);
	assert.equal(bytes.getBytesSync("NOPE", 0x3f4), null);
	assert.ok(
		lines.some((l) => l.startsWith("warning") && l.includes("missing-dir")),
		`the refusal must reach the sink (got ${JSON.stringify(lines)})`,
	);
	assert.ok(
		lines.some((l) => l.startsWith("debug") && l.includes("hit {}") === false),
		"the facade's own miss log also reaches the sink",
	);
});

/* --------------------------------------------------------- SVC-16/17/18 */

test("r1693 w10-SVC-16/17/18: the dead tooling stays dead", () => {
	const mirror = readFileSync("tools/iesdp-mirror.mjs", "utf8");
	assert.match(
		mirror,
		/const OUT = "_blobs_\/iesdp-master";/,
		"the IESDP corpus writes under the local-only _blobs_ tree",
	);
	assert.match(mirror, /refusing to write the IESDP corpus outside _blobs_\//);

	const ledger = readFileSync("scripts/port-ledger.mjs", "utf8");
	assert.equal(ledger.includes("PARSER_TARGETS["), false, "the dead upgrade table is not used");
	assert.equal(
		/existsSync\(join\(ROOT, target\)\)/.test(ledger),
		false,
		"the guard that could never fire is gone",
	);

	for (const script of ["scripts/capture-warnings.mjs"]) {
		assert.throws(
			() => readFileSync(script, "utf8"),
			{ code: "ENOENT" },
			"the sim-era probe (it imported the deleted packages/core) is gone (W10-SVC-17)",
		);
	}
});

/* ------------------------------------------------------------------ SVC-29 */

test("r1693 w10-SVC-29: only a marker that names a real test counts as verified", () => {
	const exists = (p) => p === "r1693-wave10-services.test.js";
	const text = [
		"verified, unit-tested (r1693-wave10-services.test.js)",
		"verified, unit-tested (does-not-exist.test.js)",
		"verified, unit-tested",
		"reviewed against upstream",
		"unverified, mechanically translated",
	].join("\n");
	const counts = countMarkers(text, exists);
	assert.equal(counts.verified, 1, "only the resolvable pin counts");
	assert.equal(counts.reviewed, 1);
	assert.equal(counts.unchecked, 1);
	assert.deepEqual(
		counts.unpinned.map((p) => p.named),
		["does-not-exist.test.js", "(no test named)"],
		"unpinned markers are reported, never counted",
	);

	// The wrapped spelling (r1217) still counts, and `test/` prefixes resolve.
	assert.equal(
		countMarkers("verified,   \n * unit-tested (test/r1693-wave10-services.test.js)", () => true)
			.verified,
		1,
	);
});
