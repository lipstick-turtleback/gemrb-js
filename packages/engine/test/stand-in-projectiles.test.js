// SPDX-License-Identifier: GPL-2.0-or-later
// STANDINBLEND-1: GemRB's records for projectiles of the original's executable, whose pictures are light on
// black, are added to the scene and not pasted over it. packages/engine-docs/mechanics/magic/projectiles.md
import assert from "node:assert/strict";
import test from "node:test";
import { Projectile, PTF } from "../src/core/Projectile.js";
import { ProjectileServer } from "../src/core/ProjectileServer.js";
import { UNHARDCODED_BG2EE } from "../src/data/unhardcoded/bg2ee.js";
import { PROImporter } from "../src/plugins/PROImporter/PROImporter.js";

const record = (name) => Uint8Array.fromBase64(UNHARDCODED_BG2EE[`${name.toLowerCase()}.pro`].b64);

/** The travel flags a projectile called `name` gets from the bytes of a record. */
function flagsOf(name, bytes = record(name)) {
	const srv = new ProjectileServer({
		loadSymbol: (table) =>
			table === "gemprjtl"
				? { getSize: () => 1, getValueIndex: () => 1, getStringIndex: () => name }
				: null,
		loadTable: () => null,
		isAvailable: () => true,
		getResourceStream: () => ({ name, bytes }),
		makeProjectileMgr: () => new PROImporter(),
		makeProjectile: () => new Projectile(),
		copyProjectile: (pro) => pro,
	});
	return srv.getProjectileByIndex(1).travelData.flags & PTF.TRANS_BLEND;
}

test("GemRB's stand-ins of light ask for blending; their files do not", () => {
	assert.equal(flagsOf("another", record("SPSCORCH")), 0, "the file itself says nothing");
	assert.equal(flagsOf("spscorch"), PTF.TRANS_BLEND, "as SCORCHER.PRO, which has the same picture");
	for (const name of ["SPFIREWL", "SPSCORIC"]) assert.equal(flagsOf(name), PTF.TRANS_BLEND, name);
	for (const name of ["SPFDEATH", "HLYMITE"]) assert.equal(flagsOf(name), PTF.TRANS, name);
	assert.equal(flagsOf("SPHOLYMT"), PTF.TRANS, "GemRB's own file for the sibling says so");
});

test("a record of the same name that chooses its blending keeps it", () => {
	const bytes = record("SPSCORCH");
	new DataView(bytes.buffer, bytes.byteOffset).setUint32(0x100, PTF.BLEND, true);
	assert.equal(flagsOf("SPSCORCH", bytes), PTF.BLEND);
});
