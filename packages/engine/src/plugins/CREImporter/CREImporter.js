// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/CREImporter/CREImporter.cpp plugins/CREImporter/CREImporter.h
// Purpose: CREImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 1; target packages/core/src/formats/cre.js
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

//
// The byte-level decode lives in @grb/core parseCre; this module maps the parsed record
// onto a faithful engine Actor, mirroring CREImporter.cpp GetActor's BaseStats writes.
// Unverified, mechanically translated. TLK name resolution, inventory/spell memorization,
// and the CRE effect block are wired in later boot steps; position comes from the ARE
// entity (Game::LoadArea), not the CRE.

import { Actor } from "../../core/Scriptable/Actor.js";
import { IE } from "../../includes/ie_stats.js";

/** GetActor (CREImporter.cpp) — core base stats + identity from a parsed CRE. */
export function importCreature(parsed, services = {}) {
	if (!parsed) return null;
	const actor = new Actor(services);
	const base = actor.BaseStats;

	// Ability scores (CREImporter.cpp:994–1000)
	base[IE.IE_STR] = parsed.strength;
	base[IE.IE_STREXTRA] = parsed.strengthExtra;
	base[IE.IE_INT] = parsed.intelligence;
	base[IE.IE_WIS] = parsed.wisdom;
	base[IE.IE_DEX] = parsed.dexterity;
	base[IE.IE_CON] = parsed.constitution;
	base[IE.IE_CHR] = parsed.charisma;

	// Identity / alignment (CREImporter.cpp:1055–1062)
	base[IE.IE_EA] = parsed.ea;
	base[IE.IE_GENERAL] = parsed.general;
	base[IE.IE_RACE] = parsed.race;
	base[IE.IE_CLASS] = parsed.class;
	base[IE.IE_SPECIFIC] = parsed.specific;
	base[IE.IE_SEX] = parsed.sex;
	base[IE.IE_ALIGNMENT] = parsed.alignment;
	base[IE.IE_KIT] = parsed.kit;

	// Vitals / level / appearance
	base[IE.IE_HITPOINTS] = parsed.hp;
	base[IE.IE_MAXHITPOINTS] = parsed.maxHp;
	base[IE.IE_LEVEL] = parsed.level;
	base[IE.IE_MORALE] = parsed.morale;
	base[IE.IE_ANIMATION_ID] = parsed.animId;

	// Identity carried for the later TLK / script / dialog wiring.
	actor.creLongStrRef = parsed.longStrRef;
	actor.creShortStrRef = parsed.shortStrRef;
	actor.SmallPortrait = parsed.smallPortrait;
	actor.LargePortrait = parsed.largePortrait;
	actor.DialogResRef = parsed.dialogResRef;
	actor.scriptName = parsed.scriptName;
	actor.creScripts = parsed.scripts;
	actor.XP = parsed.xp;
	actor.Gold = parsed.gold;

	// Mirror base -> modified so getStat reads work before the first refresh.
	for (let i = 0; i < base.length; i++) actor.Modified[i] = base[i];
	return actor;
}
