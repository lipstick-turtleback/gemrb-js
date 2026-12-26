// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/ResourceDesc.cpp core/ResourceDesc.h
// Purpose: ResourceDesc implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/ResourceDesc.h + ResourceDesc.cpp
// (round 377, wave 8).
//
// Describes one plugin resource type: its TypeID, the file extension, the
// IE key/biff type word, and a factory function that builds the resource from
// a DataStream. The getters are bare field reads; Create dispatches to the
// stored function. The private `create` field is `_create` here so it does not
// collide with the camelCased Create() method.

/** ResourceDesc (ResourceDesc.h:24–45). */
export class ResourceDesc {
	/** @param type TypeID @param create (DataStream)=>Resource @param ext string @param keyType ieWord */
	constructor(type, create, ext, keyType = 0) {
		this.type = type; // ResourceDesc.h:27
		this.ext = ext; // ResourceDesc.h:28 (path_t)
		this.keyType = keyType; // ResourceDesc.h:29 (ieWord)
		this._create = create; // ResourceDesc.h:30 (CreateFunc)
	}

	/** GetExt (ResourceDesc.cpp:14–17). */
	getExt() {
		return this.ext;
	}

	/** GetType (ResourceDesc.cpp:19–22). */
	getType() {
		return this.type;
	}

	/** GetKeyType (ResourceDesc.cpp:24–27). */
	getKeyType() {
		return this.keyType;
	}

	/** Create (ResourceDesc.cpp:29–32) — build a resource from a stream. */
	create(stream) {
		return this._create(stream);
	}
}
