// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/ResourceManager.cpp core/ResourceManager.h
// Purpose: ResourceManager implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { typeExt } from "./ResourceSource.js";
import { DirectoryIterator } from "./System/VFS.js";
// SPDX-License-Identifier: GPL-2.0-or-later

// NOTE (r1629, w7 V6, rule 11): the former parseWfx/WFX_SIZE/WFX_FLAGS decoder was
// removed — the oracle only maps IE_WFX_CLASS_ID → "wfx" as an extension
// (ResourceManager.cpp:59) and has NO WFX reader anywhere; a home-grown decoder
// in the engine had no consumer. WFX files are simply never opened, as upstream.

// --- ResourceManager (ResourceManager.cpp:72–229) — the GameData search path -------------------
// GemRB resolves every resource by walking `searchPath` in order (Interface.cpp:255–357 builds it)
// and reading the first hit synchronously. No prefetch, no async: a resource is read when asked.

export const RM_REPLACE_SAME_SOURCE = 1; // ResourceManager.h:22
export const RM_USE_EMPTY_SOURCE = 2; // ResourceManager.h:23
export const RM_SILENT = 4; // ResourceManager.h:24

export class ResourceManager {
	/** @param {{log?: (level:string, owner:string, msg:string)=>void}} [opts] */
	constructor(opts = {}) {
		/** @type {import("./ResourceSource.js").ResourceSource[]} */
		this.searchPath = [];
		this.log = opts.log ?? null;
	}

	/**
	 * AddSource (ResourceManager.cpp:72–100). `createSource` is the plugin factory
	 * (MakePluginHolder<ResourceSource>(type)); `isPlainDirectory` marks PLUGIN_RESOURCE_DIRECTORY.
	 */
	addSource(path, description, createSource, flags = 0, isPlainDirectory = false) {
		const source = createSource();
		if (!source.open(path, description)) {
			if (!(flags & RM_SILENT))
				this.log?.("WARNING", "ResourceManager", `Invalid path given: ${path} (${description})`);
			return false;
		}
		// skip empty folders?
		if (isPlainDirectory && !(flags & RM_USE_EMPTY_SOURCE)) {
			// ResourceManager.cpp:86–92: `DirectoryIterator it(path); if (!++it)`. The
			// constructor's Rewind() already advances to the FIRST entry (VFS.cpp:764–775),
			// so the extra `++` asks for a SECOND one: upstream therefore refuses a directory
			// holding 0 or 1 entries. A quirk of the iterator, not of readdir's dot entries —
			// the old comment here justified the wrong law (w9-SERVICES-2, corrected r1639).
			if (!new DirectoryIterator(path).next().valid()) {
				if (!(flags & RM_SILENT))
					this.log?.(
						"WARNING",
						"ResourceManager",
						`Empty directory given: ${path} (${description})`,
					);
				return false;
			}
		}
		if (flags & RM_REPLACE_SAME_SOURCE) {
			const i = this.searchPath.findIndex((s) => s.getDescription() === description);
			if (i !== -1) this.searchPath[i] = source;
		} else {
			this.searchPath.push(source);
		}
		return true;
	}

	/** AddPathToSource (ResourceManager.cpp:102–112). */
	addPathToSource(path, description) {
		this.searchPath.find((s) => s.getDescription() === description)?.mergeBifsFromPath(path);
	}

	/**
	 * Exists (ResourceManager.cpp:120–164). Upstream has two overloads and they report
	 * differently, so the port keeps both arms apart: the SClass_ID one names the single
	 * extension (`'x.bcs' not found...`, :138–142) while the TypeID* one lists every file it
	 * would have tried through PrintPossibleFiles (`Couldn't find 'x'... Tried x.bcs x.bs `,
	 * :112–118 + :157–162). The merged port logged the array arm as `'x.'` with no candidate
	 * list, which hid what it had looked for (w9-SERVICES-1 / wave-7 #10).
	 */
	exists(resRef, type, silent = false) {
		if (!resRef) return false;
		const isTypeId = Array.isArray(type);
		const types = isTypeId ? type : [type];
		for (const t of types)
			for (const src of this.searchPath) if (src.hasResource(resRef, t)) return true;
		if (!silent) {
			if (isTypeId) {
				const tried = types.map((t) => `${resRef}.${t.getExt()}`).join(" ");
				this.log?.("WARNING", "ResourceManager", `Couldn't find '${resRef}'... Tried ${tried}`);
			} else {
				this.log?.("WARNING", "ResourceManager", `'${resRef}.${typeExt(type)}' not found...`);
			}
		}
		return false;
	}

	/** Port addition (READAHEAD-1): a hint that this resource will be read soon; it is found as GetResourceStream does. */
	willNeed(resRef, type) {
		const source = this.searchPath.find((src) => src.hasResource(resRef, type));
		return source?.willNeed?.(resRef, type) ?? null;
	}

	/** GetResourceStream (ResourceManager.cpp:166–183). */
	getResourceStream(resRef, type, silent = false) {
		if (!resRef) return null;
		for (const src of this.searchPath) {
			const ds = src.getResource(resRef, type);
			if (ds) {
				if (!silent)
					this.log?.(
						"MESSAGE",
						"ResourceManager",
						`Found '${resRef}.${typeExt(type)}' in '${src.getDescription()}'.`,
					);
				return ds;
			}
		}
		if (!silent)
			this.log?.("ERROR", "ResourceManager", `Couldn't find '${resRef}.${typeExt(type)}'.`);
		return null;
	}

	/**
	 * GetResource (ResourceManager.cpp:185–229) — try each ResourceDesc of the TypeID (the
	 * preferred key type first) across the search path; Create() the first stream that parses.
	 * @param {import("./ResourceDesc.js").ResourceDesc[]} types PluginMgr::GetResourceDesc(type)
	 */
	getResource(resRef, types, silent = false, preferredType = 0) {
		if (!resRef) return null;
		if (!silent) this.log?.("MESSAGE", "ResourceManager", `Searching for '${resRef}'...`); // ResourceManager.cpp:189
		let types2 = types;
		if (preferredType) {
			types2 = [];
			for (const rd of types) {
				if (rd.getKeyType() === preferredType) types2.unshift(rd);
				else types2.push(rd);
			}
		}
		for (const type2 of types2) {
			for (const src of this.searchPath) {
				const str = src.getResource(resRef, type2);
				if (!str) continue;
				const res = type2.create(str);
				if (!res) continue;
				if (!silent)
					this.log?.(
						"MESSAGE",
						"ResourceManager",
						`Found '${resRef}.${type2.getExt()}' in '${src.getDescription()}'.`,
					);
				return res;
			}
		}
		if (!silent) {
			const tried = types.map((t) => `${resRef}.${t.getExt()}`).join(" ");
			this.log?.("WARNING", "ResourceManager", `Couldn't find '${resRef}'... Tried ${tried}`);
		}
		return null;
	}
}
