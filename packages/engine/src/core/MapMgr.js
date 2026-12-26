// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/MapMgr.h
// Purpose: MapMgr declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/MapMgr.h (round 378, wave 8).
//
// Abstract loader for Map objects (the ARE importer fulfills it). The
// day_or_night flag selects the area's day/night tileset variant.

import { ImporterBase } from "@gemrb-js/formats/core/ResourceMgr.js";

/** MapMgr (MapMgr.h:25–32). */
export class MapMgr extends ImporterBase {
	/** ChangeMap (MapMgr.h:27) — swap an loaded map's day/night variant. */
	changeMap(_map, _dayOrNight) {
		throw new Error("MapMgr.changeMap is abstract — a concrete importer must override it");
	}

	/** GetMap (MapMgr.h:28) — load an area by ResRef. */
	getMap(_resRef, _dayOrNight) {
		throw new Error("MapMgr.getMap is abstract — a concrete importer must override it");
	}

	/** GetStoredFileSize (MapMgr.h:30) — serialized area size. */
	getStoredFileSize(_map) {
		throw new Error("MapMgr.getStoredFileSize is abstract — a concrete importer must override it");
	}

	/** PutArea (MapMgr.h:31) — write an area to a stream. */
	putArea(_stream, _map) {
		throw new Error("MapMgr.putArea is abstract — a concrete importer must override it");
	}
}
