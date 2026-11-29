// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/ResourceManager.cpp core/ResourceManager.h
// Purpose: ResourceManager implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import {
	BinaryFormatError as WFXBinaryFormatError,
	UnsupportedFormatError as WFXUnsupportedFormatError,
} from "./errors.js";
import { typeExt } from "./ResourceSource.js";
// --- Phase 2 (core-mirror-gemrb): WFX decode (ResourceManager.cpp WFX reading) ---
// Moved from @grb/core formats/wfx.js. BinaryFormatError/UnsupportedFormatError from core.
import { DirectoryIterator } from "./System/VFS.js";
// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * WFX (wave playback variation) parser — "WFX V1.0", a fixed 0x108-byte header
 * controlling variation for the WAV with the same basename. Layout per IESDP
 * `file_formats/ie_formats/wfx_v1.txt`.
 */

export const WFX_SIZE = 0x108;

/** WFX flag bits (IESDP "Flags"). */
export const WFX_FLAGS = Object.freeze({
	CUTSCENE_VOLUME_REDUCTION: 0x01,
	CUSTOM_SR_CURVE_RADIUS: 0x02,
	RANDOM_FREQUENCY_VARIATION: 0x04,
	RANDOM_VOLUME_VARIATION: 0x08,
	NO_ENVIRONMENTAL_AUDIO: 0x10,
});

function readAscii(dv, offset, n) {
	let s = "";
	for (let i = 0; i < n; i++) s += String.fromCharCode(dv.getUint8(offset + i));
	return s;
}

/**
 * @param {Uint8Array|ArrayBuffer} input
 * @param {string} [name]
 */
export function parseWfx(input, name = "<memory>") {
	const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
	const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	if (dv.byteLength < WFX_SIZE) {
		throw new WFXBinaryFormatError(`WFX ${name}: truncated (${dv.byteLength}, need ${WFX_SIZE})`, {
			name,
		});
	}
	const signature = readAscii(dv, 0, 4);
	const version = readAscii(dv, 4, 4);
	if (signature !== "WFX " || version !== "V1.0") {
		throw new WFXUnsupportedFormatError(`WFX ${name}: bad signature "${signature}${version}"`, {
			name,
			signature,
			version,
		});
	}
	return {
		name,
		signature,
		version,
		srCurveRadius: dv.getUint32(8, true),
		flags: dv.getUint32(12, true),
		randomFrequencyVariation: dv.getUint32(16, true),
		randomVolumeVariation: dv.getUint32(20, true),
	};
}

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
	 * AddSource (ResourceManager.cpp:72–102). `createSource` is the plugin factory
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
			// upstream `if (!++it)` steps past readdir's "." entry; listSync has no dot entries,
			// so an empty directory is one with no first entry
			if (!new DirectoryIterator(path).valid()) {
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

	/** AddPathToSource (ResourceManager.cpp:104–112). */
	addPathToSource(path, description) {
		this.searchPath.find((s) => s.getDescription() === description)?.mergeBifsFromPath(path);
	}

	/** Exists (ResourceManager.cpp:120–163) — type is SClass_ID or a ResourceDesc list. */
	exists(resRef, type, silent = false) {
		if (!resRef) return false;
		const types = Array.isArray(type) ? type : [type];
		for (const t of types)
			for (const src of this.searchPath) if (src.hasResource(resRef, t)) return true;
		if (!silent)
			this.log?.(
				"WARNING",
				"ResourceManager",
				`'${resRef}.${Array.isArray(type) ? "" : typeExt(type)}' not found...`,
			);
		return false;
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
