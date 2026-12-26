// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/SaveGame.h
// Purpose: SaveGame declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of the data shape + accessors of GemRB core/SaveGame.h
// (round 406, wave 8 — partial). A save-game slot: its directory, name,
// prefix, portrait count and save id, plus the formatted modification date.
//
// Stage: the data fields, inline getters, constructor and lazy resource accessors are ported.
//
// Deviations: the preview-bmp modification time + date formatting and the
// ResourceManager source registration are injected via services (the host
// owns the filesystem). Name is already a JS string (StringFromUtf8 collapse).

import { TypeID } from "@gemrb-js/formats/core/TypeID.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";

/** SaveGame (SaveGame.h:19–72). */
export class SaveGame {
	static ID = new TypeID("SaveGame"); // SaveGameIterator.cpp:39

	constructor(path, name, prefix, slotname, pCount, saveID, services = {}) {
		this.services = services;
		this.Path = path; // SaveGame.h:62
		this.Prefix = prefix; // SaveGame.h:64
		this.SlotName = slotname; // SaveGame.h:67
		this.PortraitCount = pCount; // SaveGame.h:68
		this.SaveID = saveID; // SaveGame.h:69
		this.Name = name; // SaveGameIterator.cpp:128 (StringFromUtf8)
		this.GameDate = ""; // SaveGame.h:66 (mutable, lazy)
		this.manager = services.manager ?? null; // SaveGame.h:70
		// SaveGameIterator.cpp:119–126 — date from the preview bmp mtime.
		this.Date = services.getSaveDate?.(path, prefix) ?? "n/a";
		// SaveGameIterator.cpp:127 — manager.AddSource(Path, name, DIRECTORY).
		this.manager?.addSource?.(path, name);
	}

	/** GetPortraitCount (SaveGame.h:26–29). */
	getPortraitCount() {
		return this.PortraitCount;
	}

	/** GetSaveID (SaveGame.h:30–33). */
	getSaveID() {
		return this.SaveID;
	}

	/** GetName (SaveGame.h:34–37). */
	getName() {
		return this.Name;
	}

	/** GetPrefix (SaveGame.h:38–41). */
	getPrefix() {
		return this.Prefix;
	}

	/** GetPath (SaveGame.h:42–45). */
	getPath() {
		return this.Path;
	}

	/** GetDate (SaveGame.h:46–49). */
	getDate() {
		return this.Date;
	}

	/** GetSlotName (SaveGame.h:51–54). */
	getSlotName() {
		return this.SlotName;
	}

	/** GetGameDate (SaveGameIterator.cpp:167–172) — lazy parse of the GAM. */
	getGameDate() {
		if (this.GameDate === "") {
			this.GameDate = this.services.parseGameDate?.(this.getGame()) ?? "";
		}
		return this.GameDate;
	}

	/** Port addition (SAVECHAPTER-1): the chapter of this save, null when unknown; read once. */
	getChapter() {
		if (this.chapter === undefined)
			this.chapter = this.services.parseChapter?.(this.getGame()) ?? null;
		return this.chapter;
	}

	/** GetPortrait (SaveGameIterator.cpp:131–141). */
	getPortrait(index) {
		if (index > this.PortraitCount) return null;
		const nPath = `PORTRT${index}`;
		const im = this.manager?.getResourceHolder?.(nPath, true);
		return im?.getSprite2D?.() ?? null;
	}

	/** GetPreview (SaveGameIterator.cpp:144–151). */
	getPreview() {
		const im = this.manager?.getResourceHolder?.(this.Prefix, true);
		return im?.getSprite2D?.() ?? null;
	}

	/** GetGame (SaveGameIterator.cpp:152–155). */
	getGame() {
		return this.manager?.getResourceStream?.(this.Prefix, SClassID.IE_GAM_CLASS_ID, true) ?? null;
	}

	/** GetWmap (SaveGameIterator.cpp:157–160) — WorldMapName injected. */
	getWmap(idx) {
		const name = this.services.worldMapName?.[idx];
		return this.manager?.getResourceStream?.(name, SClassID.IE_WMP_CLASS_ID, true) ?? null;
	}

	/** GetSave (SaveGameIterator.cpp:162–165). */
	getSave() {
		return this.manager?.getResourceStream?.(this.Prefix, SClassID.IE_SAV_CLASS_ID, true) ?? null;
	}
}
