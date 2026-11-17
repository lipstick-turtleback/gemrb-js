import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { typeExt } from "../../engine/src/core/ResourceSource.js";
import { DirectorySource } from "../../engine/src/core/Resources/directory-source.js";
import { createGameSources } from "../../engine/src/core/Resources/game-sources.js";
import { MemoryFilesystem } from "../../engine/src/core/Resources/memory-fs.js";
import { extToType } from "../../engine/src/core/Resources/resource-types.js";
import { parse2da } from "../../engine/src/plugins/2DAImporter/2DAImporter.js";
// IDS decode moved to the engine plugin (core-mirror-gemrb); this resource test
// still exercises it, so reach across to the engine source (transitional).
import { parseIds } from "../../engine/src/plugins/IDSImporter/IDSImporter.js";

const DEMO = new URL("./fixtures/gemrb-demo/", import.meta.url);
const demoPath = (p) => path.join(DEMO.pathname, p);

/**
 * These tests run against the redistributed GemRB demo (GPL-2.0-or-later,
 * redistributable) — the only game data allowed in this repository.
 */

async function demoSources() {
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const fs = new NodeFilesystem(DEMO.pathname);
	return createGameSources(fs, { gamePath: DEMO.pathname });
}

test("demo chitin.key: BIFF-less with resources indexed", async () => {
	const { scheduler, key } = await demoSources();
	assert.ok(key, "chitin.key must be found");
	assert.equal(key.bifs.length, 0, "demo has no BIF archives");
	assert.ok(key.resourceCount > 100, `expected ~212 resources, got ${key.resourceCount}`);
	// The KEY'd-but-BIFF-less case must not throw and must miss cleanly.
	assert.equal(
		await scheduler.getBytes("AR0100", extToType("are")),
		await scheduler.getBytes("ar0100", extToType("are")),
	);
});

test("loose override files resolve through the scheduler", async () => {
	const { scheduler } = await demoSources();
	const are = await scheduler.getBytes("AR0100", extToType("are"));
	assert.ok(are && are.length > 0, "ar0100.are resolves (case-insensitively)");

	// dialog.tlk lives at the game root (GemRB loads the TLK directly from
	// the install path, not through the KEY) — verify direct open works.
	const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
	const file = await new NodeFilesystem(DEMO.pathname).open("DIALOG.TLK");
	assert.ok(file.size > 1000, "dialog.tlk opens case-insensitively from root");
	await file.close();
});

test("override directory wins over lower-priority sources", async () => {
	const { ResourceScheduler } = await import("../../engine/src/core/Resources/scheduler.js");
	const fs = new MemoryFilesystem()
		.addFile("override/script.bcs", "OVERRIDE")
		.addFile("data/script.bcs", "DATA");
	const scheduler = new ResourceScheduler();
	scheduler.addSource(new DirectorySource("Override", fs, "override"));
	scheduler.addSource(new DirectorySource("Data", fs, "data"));
	const bytes = await scheduler.getBytes("SCRIPT", extToType("bcs"));
	assert.equal(new TextDecoder().decode(bytes), "OVERRIDE");
});

test("mastarea.2da parses with row and field access", async () => {
	const { readFile } = await import("node:fs/promises");
	const text = new TextDecoder().decode(await readFile(demoPath("override/mastarea.2da")));
	const table = parse2da(text, "mastarea");
	assert.equal(table.version, "2DA V1.0", "demo tables use the V1.0 signature");
	assert.equal(table.defaultValue, "0", "second line holds the default-value marker");
	assert.ok(table.rowCount >= 1, "AR0100 is a master-area row");
	assert.ok(table.columns.includes("LABEL"), `columns: ${table.columns}`);
	const row = table.getRow("AR0100");
	assert.ok(row, "AR0100 row present");
	assert.equal(typeof table.getFieldInt("NOPE", "LABEL", -1), "number", "missing row falls back");
	assert.equal(table.getRowByIndex(0), row, "first data row by index matches AR0100");
});

test("action.ids and boolean.ids parse into symbol tables", async () => {
	const { readFile } = await import("node:fs/promises");
	const action = parseIds(
		new TextDecoder().decode(await readFile(demoPath("override/action.ids"))),
		"action",
	);
	assert.ok(action.size > 20, `action.ids should have many symbols, got ${action.size}`);
	const boolean = parseIds(
		new TextDecoder().decode(await readFile(demoPath("override/boolean.ids"))),
		"boolean",
	);
	assert.equal(typeof boolean.valueOf("TRUE"), "number");
	assert.ok(boolean.symbolOf(boolean.valueOf("TRUE")).startsWith("TRUE"));
});

test("extension <-> class ID round-trips match GemRB tables", () => {
	assert.equal(extToType("2da"), 0x03f4);
	assert.equal(extToType("bam"), 0x03e8);
	assert.equal(extToType("BIF"), 0x20000);
	assert.equal(typeExt(0x03f2), "are");
	assert.equal(typeExt(0x00060000), "tlk");
	assert.equal(typeExt(0x9999), ""); // ResourceManager.cpp:64–68 unknown class ID returns ""
});
