// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/SrcMgr.cpp core/SrcMgr.h
// Purpose: SrcMgr implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/SrcMgr.h + SrcMgr.cpp (round 379, wave 8).
//
// SRC files are weighted string tables (used by PST). SrcVector parses one
// resource into {ref, weight} pairs; SrcMgr caches them by ResRef.
//
// Deviation: the upstream constructor reads the global gamedata resource
// stream; here the stream loader is injected via services.getResourceStream
// (the engine's platform-injection convention). RandomRef uses the global
// RAND, exactly upstream.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { RAND } from "@gemrb-js/formats/core/RNG.js";
import { StreamError } from "@gemrb-js/formats/core/Streams/DataStream.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";

/** SrcVector (SrcMgr.h:18–28). */
export class SrcVector {
	constructor(resource, services = {}) {
		this.key = resource; // SrcMgr.h:24
		this.strings = []; // SrcPair {ref, weight} (SrcMgr.h:19–22)
		this.totalWeight = 0; // SrcMgr.h:23
		// SrcMgr.cpp:28–31 — gamedata->GetResourceStream(resource, IE_SRC, true).
		const stream = services.getResourceStream?.(resource, SClassID.IE_SRC_CLASS_ID, true);
		if (!stream) return;
		let size = stream.readDword(); // SrcMgr.cpp:33
		if (size === StreamError) return; // SrcMgr.cpp:34
		// r1648 W10-SVC-5 / rule 21: upstream trusts the count (`strings.resize(size)`
		// throws bad_alloc on a corrupt file); a JS port must bound it, or a garbage
		// dword allocates and walks a multi-gigabyte array. Each entry is 8 bytes and
		// the count dword is already consumed, so the stream size is the real bound.
		const capacity = Math.max(0, Math.trunc((Number(stream.size) - 4) / 8));
		if (!Number.isFinite(size) || size > capacity) {
			Log(
				LogLevel.WARNING,
				"SrcMgr",
				"string list {} claims {} entries but the stream holds at most {} — truncating",
				resource,
				size,
				capacity,
			);
			size = capacity;
		}
		this.strings = new Array(size);
		// SrcMgr.cpp:39–43 — fills indices size-1 .. 0, so the array is
		// REVERSED relative to stream order (the first entry lands at the end).
		while (size--) {
			const ref = stream.readStrRef();
			const weight = stream.readDword();
			if (ref === StreamError || weight === StreamError) {
				Log(LogLevel.WARNING, "SrcMgr", "string list {} ends early at entry {}", resource, size);
				this.strings.length = size;
				break;
			}
			this.strings[size] = { ref, weight };
			this.totalWeight += weight;
		}
	}

	/** IsEmpty (SrcMgr.h:33). */
	isEmpty() {
		return this.strings.length === 0;
	}

	/** RandomRef (SrcMgr.cpp:49–63) — random weighted choice. */
	randomRef() {
		const choice = RAND(0, this.totalWeight - 1); // SrcMgr.cpp:51
		// :52 — uniform-weight fast path (every weight is 1).
		if (this.totalWeight === this.strings.length) return this.strings[choice].ref;
		let sum = 0;
		let weightedChoice = 0;
		for (const srcPair of this.strings) {
			// :57 — the break test runs BEFORE adding this pair's weight.
			if (choice <= sum) break;
			sum += srcPair.weight;
			weightedChoice++;
		}
		return this.strings[weightedChoice].ref; // SrcMgr.cpp:62
	}
}

/** SrcMgr (SrcMgr.h:36). */
export class SrcMgr {
	constructor(services = {}) {
		this.services = services;
		this.srcs = new Map(); // ResRefMap<SrcVector> — case-insensitive keys
	}

	/** GetSrc (SrcMgr.cpp:15–22) — cached lookup, construct on miss. */
	getSrc(resource) {
		const key = resource.toUpperCase();
		let vector = this.srcs.get(key);
		if (!vector) {
			vector = new SrcVector(resource, this.services);
			this.srcs.set(key, vector);
		}
		return vector;
	}
}
