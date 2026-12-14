// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/ProjectileServer.cpp core/ProjectileServer.h
// Purpose: ProjectileServer implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 6
// Ledger: port-manifest.json · docs/engine/port-files.md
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

import { SClassID } from "../includes/SClassID.js";
import { isStar, resRefEquals } from "./ie_types.js";
import { LogLevel } from "./Logging/Logger.js";
import { log as Log } from "./Logging/Logging.js";

// AP_RESCNT (ProjectileServer.h:19), MAX_PROJ_IDX (ProjectileServer.cpp:21),
// PAF_VVC (Projectile.h:109).
export const AP_RESCNT = 5;
const MAX_PROJ_IDX = 0x1fff;
const PAF_VVC = 1024;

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
		return pro;
	}

	/** GetProjectile (ProjectileServer.cpp:127–194) — lazy PRO load + explosion
	 * field fill. */
	getProjectile(idx) {
		if (this.projectiles[idx].projectile) return this.returnCopy(idx);
		const str = this.services.getResourceStream?.(
			this.projectiles[idx].resname,
			SClassID.IE_PRO_CLASS_ID,
		);
		const sm = this.services.makeProjectileMgr?.();
		if (!sm?.open(str)) return this.createDefaultProjectile(idx);
		const pro = this.services.makeProjectile();
		pro.setIdentifiers(this.projectiles[idx].resname, idx);
		sm.getProjectile(pro);
		let Type = 0xff;
		if (pro.Extension) Type = pro.Extension.ExplType;
		if (Type < 0xff) {
			let res = this.getExplosion(Type, 0);
			if (res) pro.Extension.Spread = res;
			res = this.getExplosion(Type, 1);
			if (res) {
				pro.Extension.AFlags |= PAF_VVC;
				pro.Extension.VVCRes = res;
			}
			res = this.getExplosion(Type, 2);
			if (res) pro.Extension.Secondary = res;
			res = this.getExplosion(Type, 3);
			if (res) pro.Extension.SoundRes = res;
			res = this.getExplosion(Type, 4);
			if (res) pro.Extension.AreaSound = res;
			if (Type < this.explosions.length) pro.Extension.APFlags = this.explosions[Type].flags;
		}
		this.projectiles[idx].projectile = this.services.copyProjectile(pro);
		return pro;
	}
}
