// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/PROImporter/PROImporter.cpp plugins/PROImporter/PROImporter.h
// Purpose: PROImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 1; target packages/engine/src/plugins/PROImporter/PROImporter.js (+ core formats/pro.js decode)
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Engine PRO importer — the ProjectileMgr contract over core's parsePro
// (plugins/PROImporter/PROImporter.cpp; the byte decode lives in
// @grb/core formats/pro.js, round 91). Open validates the record; GetProjectile
// maps the parsed fields onto the engine Projectile (the C++ importer writes
// the same fields straight from the stream).
//
// Deviations: the C++ DataStream becomes the core parser's bounds-checked
// decode; Open takes the { bytes, name } resource record the boot cache
// supplies (null/invalid → false, like the upstream NULL-stream guard). The
// plugin registration macro (plugindef.h) is a host concern — boot wires the
// class into ProjectileServer's makeProjectileMgr seam directly.

import { parsePro } from "@grb/core";
import { ProjectileExtension } from "../../core/Projectile.js";
import { ProjectileMgr } from "../../core/ProjectileMgr.js";
import { Color } from "../../core/RGBAColor.js";

/** PROImporter (PROImporter.h:15–30). */
export class PROImporter extends ProjectileMgr {
	constructor() {
		super();
		this.record = null;
		this.version = 0;
	}

	/** Open (PROImporter.cpp:17–35) — signature/size validation via the core parser. */
	open(stream) {
		if (!stream?.bytes) return false;
		try {
			this.record = parsePro(stream.bytes, stream.name ?? "PRO");
			this.version = 10;
			return true;
		} catch {
			return false;
		}
	}

	/** GetProjectile (PROImporter.cpp:37–92) — fill the holder from the record. */
	getProjectile(s) {
		const r = this.record;
		s.Speed = r.speed;
		s.SFlags = r.sflags; // spark, ignore center, looping sound etc
		s.FiringSound = r.firingSound;
		s.ArrivalSound = r.arrivalSound;
		s.travelData.VVC = r.vvc; // no original game data uses this feature
		s.SparkColor = r.sparkColor; // enabled by PSF_SPARK
		s.ExtFlags = r.extFlags; // gemrb extension flags
		s.StrRef = r.strRef; // gemrb extension strref
		s.RGB = new Color(r.rgb.r, r.rgb.g, r.rgb.b); // Color::FromABGR, decoded in core
		s.ColorSpeed = r.colorSpeed;
		s.Shake = r.shake;
		s.IDSValue = r.idsValue;
		s.IDSType = r.idsType;
		s.IDSValue2 = r.idsValue2;
		s.IDSType2 = r.idsType2;
		s.failureSpell = r.failureSpell; // gemrb extension fail effect
		s.successSpell = r.successSpell; // gemrb extension implicit effect
		s.travelData.flags = r.travelFlags; // other projectile flags (0x100)
		s.BAMRes1 = r.bamRes1;
		s.BAMRes2 = r.bamRes2;
		s.Seq1 = r.seq1;
		s.Seq2 = r.seq2;
		s.LightZ = r.lightZ;
		s.LightX = r.lightX;
		s.LightY = r.lightY;
		s.PaletteRes = r.paletteRes;
		s.Gradients = Array.from(r.gradients);
		s.SmokeSpeed = r.smokeSpeed;
		s.SmokeGrad = Array.from(r.smokeGrad);
		s.Aim = r.aim;
		s.SmokeAnimID = r.smokeAnimId;
		s.travelData.trailBAM = [...r.trailBam];
		s.travelData.trailSpeed = [...r.trailSpeed];
		if (!r.extension) return;
		const e = new ProjectileExtension();
		const x = r.extension;
		e.AFlags = x.aflags;
		e.TriggerRadius = x.triggerRadius;
		e.ExplosionRadius = x.explosionRadius;
		e.SoundRes = x.soundRes;
		e.Delay = x.delay;
		e.FragAnimID = x.fragAnimId;
		e.FragProjIdx = x.fragProjIdx; // NOT adjusted (PROImporter.cpp:108)
		e.ExplosionCount = x.explosionCount;
		e.ExplType = x.explType;
		e.ExplColor = x.explColor;
		e.ExplProjIdx = x.explProjIdx; // off-by-one consolidated in core
		e.VVCRes = x.vvcRes;
		e.ConeWidth = x.coneWidth; // clamped to 359 in core
		e.Spread = x.spread;
		e.Secondary = x.secondary;
		e.AreaSound = x.areaSound;
		e.APFlags = x.apFlags;
		e.DiceCount = x.diceCount;
		e.DiceSize = x.diceSize;
		e.tileCoord.x = x.tileCoord.x; // 0 → 64 defaults applied in core
		e.tileCoord.y = x.tileCoord.y;
		s.Extension = e;
	}
}
