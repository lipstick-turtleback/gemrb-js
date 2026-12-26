// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Factory.cpp core/Factory.h
// Purpose: Factory implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/Factory.h + Factory.cpp (round 377, wave 8).
//
// A flat registry of FactoryObjects. IsLoaded linear-scans for the first
// object whose SuperClassID matches the requested type AND whose resRef
// equals the requested name; ResRef equality is case-insensitive (the
// FixedSizeString<8, strnicmp> operator==), and an empty ResRef short-circuits
// to -1. GetFactoryObject is a bare index access (no bounds check upstream).

import { FactoryObject } from "@gemrb-js/formats/core/FactoryObject.js";

/** ResRef::IsEmpty — the first character is the null terminator. */
function isEmptyResRef(resRef) {
	return !resRef || resRef.charCodeAt(0) === 0;
}

/** Factory (Factory.h:18–33). */
export class Factory {
	constructor() {
		this.fobjects = []; // Factory.h:29 (std::vector<object_t> fobjects)
	}

	/** AddFactoryObject (Factory.cpp:9–12). */
	addFactoryObject(fobject) {
		this.fobjects.push(fobject);
	}

	/** IsLoaded (Factory.cpp:14–28) — index of the matching object, else -1. */
	isLoaded(resRef, type) {
		if (isEmptyResRef(resRef)) return -1; // Factory.cpp:16–18
		for (let i = 0; i < this.fobjects.length; i++) {
			const obj = this.fobjects[i];
			if (obj.SuperClassID === type) {
				// Factory.cpp:22 — ResRef operator== is case-insensitive.
				if ((obj.resRef ?? "").toUpperCase() === resRef.toUpperCase()) return i;
			}
		}
		return -1;
	}

	/** GetFactoryObject (Factory.cpp:30–33). */
	getFactoryObject(pos) {
		return this.fobjects[pos];
	}
}

export { FactoryObject };
