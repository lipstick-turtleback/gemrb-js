// SPDX-License-Identifier: GPL-2.0-or-later
// Conformance cases for docs/engine/mechanics/resources/resource-search.md: the dispatch
// table (ResourceManager.cpp:112–228), the AddSource flags (:72–100) and the plain-directory
// emptiness quirk (VFS.cpp:721–749). Each probe is an observable string, not a disk read.
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { LogLevel } from "../../../packages/engine/src/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	setMainLogLevel,
	toggleLogging,
} from "../../../packages/engine/src/core/Logging/Logging.js";
import { ResourceDesc } from "../../../packages/engine/src/core/ResourceDesc.js";
import {
	ResourceManager,
	RM_REPLACE_SAME_SOURCE,
	RM_SILENT,
	RM_USE_EMPTY_SOURCE,
} from "../../../packages/engine/src/core/ResourceManager.js";
import { ResourceSource, typeExt } from "../../../packages/engine/src/core/ResourceSource.js";
import { setPlatformFilesystem } from "../../../packages/engine/src/core/System/VFS.js";
import { SClassID } from "../../../packages/engine/src/includes/SClassID.js";

const BCS = SClassID.IE_BCS_CLASS_ID;
const BIO = SClassID.IE_BIO_CLASS_ID;

/** A source holding `{ "name.ext": payload }`; opening never fails, only decoding can. */
class FakeSource extends ResourceSource {
	constructor(description, files = {}) {
		super();
		this.description = description;
		this.files = files;
		this.hasProbes = [];
		this.getProbes = [];
		this.openResult = true;
		this.merged = [];
	}
	open(path) {
		this.path = path;
		return this.openResult;
	}
	mergeBifsFromPath(path) {
		this.merged.push(path);
	}
	/** Both upstream overloads collapse to one argument here (ResourceSource.h:26–29). */
	ext(type) {
		return typeof type === "number" ? typeExt(type) : type.getExt();
	}
	hasResource(name, type) {
		const ext = this.ext(type);
		this.hasProbes.push(`${this.description}.${ext}`);
		return Object.hasOwn(this.files, `${name}.${ext}`);
	}
	getResource(name, type) {
		const ext = this.ext(type);
		this.getProbes.push(`${this.description}.${ext}`);
		const key = `${name}.${ext}`;
		return Object.hasOwn(this.files, key) ? { ext, payload: this.files[key], name } : null;
	}
}

/** A descriptor whose factory rejects "bad", as a failed parse would. */
const desc = (keyType, ext) =>
	new ResourceDesc(0, (stream) => (stream.payload === "bad" ? null : stream.payload), ext, keyType);

function manager(...sources) {
	const lines = [];
	const rm = new ResourceManager({
		log: (level, owner, message) => lines.push(`${level} [${owner}] ${message}`),
	});
	rm.searchPath.push(...sources);
	return { rm, lines };
}

test("membership and streams stop at the first source (ResourceManager.cpp:112–183)", () => {
	const mod = new FakeSource("mod", { "x.bcs": "mod-script" });
	const key = new FakeSource("key", { "x.bcs": "key-script" });
	const { rm, lines } = manager(mod, key);

	assert.equal(rm.exists("x", BCS), true);
	assert.deepEqual(mod.hasProbes, ["mod.bcs"], "the first positive answer ends the walk");
	assert.deepEqual(key.hasProbes, [], "and no later source is asked");
	assert.equal(rm.exists("gone", BCS), false);
	assert.deepEqual(key.hasProbes, ["key.bcs"], "a miss visits every source, in order");

	assert.equal(rm.getResourceStream("x", BCS).payload, "mod-script", "earliest source wins");
	assert.deepEqual(key.getProbes, [], "a stream request stops at the first open");
	assert.equal(rm.getResourceStream("gone", BCS), null);
	assert.deepEqual(lines.slice(-3), [
		// the exists() miss above, then the stream pair
		"WARNING [ResourceManager] 'gone.bcs' not found...",
		"MESSAGE [ResourceManager] Found 'x.bcs' in 'mod'.",
		"ERROR [ResourceManager] Couldn't find 'gone.bcs'.",
		// nothing else: the empty name below must not log either
	]);
	// An empty name is refused before any source is consulted (ResourceManager.cpp:114).
	const probes = key.getProbes.length + key.hasProbes.length;
	assert.equal(rm.exists("", BCS), false);
	assert.equal(rm.getResourceStream("", BCS), null);
	assert.equal(rm.getResource("", [desc(1, "bcs")]), null);
	assert.equal(
		key.getProbes.length + key.hasProbes.length,
		probes,
		"the empty name never reaches a source",
	);
});

test("a rejected stream falls through to the next source, not the next descriptor (ResourceManager.cpp:185–229)", () => {
	const formats = [desc(1, "abc"), desc(2, "def")];
	// "bad" opens everywhere; only the second source decodes it.
	const mod = new FakeSource("mod", { "x.abc": "bad" });
	const key = new FakeSource("key", { "x.abc": "good" });
	const first = manager(mod, key);
	assert.equal(first.rm.getResource("x", formats), "good");
	assert.deepEqual([...mod.getProbes, ...key.getProbes], ["mod.abc", "key.abc"]);
	assert.deepEqual(mod.getProbes, ["mod.abc"], "the failing descriptor stays put");
	assert.deepEqual(key.getProbes, ["key.abc"], "the inner loop continues past the failure");

	// The next descriptor restarts at the FIRST source: 2 descriptors × 2 sources.
	const mod2 = new FakeSource("mod", { "x.abc": "bad", "x.def": "good" });
	const key2 = new FakeSource("key");
	const second = manager(mod2, key2);
	assert.equal(second.rm.getResource("x", formats), "good");
	assert.deepEqual(mod2.getProbes, ["mod.abc", "mod.def"]);
	assert.deepEqual(key2.getProbes, ["key.abc"], "abc is asked of both sources before def at all");
	// Nothing decodes: D × S probes, then false/null (§"Dispatch algorithm").
	const third = manager(new FakeSource("mod"), new FakeSource("key"));
	assert.equal(third.rm.getResource("x", formats), null);
	assert.equal(
		third.rm.getResource("x", formats, true),
		null,
		"silent mode changes the log, not the walk",
	);
});

test("the preferred type reorders descriptors and leaves the diagnostic alone (ResourceManager.cpp:194–229)", () => {
	const formats = [desc(1, "aaa"), desc(1, "bbb"), desc(3, "ccc")];
	const mod = new FakeSource("mod");
	const key = new FakeSource("key");
	const { rm, lines } = manager(mod, key);

	assert.equal(rm.getResource("x", formats), null, "preference 0 keeps registration order");
	assert.deepEqual(mod.getProbes, ["mod.aaa", "mod.bbb", "mod.ccc"]);

	// Each match is PREPENDED, so two matches of one key arrive in reverse order.
	mod.getProbes.length = 0;
	key.getProbes.length = 0;
	assert.equal(rm.getResource("x", formats, false, 1), null);
	assert.deepEqual(mod.getProbes, ["mod.bbb", "mod.aaa", "mod.ccc"]);
	assert.equal(
		lines.at(-1),
		"WARNING [ResourceManager] Couldn't find 'x'... Tried x.aaa x.bbb x.ccc",
		"the miss lists registration order, not the order actually probed",
	);
	// The same list is what the descriptor arm of Exists reports (ResourceManager.cpp:112–118).
	assert.equal(rm.exists("x", formats), false);
	assert.equal(
		lines.at(-1),
		"WARNING [ResourceManager] Couldn't find 'x'... Tried x.aaa x.bbb x.ccc",
	);
	// The single-class arm names the one extension it would have opened (:138–142).
	assert.equal(rm.exists("x", BCS), false);
	assert.equal(lines.at(-1), "WARNING [ResourceManager] 'x.bcs' not found...");
	assert.equal(rm.exists("x", BCS, true), false);
	assert.equal(
		lines.at(-1),
		"WARNING [ResourceManager] 'x.bcs' not found...",
		"silent suppresses nothing here",
	);
});

test("AddSource mounts by description; the flags gate replacement and logging (ResourceManager.cpp:72–100)", () => {
	const mod = new FakeSource("Mod paths");
	const { rm, lines } = manager(mod);
	const fresh = () => new FakeSource("Mod paths");

	assert.equal(rm.addSource("override", "Mod paths", fresh, RM_REPLACE_SAME_SOURCE), true);
	assert.equal(rm.searchPath.length, 1, "a replaced source keeps its slot");
	assert.equal(rm.searchPath[0].getDescription(), "Mod paths");
	assert.notEqual(rm.searchPath[0], mod, "the new instance took the index");
	// No equal description: the open succeeded, so true — and nothing was appended.
	assert.equal(rm.addSource("later", "Cache", fresh, RM_REPLACE_SAME_SOURCE), true);
	assert.equal(rm.searchPath.length, 1, "the replace flag never appends");

	const closed = new FakeSource("Closed");
	closed.openResult = false;
	assert.equal(
		rm.addSource("bad", "Closed", () => closed),
		false,
	);
	assert.equal(rm.searchPath.length, 1);
	assert.equal(lines.at(-1), "WARNING [ResourceManager] Invalid path given: bad (Closed)");
	assert.equal(
		rm.addSource("bad", "Closed", () => closed, RM_SILENT),
		false,
	);
	assert.equal(lines.length, 1, "RM_SILENT drops the warning, not the refusal");

	// AddPathToSource merges into the first exact description and stops (ResourceManager.cpp:102–110).
	const other = new FakeSource("Mod paths");
	rm.searchPath.push(other);
	rm.addPathToSource("lang/data", "Mod paths");
	assert.deepEqual(rm.searchPath[0].merged, ["lang/data"]);
	assert.deepEqual(other.merged ?? [], [], "only the first match is touched");
	rm.addPathToSource("lang/data", "absent");
	assert.deepEqual(rm.searchPath[0].merged, ["lang/data"], "a miss changes nothing");
});

/** Host filesystem with the named directories and files; no disk is touched. */
function fakeFilesystem(directories, files) {
	const dirs = new Set([""]);
	for (const dir of directories) {
		const parts = dir.split("/");
		for (let i = 1; i <= parts.length; i++) dirs.add(parts.slice(0, i).join("/"));
	}
	const strip = (path) => path.replace(/^\/+|\/+$/g, "");
	return {
		existsSync: (path) => dirs.has(strip(path)) || files.includes(strip(path)),
		isDirectorySync: (path) => dirs.has(strip(path)),
		listSync: (path) => {
			const parent = strip(path);
			const names = new Set();
			for (const entry of [...dirs, ...files]) {
				if (entry === parent || !entry.startsWith(parent === "" ? "" : `${parent}/`)) continue;
				const rest = entry.slice(parent === "" ? 0 : parent.length + 1);
				if (rest !== "" && !rest.includes("/")) names.add(rest);
			}
			return [...names];
		},
		makeDirectorySync: () => true,
	};
}

test("a plain directory holding one entry is refused, as zero would be (VFS.cpp:721–749, 764–775)", (t) => {
	t.after(() => setPlatformFilesystem(null));
	setPlatformFilesystem(
		fakeFilesystem(
			["Game", "Game/empty", "Game/one", "Game/two"],
			["Game/one/a.txt", "Game/two/a.txt", "Game/two/b.txt"],
		),
	);
	const lines = [];
	const rm = new ResourceManager({
		log: (level, owner, message) => lines.push(`${level} [${owner}] ${message}`),
	});
	const plain = () => new FakeSource("plain");

	// Rewind selects the first entry; AddSource's extra `++` asks for a SECOND one.
	assert.equal(rm.addSource("Game/one", "one", plain, 0, true), false);
	assert.equal(lines.at(-1), "WARNING [ResourceManager] Empty directory given: Game/one (one)");
	assert.equal(rm.addSource("Game/empty", "empty", plain, 0, true), false);
	assert.equal(rm.searchPath.length, 0, "a refused directory is never mounted");
	assert.equal(rm.addSource("Game/two", "two", plain, 0, true), true);
	assert.equal(rm.searchPath.length, 1);
	// Mask 0x02 bypasses the test entirely; a cached directory never runs it.
	assert.equal(rm.addSource("Game/empty", "empty2", plain, RM_USE_EMPTY_SOURCE, true), true);
	assert.equal(rm.addSource("Game/one", "one2", plain, 0, false), true);
	assert.equal(rm.searchPath.length, 3);
});

test("TypeExt: class to extension, with BIOGRAPHY_RES switching BIO (:21–70)", () => {
	assert.equal(typeExt(BCS), "bcs");
	assert.equal(typeExt(SClassID.IE_2DA_CLASS_ID), "2da");
	assert.equal(typeExt(BIO), "bio", "the default feature flag keeps BIO");
	assert.equal(typeExt(BIO, true), "res", "BIOGRAPHY_RES maps the biography to .res");
	assert.equal(typeExt(SClassID.IE_2DA_CLASS_ID, true), "2da", "the switch touches only BIO");

	const lines = [];
	toggleLogging(true);
	addLogWriter({
		writeLogMessage: (m) => lines.push(`${m.owner} ${m.message}`),
		flush() {},
	});
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		assert.equal(typeExt(0x7ffe), "", "an unknown class ID has no extension");
	} finally {
		setMainLogLevel(previous);
	}
	assert.match(lines.join("\n"), /No extension associated to class ID: 32766/);
});

after(() => setPlatformFilesystem(null));
