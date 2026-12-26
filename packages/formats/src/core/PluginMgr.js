// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/PluginMgr.cpp core/PluginMgr.h
// Purpose: PluginMgr implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/PluginMgr.h + PluginMgr.cpp (round 389,
// wave 8). The singleton registry of plugins, resource descriptors, drivers
// and lifecycle hooks. Plugins/drivers are keyed factory functions; resources
// are ResourceDesc lists keyed by TypeID.
//
// Deviations: the C++ std::map ordering matters only for GetDriver's fallback
// (map.begin() = the lexicographically-first driver name), reproduced here by
// sorting the keys. The MakePluginHolder/GetImporter template helpers collapse
// to getPlugin calls in JS (no static_pointer_cast). PluginHolder is GC.

import { LogLevel } from "./Logging/Logger.js";
import { log as Log } from "./Logging/Logging.js";
import { ResourceDesc } from "./ResourceDesc.js";

/** PluginMgr (PluginMgr.h:39). */
export class PluginMgr {
	constructor() {
		this.plugins = new Map(); // PluginMgr.h:30 (SClass_ID → PluginFunc)
		this.resources = new Map(); // PluginMgr.h:31 (TypeID → ResourceDesc[])
		this.initializerFunctions = []; // PluginMgr.h:32
		this.cleanupFunctions = []; // PluginMgr.h:33
		this.drivers = new Map(); // PluginMgr.h:35 (TypeID → name → PluginFunc)
		this.libs = new Set(); // PluginMgr.h:36
	}

	/** Get (PluginMgr.cpp:9–13) — the process singleton. */
	static Get() {
		return instance;
	}

	/** GetPluginCount (PluginMgr.h:63). */
	getPluginCount() {
		return this.plugins.size;
	}

	/** IsAvailable (PluginMgr.cpp:15–18). */
	isAvailable(plugintype) {
		return this.plugins.has(plugintype);
	}

	/** GetPlugin (PluginMgr.cpp:20–26). */
	getPlugin(plugintype) {
		return this.plugins.has(plugintype) ? this.plugins.get(plugintype)() : null;
	}

	/** GetLibs (PluginMgr.h:66). */
	getLibs() {
		return this.libs;
	}

	/** RegisterPlugin (PluginMgr.cpp:33–39) — false on duplicate. */
	registerPlugin(id, create) {
		if (this.plugins.has(id)) {
			// PluginLoader.cpp:128–129 — the loader logs the failed Register
			Log(LogLevel.WARNING, "PluginLoader", "Plugin Registration Failed! Perhaps a duplicate?");
			return false;
		}
		this.plugins.set(id, create);
		return true;
	}

	/** RegisterResource (PluginMgr.cpp:41–44). */
	registerResource(type, create, ext, keyType = 0) {
		if (!this.resources.has(type)) this.resources.set(type, []);
		this.resources.get(type).push(new ResourceDesc(type, create, ext, keyType));
	}

	/** GetResourceDesc (PluginMgr.cpp:28–31) — default-inserts an empty list. */
	getResourceDesc(type) {
		if (!this.resources.has(type)) this.resources.set(type, []);
		return this.resources.get(type);
	}

	/** RegisterInitializer (PluginMgr.cpp:46–49). */
	registerInitializer(func) {
		this.initializerFunctions.push(func);
	}

	/** RegisterCleanup (PluginMgr.cpp:51–54). */
	registerCleanup(func) {
		this.cleanupFunctions.push(func);
	}

	/** RunInitializers (PluginMgr.cpp:56–61). */
	runInitializers(config) {
		for (const func of this.initializerFunctions) func(config);
	}

	/** RunCleanup (PluginMgr.cpp:63–68). */
	runCleanup() {
		for (const func of this.cleanupFunctions) func();
	}

	/** RegisterDriver (PluginMgr.cpp:70–78) — false on duplicate name. */
	registerDriver(type, name, create) {
		if (!this.drivers.has(type)) this.drivers.set(type, new Map());
		const map = this.drivers.get(type);
		if (map.has(name)) return false;
		map.set(name, create);
		return true;
	}

	/** GetDriver (PluginMgr.cpp:80–90) — named, else the first driver. */
	getDriver(type, name) {
		const map = this.drivers.get(type);
		if (!map || map.size === 0) return null;
		if (map.has(name)) return map.get(name)();
		// std::map::begin() is the lexicographically-first key (PluginMgr.cpp:89).
		const first = [...map.keys()].sort()[0];
		return map.get(first)();
	}
}

const instance = new PluginMgr();
