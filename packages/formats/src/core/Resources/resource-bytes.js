// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: whole resources by name and type, over the search path of a `ResourceManager`. Every read is synchronous and on
// demand (ResourceManager::GetResourceStream, ResourceManager.cpp:166). `getBytes`, `getText` and `has` wrap the
// `*Sync` forms for callers that await.

import { mainLogger } from "../Logging/MainLogger.js";
import { GEM_STREAM_START, StreamError } from "../Streams/DataStream.js";
import { decryptIfEncrypted } from "../Streams/Encryption.js";

const WINDOWS_1252 = new TextDecoder("windows-1252", { fatal: false });
const IE_2DA = 0x3f4;
const IE_IDS = 0x3f0;

/** Strip an extension and upper-case (ResRef semantics). */
function normalize(resRefOrId) {
	const s = String(resRefOrId ?? "");
	const dot = s.lastIndexOf(".");
	return (dot > 0 ? s.slice(0, dot) : s).toUpperCase();
}

/** Byte-access facade over a ResourceManager. */
export class ResourceBytes {
	/** @param {ResourceManager} rm */
	constructor(rm, logger = mainLogger) {
		this.rm = rm;
		this.logger = logger;
	}

	/** @returns {Uint8Array|null} whole resource bytes, read now */
	getBytesSync(resRef, type) {
		const ref = normalize(resRef);
		if (!ref) return null;
		const stream = this.rm.getResourceStream(ref, type, true);
		if (!stream) {
			this.logger.debug("Resources", "miss {}:{}", ref, type);
			return null;
		}
		stream.seek(0, GEM_STREAM_START);
		const bytes = stream.read(stream.size);
		if (bytes === StreamError) return null;
		// DataStream::CheckEncrypted runs only in IDSImporter::Open (:15) / 2DAImporter::Open (:21).
		return type === IE_2DA || type === IE_IDS ? decryptIfEncrypted(bytes) : bytes;
	}

	/** Port addition (READAHEAD-1): a hint to the platform. A promise while the bytes are on their way, else null. */
	willNeed(resRef, type) {
		const ref = normalize(resRef);
		return ref ? this.rm.willNeed(ref, type) : null;
	}

	/** windows-1252 text ("" when missing). */
	getTextSync(resRef, type) {
		const bytes = this.getBytesSync(resRef, type);
		return bytes ? WINDOWS_1252.decode(bytes) : "";
	}

	hasSync(resRef, type) {
		return this.rm.exists(normalize(resRef), type, true);
	}

	async getBytes(resRef, type) {
		return this.getBytesSync(resRef, type);
	}

	async getText(resRef, type) {
		return this.getTextSync(resRef, type);
	}

	async has(resRef, type) {
		return this.hasSync(resRef, type);
	}

	/** The search path, highest priority first (diagnostics). */
	get sources() {
		return this.rm.searchPath;
	}
}
