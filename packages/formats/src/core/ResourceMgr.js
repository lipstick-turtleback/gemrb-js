// GemRB port metadata (generated)
// Upstream: core/ActorMgr.h core/AnimationMgr.h core/EffectMgr.h (+5 in file index)
// Purpose: Resource-loader contracts for the manager singletons; concrete decode lives in the engine's own importer plugins…
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of the GemRB resource-loader contracts (round 318, wave 1):
// core/{ItemMgr,SpellMgr,StoreMgr,EffectMgr,ActorMgr,AnimationMgr,WorldMapMgr}.h
// + ItemMgr.cpp.
// SPDX-License-Identifier: GPL-2.0-or-later
//
// These are abstract loader interfaces (Plugin/ImporterBase subclasses). The
// concrete decode paths are the importer plugins in this same package
// (`packages/engine/src/plugins/*`), one GemRB module each; these base classes
// express the loader contract the engine's resource layer fulfills. Abstract
// methods throw until a concrete importer overrides them. ItemMgr is the only
// one with data members (the tooltip/itemexcl/itemdial AutoTables,
// ItemMgr.cpp:14–19).

/** ImporterBase / Plugin base (Plugin.h) — the loader root. */
export class ImporterBase {
	constructor(services = {}) {
		this.services = services;
	}
}

/** ItemMgr (ItemMgr.h:27) — loader for Item objects. */
export class ItemMgr extends ImporterBase {
	constructor(services = {}) {
		super(services);
		const loadTable = services.loadTable ?? (() => null);
		this.tooltipTable = loadTable("tooltip", true); // tooltips (duh)
		this.exclusionTable = loadTable("itemexcl", true); // mutually-exclusive items
		this.dialogTable = loadTable("itemdial", true); // conversables (Lilarcor)
	}
	getItem() {
		throw new Error("ItemMgr.getItem is abstract — a concrete importer must override it");
	}
}

/** SpellMgr (SpellMgr.h) — loader for Spell objects. */
export class SpellMgr extends ImporterBase {
	open() {
		throw new Error("SpellMgr.open is abstract — a concrete importer must override it");
	}
	getSpell() {
		throw new Error("SpellMgr.getSpell is abstract — a concrete importer must override it");
	}
}

/** StoreMgr (StoreMgr.h) — loader for Store objects. */
export class StoreMgr extends ImporterBase {
	open() {
		throw new Error("StoreMgr.open is abstract — a concrete importer must override it");
	}
	getStore() {
		throw new Error("StoreMgr.getStore is abstract — a concrete importer must override it");
	}
	putStore() {
		throw new Error("StoreMgr.putStore is abstract — a concrete importer must override it");
	}
}

/** EffectMgr (EffectMgr.h) — loader for Effect objects (V1 / V2.0). */
export class EffectMgr extends ImporterBase {
	open() {
		throw new Error("EffectMgr.open is abstract — a concrete importer must override it");
	}
	getEffect() {
		throw new Error("EffectMgr.getEffect is abstract — a concrete importer must override it");
	}
	getEffectV1() {
		throw new Error("EffectMgr.getEffectV1 is abstract — a concrete importer must override it");
	}
	getEffectV20() {
		throw new Error("EffectMgr.getEffectV20 is abstract — a concrete importer must override it");
	}
	putEffectV2() {
		throw new Error("EffectMgr.putEffectV2 is abstract — a concrete importer must override it");
	}
}

/** ActorMgr (ActorMgr.h) — loader for Actor (CRE) objects. */
export class ActorMgr extends ImporterBase {
	getActor() {
		throw new Error("ActorMgr.getActor is abstract — a concrete importer must override it");
	}
	findSpellType() {
		throw new Error("ActorMgr.findSpellType is abstract — a concrete importer must override it");
	}
	getStoredFileSize() {
		throw new Error(
			"ActorMgr.getStoredFileSize is abstract — a concrete importer must override it",
		);
	}
	putActor() {
		throw new Error("ActorMgr.putActor is abstract — a concrete importer must override it");
	}
}

/** AnimationMgr (AnimationMgr.h) — loader for BAM animation factories. */
export class AnimationMgr extends ImporterBase {
	getCycleSize() {
		throw new Error("AnimationMgr.getCycleSize is abstract — a concrete importer must override it");
	}
	getAnimationFactory() {
		throw new Error(
			"AnimationMgr.getAnimationFactory is abstract — a concrete importer must override it",
		);
	}
	getPalette() {
		throw new Error("AnimationMgr.getPalette is abstract — a concrete importer must override it");
	}
	getCycleCount() {
		throw new Error(
			"AnimationMgr.getCycleCount is abstract — a concrete importer must override it",
		);
	}
}

/** WorldMapMgr (WorldMapMgr.h) — loader for WorldMap (WMP) arrays. */
export class WorldMapMgr extends ImporterBase {
	open() {
		throw new Error("WorldMapMgr.open is abstract — a concrete importer must override it");
	}
	getWorldMapArray() {
		throw new Error(
			"WorldMapMgr.getWorldMapArray is abstract — a concrete importer must override it",
		);
	}
	getStoredFileSize() {
		throw new Error(
			"WorldMapMgr.getStoredFileSize is abstract — a concrete importer must override it",
		);
	}
	putWorldMap() {
		throw new Error("WorldMapMgr.putWorldMap is abstract — a concrete importer must override it");
	}
}
