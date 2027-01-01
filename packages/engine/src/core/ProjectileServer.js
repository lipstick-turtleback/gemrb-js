// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/ProjectileServer.cpp core/ProjectileServer.h
// Purpose: ProjectileServer implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 6
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/ProjectileServer.h + ProjectileServer.cpp
// (round 417, wave 6). The projectile type registry: loads the gemprjtl /
// projectl IDS symbol tables (gemrb built-ins override game/mod projectiles),
// the areapro.2da explosion resources, and lazily loads each PRO file via the
// ProjectileMgr importer, filling the hardcoded explosion fields.
//
// Deviations: core->LoadSymbol/GetSymbol, gamedata.LoadTable/GetResourceStream,
// the ProjectileMgr factory and the Projectile factory/copy are injected via
// services (the concrete PRO importer is a plugin). unique_ptr ownership
// collapses to JS references.

import { isStar, resRefEquals } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { APF, PAF, PTF } from "./Projectile.js";

// AP_RESCNT (ProjectileServer.h:19), MAX_PROJ_IDX (ProjectileServer.cpp:21).
export const AP_RESCNT = 5;
const MAX_PROJ_IDX = 0x1fff;
/** "custom" in FIREBALL.IDS: the record brings its own pictures. */
const CUSTOM_EXPLOSION = 254;

/**
 * Port deviation (owner directive 2026-12-12, rule 25; EXPLCUSTOM-1). The Enhanced Edition moved the
 * pictures of areapro.2da into the records, under explosion type 254. PROImporter.cpp:124-132 takes
 * those fields for GemRB's own, so a fireball has no flames and a cloud is not seen. Their meaning is in
 * IESDP (pro_v1.htm, 0x217 to 0x240) and NearInfinity (ProAreaType.java). Here they become what the
 * table's rows are for the classic spells, and GemRB's own explosions draw them.
 */
export function readCustomExplosion(extension) {
	const { Spread: area, Secondary: ring, APFlags: flags } = extension;
	// any type but 255 plays the center, once
	if (extension.VVCRes) extension.AFlags |= PAF.VVC;
	extension.Spread = area || ring;
	extension.Secondary = "";
	// these bits mean the same in both: gradient for the center, directions, hit dice
	extension.APFlags = flags & (APF.VVCPAL | APF.MULTIDIR | APF.COUNT_HD);
	extension.SpreadInOrder = Boolean(area);
	extension.EvenRing = !area;
	// Port deviation (rule 25; CLOUDBLEND-1): "blend area/ring anim" (IESDP, 0x240 bit 13). Clouds do not have it:
	// their art has an alpha channel, and as light (Projectile.cpp:1645) sixty of them were a white blot.
	extension.PlainArt = !(flags & 0x2000);
	// the original sets a full ring of clouds at every step of the way out: the denser of upstream's fillings
	if (area) extension.APFlags |= APF.FILL | APF.MORE | (flags & APF.SCATTER);
	else if (ring) extension.APFlags |= APF.SPREAD;
}

/**
 * Port deviation (owner directive 2026-12-12, rule 25; STANDINBLEND-1). GemRB's own records for projectiles
 * that the original drew from its executable do not say that their pictures are light on black, so the
 * black was drawn too: a scorcher was a string of dark patches. The game's own record with the same
 * picture (SCORCHER.PRO) has the first pair of flags, GemRB's SPHOLYMT the second.
 */
const STAND_INS_OF_LIGHT = new Map([
	["SPSCORCH", PTF.TRANS_BLEND],
	["SPFIREWL", PTF.TRANS_BLEND],
	["SPSCORIC", PTF.TRANS_BLEND],
	["SPFDEATH", PTF.TRANS],
	["HLYMITE", PTF.TRANS],
]);

/** ProjectileServer (ProjectileServer.h:23–…) — the singleton serving projectile objects. */
export class ProjectileServer {
	constructor(services = {}) {
		this.services = services;
		this.projectiles = []; // ProjectileEntry { resname, projectile }
		this.explosions = []; // ExplosionEntry { resources[AP_RESCNT], flags }

		const loadSymbol = services.loadSymbol ?? (() => null);
		const gemprojlist = loadSymbol("gemprjtl");
		const projlist = loadSymbol("projectl");
		let projectilecount = 0;
		if (gemprojlist) projectilecount = this.prepareSymbols(gemprojlist) + 1;
		if (projlist) {
			const temp = this.prepareSymbols(projlist) + 1;
			if (temp > projectilecount) projectilecount = temp;
		}
		if (projectilecount === 0) projectilecount = 1; // no valid projectile files
		this.projectiles = Array.from({ length: projectilecount }, () => ({
			resname: "",
			projectile: null,
		}));
		if (projlist) this.addSymbols(projlist);
		// gemprojlist second: it always overrides game/mod-supplied projectiles.
		if (gemprojlist) this.addSymbols(gemprojlist);
		this.addChains(loadSymbol("missile"));

		const explist = services.loadTable?.("areapro", true);
		if (explist) {
			let rows = explist.getRowCount();
			if (rows > 254) rows = 254; // cannot handle 0xff
			this.explosions = Array.from({ length: rows }, () => ({
				resources: new Array(AP_RESCNT).fill(""),
				flags: 0,
			}));
			while (rows) {
				--rows;
				for (let i = 0; i < AP_RESCNT; i++)
					this.explosions[rows].resources[i] = explist.queryField(rows, i);
				this.explosions[rows].flags = explist.queryFieldSigned(rows, AP_RESCNT);
			}
		}
	}

	/** PrepareSymbols (ProjectileServer.cpp:196–213). */
	prepareSymbols(projlist) {
		let count = 0;
		let rows = projlist.getSize();
		while (rows--) {
			const value = projlist.getValueIndex(rows);
			if (value > MAX_PROJ_IDX) {
				Log(LogLevel.WARNING, "ProjectileServer", "Too high projectilenumber"); // ProjectileServer.cpp:204
				continue; // ignore
			}
			if (value > count) count = value;
		}
		return count;
	}

	/** AddSymbols (ProjectileServer.cpp:215–225). */
	addSymbols(projlist) {
		let rows = projlist.getSize();
		while (rows--) {
			const value = projlist.getValueIndex(rows);
			if (value > MAX_PROJ_IDX) continue;
			// ResRef(GetStringIndex(rows)): a FixedSizeString<8> keeps at most 8 characters
			// (ie_types.h:104, CString.h:93–106; PSTEE-3).
			this.projectiles[value].resname = projlist.getStringIndex(rows).slice(0, 8);
		}
	}

	/**
	 * Port addition (rule 25; CALLLIGHT-1). MISSILE.IDS calls projectiles 81 to 91 Call_Lightning_Chain_1 to
	 * _11, and Call Lightning uses the one with as many strikes as its caster has earned. The original has them
	 * in its executable; no file and no table of upstream describes them, so the spell struck once and unseen.
	 * Each becomes the projectile that the same list calls Call_Lightning (SKYBOLT.PRO), with its number of
	 * strikes. A number that has a record of its own, such as one from a mod, is left alone.
	 */
	addChains(missiles) {
		if (!missiles) return;
		let bolt = "";
		const chains = [];
		for (let i = 0; i < missiles.getSize(); i++) {
			const name = /^call_lightning(?:_chain_(\d+))?$/i.exec(missiles.getStringIndex(i));
			const entry = name && this.projectiles[missiles.getValueIndex(i) - 1];
			if (!entry) continue;
			if (name[1]) chains.push([entry, Number(name[1])]);
			else bolt = entry.resname;
		}
		for (const [entry, strikes] of bolt ? chains : []) {
			if (!entry.resname) Object.assign(entry, { resname: bolt, strikes });
		}
	}

	/** GetHighestProjectileNumber (ProjectileServer.cpp:227–230). */
	getHighestProjectileNumber() {
		return this.projectiles.length;
	}

	/** GetExplosion (ProjectileServer.cpp:232–241). */
	getExplosion(idx, type) {
		if (idx >= this.explosions.length) return "";
		const ret = this.explosions[idx].resources[type];
		if (ret === "" || isStar(ret)) return "";
		return ret;
	}

	/** CreateDefaultProjectile (ProjectileServer.cpp:78–92). */
	createDefaultProjectile(idx) {
		const pro = this.services.makeProjectile();
		if (idx === 0xffffffff) return pro; // not freed by the server
		pro.setIdentifiers(this.projectiles[idx].resname, idx);
		this.projectiles[idx].projectile = this.services.copyProjectile(pro);
		return pro;
	}

	/** GetProjectileByName (ProjectileServer.cpp:94–106).
	 *
	 * `resname` is a ResRef (a `FixedSizeString<8, strnicmp>` per ie_types.h:104), so the
	 * `resname == projectiles[idx].resname` test at :101 is case-insensitive over the first
	 * 8 characters. The stored name comes from `projectl.ids` via `GetStringIndex`
	 * (:220–223), and `IDSImporter::Open` lower-cases every symbol (IDSImporter.cpp:32),
	 * so a plain `===` would miss a caller's upper-case resref. */
	getProjectileByName(resname) {
		if (!this.services.isAvailable?.(SClassID.IE_PRO_CLASS_ID)) return null;
		let idx = this.getHighestProjectileNumber();
		while (idx--) {
			if (resRefEquals(resname, this.projectiles[idx].resname)) return this.getProjectile(idx);
		}
		return null;
	}

	/** GetProjectileByIndex (ProjectileServer.cpp:108–118). */
	getProjectileByIndex(idx) {
		if (!this.services.isAvailable?.(SClassID.IE_PRO_CLASS_ID)) return null;
		if (idx >= this.getHighestProjectileNumber()) return this.getProjectile(0);
		return this.getProjectile(idx);
	}

	/** ReturnCopy (ProjectileServer.cpp:120–125). */
	returnCopy(idx) {
		const pro = this.services.copyProjectile(this.projectiles[idx].projectile);
		pro.setIdentifiers(this.projectiles[idx].resname, idx);
		pro.strikes = this.projectiles[idx].strikes ?? 1; // CALLLIGHT-1
		return pro;
	}

	/** GetProjectile (ProjectileServer.cpp:127–194) — lazy PRO load + explosion
	 * field fill. */
	getProjectile(idx) {
		if (this.projectiles[idx].projectile) return this.returnCopy(idx);
		// Port addition: number 0 is "None" in MISSILE.IDS and has no file, so none is looked for.
		const { resname } = this.projectiles[idx];
		const str = resname
			? this.services.getResourceStream?.(resname, SClassID.IE_PRO_CLASS_ID)
			: null;
		const sm = this.services.makeProjectileMgr?.();
		if (!sm?.open(str)) return this.createDefaultProjectile(idx);
		const pro = this.services.makeProjectile();
		pro.setIdentifiers(this.projectiles[idx].resname, idx);
		sm.getProjectile(pro);
		pro.strikes = this.projectiles[idx].strikes ?? 1; // CALLLIGHT-1
		const light = STAND_INS_OF_LIGHT.get(this.projectiles[idx].resname.toUpperCase());
		// a record that says how it blends, such as one from a mod, is left alone
		if (light && !(pro.travelData.flags & PTF.TRANS_BLEND)) pro.travelData.flags |= light;
		let Type = 0xff;
		if (pro.Extension) Type = pro.Extension.ExplType;
		if (Type < 0xff) {
			let res = this.getExplosion(Type, 0);
			if (res) pro.Extension.Spread = res;
			res = this.getExplosion(Type, 1);
			if (res) {
				pro.Extension.AFlags |= PAF.VVC;
				pro.Extension.VVCRes = res;
			}
			res = this.getExplosion(Type, 2);
			if (res) pro.Extension.Secondary = res;
			res = this.getExplosion(Type, 3);
			if (res) pro.Extension.SoundRes = res;
			res = this.getExplosion(Type, 4);
			if (res) pro.Extension.AreaSound = res;
			if (Type < this.explosions.length) pro.Extension.APFlags = this.explosions[Type].flags;
			else if (Type === CUSTOM_EXPLOSION) readCustomExplosion(pro.Extension);
		}
		this.projectiles[idx].projectile = this.services.copyProjectile(pro);
		return pro;
	}
}
