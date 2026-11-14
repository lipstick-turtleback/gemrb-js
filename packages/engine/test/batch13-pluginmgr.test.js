// Batch 13 plugin registry (round 389): PluginMgr — the singleton registry of
// plugins, resource descriptors, drivers and lifecycle hooks. Pins plugin
// registration/duplicate rejection, resource descriptor lists, initializer/
// cleanup hooks, and driver lookup with the std::map lexicographic fallback.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { PluginMgr, ResourceDesc, SClassID, TypeID } from "../src/index.js";

test("PluginMgr.Get returns the process singleton (PluginMgr.cpp:9–13)", () => {
	assert.equal(PluginMgr.Get(), PluginMgr.Get());
	assert.ok(PluginMgr.Get() instanceof PluginMgr);
});

test("RegisterPlugin / IsAvailable / GetPlugin / count (PluginMgr.cpp:15–39)", () => {
	const m = new PluginMgr();
	const plugin = { name: "p" };
	assert.equal(m.isAvailable(SClassID.IE_BAM_CLASS_ID), false);
	assert.equal(
		m.registerPlugin(SClassID.IE_BAM_CLASS_ID, () => plugin),
		true,
	);
	assert.equal(m.isAvailable(SClassID.IE_BAM_CLASS_ID), true);
	assert.equal(m.getPlugin(SClassID.IE_BAM_CLASS_ID), plugin);
	assert.equal(m.getPluginCount(), 1);
	assert.equal(m.getPlugin(SClassID.IE_ITM_CLASS_ID), null, "unknown → null");
});

test("RegisterPlugin rejects duplicates (PluginMgr.cpp:35–37)", () => {
	const m = new PluginMgr();
	m.registerPlugin(SClassID.IE_BAM_CLASS_ID, () => ({}));
	assert.equal(
		m.registerPlugin(SClassID.IE_BAM_CLASS_ID, () => ({})),
		false,
	);
	assert.equal(m.getPluginCount(), 1);
});

test("RegisterResource / GetResourceDesc (PluginMgr.cpp:28–44)", () => {
	const m = new PluginMgr();
	const type = new TypeID("BAM");
	assert.deepEqual(m.getResourceDesc(type), [], "default empty list");
	m.registerResource(type, () => null, "bam", SClassID.IE_BAM_CLASS_ID);
	m.registerResource(type, () => null, "bam2");
	const descs = m.getResourceDesc(type);
	assert.equal(descs.length, 2);
	assert.ok(descs[0] instanceof ResourceDesc);
	assert.equal(descs[0].getExt(), "bam");
	assert.equal(descs[0].getKeyType(), SClassID.IE_BAM_CLASS_ID);
	assert.equal(descs[1].getKeyType(), 0, "default keyType");
});

test("Initializer / Cleanup hooks run in order (PluginMgr.cpp:46–68)", () => {
	const m = new PluginMgr();
	const calls = [];
	m.registerInitializer((cfg) => calls.push(["init", cfg]));
	m.registerCleanup(() => calls.push(["cleanup"]));
	m.runInitializers("config");
	m.runCleanup();
	assert.deepEqual(calls, [["init", "config"], ["cleanup"]]);
});

test("RegisterDriver / GetDriver by name (PluginMgr.cpp:70–88)", () => {
	const m = new PluginMgr();
	const type = new TypeID("Video");
	const drv = { name: "sdl" };
	assert.equal(
		m.registerDriver(type, "sdl", () => drv),
		true,
	);
	assert.equal(m.getDriver(type, "sdl"), drv);
	assert.equal(
		m.registerDriver(type, "sdl", () => ({})),
		false,
		"duplicate name",
	);
});

test("GetDriver falls back to the lexicographically-first driver (PluginMgr.cpp:89)", () => {
	const m = new PluginMgr();
	const type = new TypeID("Video");
	const alpha = { name: "alpha" };
	const zeta = { name: "zeta" };
	m.registerDriver(type, "zeta", () => zeta); // inserted first
	m.registerDriver(type, "alpha", () => alpha);
	assert.equal(m.getDriver(type, "missing"), alpha, "std::map::begin() = sorted first");
});

test("GetDriver with no drivers returns null (PluginMgr.cpp:83–85)", () => {
	const m = new PluginMgr();
	assert.equal(m.getDriver(new TypeID("None"), "x"), null);
});

test("GetLibs exposes the lib set (PluginMgr.h:66)", () => {
	const m = new PluginMgr();
	m.getLibs().add("plugin.so");
	assert.ok(m.getLibs().has("plugin.so"));
});
