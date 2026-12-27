// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/ResourceSource.h
// Purpose: ResourceSource declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/ResourceSource.h (round 381, wave 8) plus the
// TypeExt table from core/ResourceManager.cpp:17–70.
//
// ResourceSource is the abstract archive/source plugin (KEY/BIF/ directory
// sources fulfill it). HasResource/GetResource each have two C++ overloads
// (SClass_ID vs ResourceDesc); JS collapses them to one method whose `type`
// argument may be either. TypeExt maps a class ID to its file extension.
//
// Deviation: TypeExt's IE_BIO_CLASS_ID entry reads core->HasFeature(BIOGRAPHY_RES)
// upstream; here that feature flag is injected as the hasBiographyRes boolean.

import { SClassID } from "../includes/SClassID.js";
import { LogLevel } from "./Logging/Logger.js";
import { log as Log } from "./Logging/Logging.js";
import { Plugin } from "./Plugin.js";

/**
 * TypeExt (ResourceManager.cpp:17–70) — class ID → file extension, the ONE table.
 *
 * Upstream has exactly this map; the port keeps it module-level (built once) and derives
 * every other extension table from it, so a missing row cannot silently desynchronise two
 * lists (r1683 W10-SVC-8: the reverse table in `Resources/resource-types.js` had no `chr`,
 * so `extToType("chr")` returned undefined and every CHR lookup logged "unknown type").
 * The BIOGRAPHY_RES row (ResourceManager.cpp:61) is the `bio` default; `typeExt` swaps it
 * for `res` on that feature.
 */
export const EXTENSIONS_BY_TYPE = new Map([
	[SClassID.IE_2DA_CLASS_ID, "2da"],
	[SClassID.IE_ACM_CLASS_ID, "acm"],
	[SClassID.IE_ARE_CLASS_ID, "are"],
	[SClassID.IE_BAM_CLASS_ID, "bam"],
	[SClassID.IE_BCS_CLASS_ID, "bcs"],
	[SClassID.IE_BS_CLASS_ID, "bs"],
	[SClassID.IE_BIF_CLASS_ID, "bif"],
	[SClassID.IE_BMP_CLASS_ID, "bmp"],
	[SClassID.IE_PNG_CLASS_ID, "png"],
	[SClassID.IE_CHR_CLASS_ID, "chr"],
	[SClassID.IE_CHU_CLASS_ID, "chu"],
	[SClassID.IE_CRE_CLASS_ID, "cre"],
	[SClassID.IE_DLG_CLASS_ID, "dlg"],
	[SClassID.IE_EFF_CLASS_ID, "eff"],
	[SClassID.IE_GAM_CLASS_ID, "gam"],
	[SClassID.IE_IDS_CLASS_ID, "ids"],
	[SClassID.IE_INI_CLASS_ID, "ini"],
	[SClassID.IE_ITM_CLASS_ID, "itm"],
	[SClassID.IE_MOS_CLASS_ID, "mos"],
	[SClassID.IE_MUS_CLASS_ID, "mus"],
	[SClassID.IE_MVE_CLASS_ID, "mve"],
	[SClassID.IE_OGG_CLASS_ID, "ogg"],
	[SClassID.IE_PLT_CLASS_ID, "plt"],
	[SClassID.IE_PRO_CLASS_ID, "pro"],
	[SClassID.IE_PVRZ_CLASS_ID, "pvrz"],
	[SClassID.IE_SAV_CLASS_ID, "sav"],
	[SClassID.IE_SPL_CLASS_ID, "spl"],
	[SClassID.IE_SRC_CLASS_ID, "src"],
	[SClassID.IE_STO_CLASS_ID, "sto"],
	[SClassID.IE_TIS_CLASS_ID, "tis"],
	[SClassID.IE_TLK_CLASS_ID, "tlk"],
	[SClassID.IE_TOH_CLASS_ID, "toh"],
	[SClassID.IE_TOT_CLASS_ID, "tot"],
	[SClassID.IE_TTF_CLASS_ID, "ttf"],
	[SClassID.IE_VAR_CLASS_ID, "var"],
	[SClassID.IE_VEF_CLASS_ID, "vef"],
	[SClassID.IE_VVC_CLASS_ID, "vvc"],
	[SClassID.IE_WAV_CLASS_ID, "wav"],
	// Port addition (rule 25; ADDON-1): upstream looks for films by its own path only; those of an expansion are found as any resource.
	[SClassID.IE_WBM_CLASS_ID, "wbm"],
	[SClassID.IE_WED_CLASS_ID, "wed"],
	[SClassID.IE_WFX_CLASS_ID, "wfx"],
	[SClassID.IE_WMP_CLASS_ID, "wmp"],
	[SClassID.IE_BIO_CLASS_ID, "bio"],
]);

/** TypeExt (ResourceManager.cpp:17–70) — class ID → file extension. */
export function typeExt(type, hasBiographyRes = false) {
	// ResourceManager.cpp:61 — BIOGRAPHY_RES selects res vs bio.
	if (hasBiographyRes && type === SClassID.IE_BIO_CLASS_ID) return "res";
	// ResourceManager.cpp:64–68 — unknown class ID logs ERROR and returns "".
	const ext = EXTENSIONS_BY_TYPE.get(type);
	if (ext === undefined) {
		Log(LogLevel.ERROR, "Interface", "No extension associated to class ID: {}", type); // ResourceManager.cpp:66
		return "";
	}
	return ext;
}

/** ResourceSource (ResourceSource.h:22–34). */
export class ResourceSource extends Plugin {
	constructor() {
		super();
		this.description = ""; // ResourceSource.h:33
	}

	/** Open (ResourceSource.h:24). */
	open(_filename, _description) {
		throw new Error("ResourceSource.open is abstract — a concrete source must override it");
	}

	/** MergeBifsFromPath (ResourceSource.h:25) — default no-op. */
	mergeBifsFromPath(_path) {}

	/** HasResource (ResourceSource.h:26–27) — type is SClass_ID or ResourceDesc. */
	hasResource(_resname, _type) {
		throw new Error("ResourceSource.hasResource is abstract — a concrete source must override it");
	}

	/** GetResource (ResourceSource.h:28–29) — type is SClass_ID or ResourceDesc. */
	getResource(_resname, _type) {
		throw new Error("ResourceSource.getResource is abstract — a concrete source must override it");
	}

	/** GetDescription (ResourceSource.h:30). */
	getDescription() {
		return this.description;
	}
}
