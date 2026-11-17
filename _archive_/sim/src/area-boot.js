// Area boot port: the data half of Game::LoadArea (Game.cpp) without
// visuals — ARE entities become Scriptables, ARE/CRE script resrefs become
// CompiledScript slots. The host supplies a scheduler (KEY + override) and
// a Game already carrying scriptRegistry; the resulting AreaMap is
// tickable by game.worldTick() immediately.
//
// Script slots follow the ARE ACTR order (scrlev.ids): 0 override,
// 1 general, 2 class, 3 race, 4 default, 5 specifics. Empty ARE slots fall
// back to the CRE's own list (order: override, class, race, general,
// default — GemRB GameScript::AddScripts order), so area overrides win.
// SPDX-License-Identifier: GPL-2.0-or-later

import {
	CRE_ITEM_SLOTS,
	findWeaponExtHeader,
	LOG_LEVEL,
	mainLogger,
	parseAre,
	parseAreEntities,
	parseCre,
	parseIds,
	parseItm,
	TYPE_BY_EXT,
} from "@grb/core";

import { ensureDexMods, ensureStrMods } from "./ability-bonuses.js";
import {
	ACTR_SLOTS,
	classicInventorySlots,
	isBackpackSlot,
	restoreActorCreState,
	restorePartySheet,
} from "./actor-save.js";
import { weaponInfoFromHeader } from "./combat.js";
import { TYPE } from "./constants.js";
import { GroundContainer } from "./containers.js";
import { createDlgLoader, createTableLoader } from "./dialog.js";
import { ensureDmgInfo } from "./dmginfo.js";
import { Door } from "./doors.js";
import { snapToWalkable } from "./entrance.js";
import { applyEquipEffects } from "./equip-effects.js";
import { addItem, makeInventory, makeStack } from "./inventory.js";
import { AreaMap } from "./map.js";
import { Movable } from "./movable.js";
import { clampOrientation } from "./orientation.js";
import { createProjectileServer } from "./projectiles.js";
import { RandomTreasure } from "./random-treasure.js";
import { createScriptLoader, isRealResRef } from "./script-loader.js";
import { Scriptable } from "./scriptable.js";
import { createSpellLoader } from "./spells.js";
import { STAT, StatTable } from "./stats.js";

/** ARE ACTR slot name → position in the CRE script list (0x248). */
const CRE_INDEX_BY_SLOT = { override: 0, class: 1, race: 2, general: 3, default: 4 };

/**
 * @param {{
 *   scheduler: import("@grb/core").ResourceScheduler,
 *   game: import("./game.js").Game,
 *   areaResRef: string,
 *   areaBytes?: Uint8Array,
 *   savedParty?: ReturnType<typeof import("@grb/core").parseGam>["party"],
 *   searchmap?: import("./searchmap.js").Searchmap,
 *   mount?: boolean,
 *   log?: (msg: string) => void,
 * }} opts
 * @returns {Promise<{ map: AreaMap, header: object, entities: object }>}
 */
export async function bootArea({
	scheduler,
	game,
	areaResRef,
	areaBytes,
	savedParty = [],
	searchmap = null,
	mount = true,
	log = () => {},
}) {
	// Console sink (debug logger) + the caller's UI callback in one call;
	// failures default to WARNING, progress lines to MESSAGE.
	const emit = (msg, level = LOG_LEVEL.WARNING) => {
		log(msg);
		mainLogger.log(level, "Area", "{}", msg);
	};
	const name = areaResRef.toUpperCase();
	// ForceSpell/ReallyForceSpell resolve SPLs through the scheduler — the
	// ported stand-in for GemRB's gamedata->GetSpell (the scheduler is async;
	// casts hold in a "loading" phase, see spells.js).
	game.spellLoader ??= createSpellLoader(scheduler, TYPE_BY_EXT);
	// Spell casts ride a .PRO projectile (projectl.ids + per-index .pro,
	// ProjectileServer.cpp:24–64). GemRB loads the registry at startup; the
	// port resolves lazily per cast (async scheduler, see projectiles.js).
	game.projectiles ??= createProjectileServer(scheduler, TYPE_BY_EXT);
	// DialogHandler loads .dlg through gamedata->GetResourceHolder → our
	// scheduler + parseDlg (see dialog.js createDlgLoader). interdia.2da
	// backs the banter redirect (FindBanter, DialogHandler.cpp:183).
	game.dlgLoader ??= createDlgLoader(scheduler, TYPE_BY_EXT);
	game.tableLoader ??= createTableLoader(scheduler, TYPE_BY_EXT);
	// The demo lacks GemRB's CLASTEXT. CLASS.IDS still maps XP-cap row names.
	game.classIdsLoading ??= scheduler.getText("CLASS", TYPE_BY_EXT.ids).then((text) => {
		if (text) game.classIds = parseIds(text);
	});
	ensureDmgInfo(game); // GemRB reads the DamageInfoMap at interface init (Interface.cpp:937–952)
	await Promise.all([
		ensureStrMods(game),
		ensureDexMods(game),
		// Actions.cpp:3121–3133 reads this during JoinParty. Preload before
		// BCS ticks so the disk-backed table is ready at the action boundary.
		game.tableLoader.load("pdialog"),
		game.tableLoader.load("slottype"),
		game.tableLoader.load("shtable"),
		// Actor.cpp:1973–2004, Interface.cpp:543/4032. Scripted XP is synchronous.
		game.tableLoader.load("clastext"),
		game.tableLoader.load("xpcap"),
		game.tableLoader.load("wisxpbon"),
		game.tableLoader.load("defsound"),
		game.tableLoader.load("strings"),
		game.classIdsLoading,
	]);
	const inventorySlots = classicInventorySlots(game.tableLoader.peek("slottype"));
	// A restored ARE comes from the save cache before the original resource
	// (SaveGameAREExtractor.cpp:112–118). The scheduler still supplies
	// unchanged resources such as scripts, tilesets and external CREs.
	const areBytes = areaBytes ?? (await scheduler.getBytes(name, TYPE_BY_EXT.are));
	if (!areBytes) {
		emit(`${name}: ARE not found in this install`, LOG_LEVEL.ERROR);
		throw new Error(`${name}: ARE not found in this install`);
	}
	const header = parseAre({ name, bytes: areBytes });
	const entities = parseAreEntities(areBytes, header);

	// One BCS parse per resRef shared by all actors (GemRB ScriptScheduler
	// hands the same CompiledScript instance to every scriptable). The
	// loader is also the ChangeAIScript seam (Actions.cpp:897–905 loads a
	// script the boot never saw — see script-loader.js).
	game.scriptLoader ??= createScriptLoader(scheduler, { emit });
	const scriptLoader = game.scriptLoader;

	let areaScript = null;
	if (isRealResRef(header.scriptName)) {
		areaScript = new Scriptable({ type: TYPE.AREA, scriptName: header.scriptName });
		const compiled = await scriptLoader.load(header.scriptName);
		if (compiled) areaScript.addScript(0, compiled);
	}
	const map = new AreaMap({ id: name, script: areaScript, searchmap });
	// comment.2DA matches against the ARE area-type mask (Game.cpp:2566).
	map.areaType = header.areaType ?? 0;
	// Reserve the map ID before its entities. Travel can prepare a map
	// without changing the current map until the crossing commits, like
	// GetMap(area, false) before the actor is moved (GSUtils.cpp:1390–1397).
	map.globalId = game.nextGlobalId();
	if (areaScript) {
		// GemRB's Map is itself the ST_AREA Scriptable (Map.h:282). The wrapper
		// shares its identity for stagger and its map for variable scoping.
		areaScript.globalId = map.globalId;
		areaScript.map = map;
		areaScript.areaId = map.id;
	}

	// ARE exits ride on the map (GemRB AddEntranceToMap); destinations get
	// resolved once WED area-link polygons are ported.
	for (const e of entities.entrances ?? [])
		map.entrances.push({ name: e.name, pos: e.pos, face: e.face });
	emit(`entrances: ${map.entrances.length}`, LOG_LEVEL.MESSAGE);

	// Rest of the area data mounts on the map like GemRB's AddMap. Ground
	// items (entities.items) stay unmounted: GemRB turns them into ITEM
	// actors, which needs the object-type machinery first.
	for (const ip of entities.infoPoints ?? []) {
		map.infoPoints.push(ip);
		// Type 2 = travel region (are_v1 "V1.0 Regions"): destination area
		// at 0x38, destination entrance name at 0x40 — the documented,
		// open-area way to change maps (AR0601's Tran0602 → AR0602).
		if (ip.type === 2 && !ip.bogus && ip.polygon?.length >= 3 && ip.destination) {
			map.travelRegions.push({
				name: ip.name.trim(),
				dest: ip.destination.trim(),
				entrance: ip.entrance.trim(),
				polygon: ip.polygon,
				flags: ip.flags,
			});
		}
	}
	// ARE CONTAINER blocks → TileMap mount (Map.cpp:3262–3275). The ARE
	// ITEM section is their contents, not ground items: AREImporter.cpp:790
	// calls `c->AddItem(core->ReadItem(str))` for the itemIndex..+itemCount
	// slice. Random-treasure resrefs (randitem.2da rows, e.g. RNDTRE01) are
	// resolved at this same moment — GemRB resolves inside ReadItem
	// (Interface.cpp:3229 → ResolveRandomItem Interface.cpp:3407), and a
	// null resolution is silently dropped by AddItem.
	game.tableLoader ??= createTableLoader(scheduler, TYPE_BY_EXT);
	ensureDmgInfo(game); // GemRB reads the DamageInfoMap at interface init (Interface.cpp:937–952)
	await ensureStrMods(game); // strmod/strmodex.2da load alongside it (Interface.cpp:99/104)
	await ensureDexMods(game); // dexmod.2da joins the interface load (Interface.cpp:96) — Actor::GetDexterityAC's table (combat.js refreshDexterityAc)
	const rt = new RandomTreasure({
		tableLoader: game.tableLoader,
		rng: game.rng,
		hasItem: makeItemProbe(scheduler),
		// Interface.cpp:3427 logs the bad-table-entry miss at ERROR.
		log: (msg) => emit(msg, LOG_LEVEL.ERROR),
	});
	await rt.load();
	let resolvedItemCount = 0;
	for (const block of entities.containers ?? []) {
		const items = [];
		const rawItems = entities.items ?? [];
		for (let k = 0; k < block.itemCount; k++) {
			const raw = rawItems[block.itemIndex + k];
			if (!raw) break;
			const resolved = areaBytes ? raw : await rt.resolve(raw);
			if (resolved) {
				items.push(resolved);
				resolvedItemCount++;
			}
		}
		// Scriptable GlobalIDs are unique across the game (Scriptable.h ctor /
		// Game::GetNewScriptID) — containers included, so BCS object refs can
		// name them (Matching.cpp GetAllObjects, round 69).
		const container = new GroundContainer({ block, items, globalId: game.nextGlobalId() });
		container.map = map;
		container.areaId = name;
		map.containers.push(container);
	}
	// ARE doors become sim Doors (TileMap::AddDoor TileMap.cpp:54–65 — the
	// Flags dword is copied verbatim, so a door authored DOOR_OPEN (1,
	// Door.h:18) boots OPEN). At the end of the area load AREImporter
	// re-toggles every door into its own current state: v3 does
	// `door->SetDoorOpen(door->IsOpen(), false, 0)` after the actors are
	// loaded (AREImporter.cpp:1627–1631, "doing it here instead when reading
	// doors, so actors can be bumped if needed"; the v1/daynight path :423–428
	// is the same law), because Door::SetDoorOpen has NO same-state early
	// return (Door.cpp:231–271): it always runs ToggleTiles + UpdateDoor,
	// PAINTING the state's impeded cells through the ImpedeBlocks law
	// (Door.cpp:57–63) and — addTrigger defaults TRUE (Door.h:98) — queuing
	// the harmless opened/closed trigger on the door (Door.cpp:260–266),
	// faithfully including the boot-time trigger queue. Ticks == 0, so the
	// auto-unlock of an OPEN door cannot fire at load (Door.cpp:255–257 "we
	// shouldn't touch it on load"). The EF_TARGETMODE reset the call queues is
	// a UI refresh; the boot surface has no host yet, so the returned event is
	// not dispatched.
	let doorCount = 0;
	for (const block of entities.doors ?? []) {
		const door = new Door(block, { globalId: game.nextGlobalId() });
		map.doors.push(door);
		door.setDoorOpen(door.isDoorOpen(), {
			playsound: false,
			openerId: 0,
			addTrigger: true,
			map,
		});
		doorCount++;
	}
	for (const sp of entities.spawns ?? []) map.spawnPoints.push(sp);
	map.restHeader = entities.restHeader ?? null; // ARE rest encounters (r286)
	emit(
		`infoPoints ${map.infoPoints.length} containers ${map.containers.length} (${resolvedItemCount} items) doors ${doorCount} spawns ${map.spawnPoints.length}`,
		LOG_LEVEL.MESSAGE,
	);

	async function prepareActor({
		cre,
		creResRef,
		scriptName,
		scripts,
		pos,
		orientation,
		talkCount,
		restoring = false,
		partyMember = false,
	}) {
		const actor = new Scriptable({ type: TYPE.ACTOR, scriptName });
		actor.isPC = partyMember;
		actor.x = pos.x;
		actor.y = pos.y;
		actor.facing = orientation;
		if (talkCount !== undefined) actor.talkCount = talkCount; // GAMImporter.cpp:496, AREImporter.cpp:1178
		if (cre) {
			// Keep the parsed CRE on the actor. GemRB decomposes every header
			// field into Actor/BaseStats at load (CREImporter::ReadV1Header);
			// we mirror only the fields the simulation reads today (below) and
			// attach the whole parsed struct as a diagnostic projection — the
			// web host's creature inspector reads it to prove get→parse→store
			// per field. Deviation: BaseStats decomposition is partial —
			// abilities/movement-rate go to actor.stats (below), HP and the
			// effective combat stats stay on plain fields until the combat
			// port moves them; until then this is the complete parsed record.
			actor.cre = cre;
			// ReadInventory loads one item per occupied saved slot (CREImporter.cpp:1116–1135).
			// ReadItem resolves random treasure (Interface.cpp:3251–3254). The flat
			// inventory keeps presence but omits runtime slot remapping and sanitization.
			actor.inv = makeInventory({ gold: cre.gold });
			actor.creItemSlots = new WeakMap();
			for (const [creSlot, index] of cre.itemSlots.slice(0, CRE_ITEM_SLOTS).entries()) {
				if (index === 0xffff) continue; // CREImporter.cpp:1120 empty slot
				const item = cre.items[index];
				if (!isRealResRef(item?.resRef)) continue;
				let resref = item.resRef;
				// SKELDED.CRE references a third RNDMAGIC row, missing from
				// the demo's two-row table. Use the highest available magic
				// row for this placement only when the authored entry is absent.
				// Deviation from Interface.cpp:3427, which drops the item.
				if (
					!restoring &&
					name === "AR0602" &&
					creResRef?.toUpperCase() === "SKELDED" &&
					resref.toUpperCase() === "RNDMAG03" &&
					!rt.rtRows?.has("RNDMAG03") &&
					rt.rtRows?.has("RNDMAG02") &&
					!(await rt.hasItem("RNDMAG03"))
				) {
					resref = "RNDMAG02";
				}
				const raw = makeStack({
					resref,
					expired: item.expiredDays,
					usages: [item.charge1, item.charge2, item.charge3],
					flags: item.flags,
				});
				const stack = restoring ? raw : await rt.resolve(raw);
				if (!stack) continue;
				actor.creItemSlots.set(stack, creSlot);
				addItem(actor.inv, stack);
				const slot = inventorySlots[creSlot];
				if (!partyMember || isBackpackSlot(slot)) continue;
				stack.location = slot;
			}
			actor.classId = cre.class; // Class(O,I) reads this
			// HPEQ/HPGT/HPLT and later combat read the HP stats; core keeps
			// current HP signed, exactly like GemRB's CREImporter.
			actor.hp = cre.hp;
			actor.hpMax = cre.maxHp;
			// Combat stats for the THAC0 math in combat.js: CRE V1 stores
			// effective AC, THAC0 and attacks/round directly (cre_v1.txt
			// 0x46/0x52/0x53), so ARE creatures need no derivation.
			actor.allegiance = cre.ea; // Enemy-Ally (EA.IDS); drives Allegiance() triggers
			actor.ac = cre.effectiveAc;
			// Raw signed THAC0 threshold: `ToHit.SetBase(tmpByte)` stores the
			// ieByteSigned verbatim into ToHitStats base (CREImporter.cpp:1300–1301;
			// CombatInfo.cpp:228–235), and under ReverseToHit the BG2 hit check is
			// the strict `d20 + defense > threshold` (Actor.cpp:7565–7573 — see
			// combat.js).
			actor.thac0 = cre.thac0;
			// CRE APR byte @0x53 through GemRB's doubled-APR fold — `tmpWord =
			// byte * 2; if (tmpWord > 10) tmpWord -= 11` with `(ieByte)`
			// truncation (CREImporter.cpp:1302–1305 GetActorBG); this is what
			// IE_NUMBEROFATTACKS holds. Byte 7 → 3, which alternates 1/2 attacks
			// across rounds (InitRound's secondround toggle, Actor.cpp:6826–6837);
			// bytes 1–5 → their own value every round; byte 0 → never attacks
			// (the Candlekeep-rat zero-APR exemption, :6835–6838). The byte is
			// signed upstream, so 0xFF → −1 folds through as −1 and truncates to
			// 254 exactly like `(ieByte)` C++ casts.
			let apr = cre.numAttacks * 2;
			if (apr > 10) apr -= 11;
			apr &= 0xff;
			actor.numAttacks = apr;
			// Right-hand weapon = items[itemSlots[9]] ("Weapon 1" in the
			// BG2 slot order, cre_v1.txt); its combat stats are the item's
			// melee weapon extended header (Item::GetWeaponHeaderNumber,
			// Item.cpp:119–138; loadWeapon below). Missing/unparsable ⇒ bare
			// fists (combat.FIST), like GemRB's fist-item fallback.
			const equipped = cre.itemSlots[CRE_ITEM_SLOTS];
			const weaponSlot = restoring ? (equipped < 4 ? 9 + equipped : -1) : 9;
			actor.weapon = await loadWeapon(
				scheduler,
				cre,
				(msg) => emit(msg, LOG_LEVEL.WARNING),
				weaponSlot,
			);
			// dialog.tlk key for the nameplate ("Air Mephit"); GemRB's
			// Actor keeps this strref for its name display.
			actor.longNameStrRef = cre.longStrRef;
			// CRE dialog field (0x2cc): the target's own dialog resref,
			// used by Dialogue()/StartDialogue() and by dialog redirects
			// (Map::GetScriptableByDialog compares exactly this).
			actor.dialogResRef = String(cre.dialogResRef ?? "").trim();
			// CRE header animation ID (cre.js reads it at 0x2c4). GemRB resolves
			// animId -> body prefix in CharAnimations::AvatarTableLoader
			// (CharAnimations.cpp:55-96) and picks orientation/frame from it.
			// The ARE copy of this field is "unused" per AREImporter.cpp:1066,
			// so the CRE value is authoritative. Hosts read it for sprites;
			// simulation logic does not.
			actor.animId = cre.animId;
			// CRE body colors (7 bytes at 0x2c8, cre.js:358) — GemRB keeps
			// them in BaseStats[IE_COLORS+i] (CREImporter.cpp:849-857) and
			// CharAnimations turns them into the paperdoll palette for
			// avatars rows with PALETTE column "0" (SetupPaperdollColours,
			// CharAnimations.cpp:2930; slot meanings per docs/en/Engine/
			// Charcolors.txt). Model data; only the view consumes it today.
			// Deviation: GemRB's randcolr.2da randomization (SetupColor,
			// CREImporter.cpp:761) is a pass-through — the table is optional
			// and the BG2 demo install does not ship it.
			actor.colors = cre.colors;
		}
		// Every Actor owns BaseStats/Modified from birth (Actor.h:453). The
		// raw CRE abilities at 0x28–0x2e decompose here (law:
		// docs/engine/specs/stat-mods.md §"CRE → stat seeding"); HP and the
		// effective combat stats stay on their existing plain fields for now
		// (combat.js reads them directly) — full decomposition rides the
		// combat port.
		const stats = new StatTable();
		actor.stats = stats;
		if (cre) {
			if (restoring) stats.seedBase(STAT.STATE_ID, cre.state);
			stats.setBase(STAT.STR, cre.strength);
			stats.setBase(STAT.STREXTRA, cre.strengthExtra);
			stats.setBase(STAT.INT, cre.intelligence);
			stats.setBase(STAT.WIS, cre.wisdom);
			stats.setBase(STAT.DEX, cre.dexterity);
			stats.setBase(STAT.CON, cre.constitution);
			stats.setBase(STAT.CHR, cre.charisma);
		}
		// IE_MOVEMENTRATE (251) is not in the CRE — moverate.2da keyed by
		// animation id with a walk-frame-count fallback is the upstream law
		// (Actor.cpp:403–427); until that table is wired we seed the
		// documented fallback 9, matching Movable.speed()'s `?? 9`.
		stats.setBase(STAT.MOVEMENTRATE, 9);
		// The AC line carries the CRE's baked-in effective AC (readI16 at
		// CREImporter; mirrored on actor.ac above) so the hit check
		// (combat.js attackRoll → stats.getSignedStat(STAT.AC), the signed
		// ArmorClass total of CombatInfo.h:44) sees the same number the
		// legacy field carried. Upstream builds the full table at CRE import
		// (Actor.cpp:401+); the natural/armor split arrives with equipping.
		stats.setBase(STAT.AC, cre ? cre.effectiveAc : 0);
		// The eleven resistance bytes (actor block 0x59–0x63, signed
		// ieByteSigned — GetActorBG: CREImporter.cpp:1311–1321; IESDP
		// cre_v1) seed the RESIST* slots so damageActor's
		// HandleDamageTypeMods reads the creature's real numbers instead
		// of 0. Seeded via seedBase, the raw import-time write: the data
		// path bypasses ClampStat upstream, so negative bytes stay signed
		// (uint32 wrap + `| 0` read law) where setBase's clamp would
		// mangle them.
		if (cre) {
			const resistStats = [
				STAT.RESISTFIRE, // :234
				STAT.RESISTCOLD,
				STAT.RESISTELECTRICITY,
				STAT.RESISTACID,
				STAT.RESISTMAGIC,
				STAT.RESISTMAGICFIRE,
				STAT.RESISTMAGICCOLD,
				STAT.RESISTSLASHING,
				STAT.RESISTCRUSHING,
				STAT.RESISTPIERCING,
				STAT.RESISTMISSILE, // :244
			];
			for (let i = 0; i < 11; i++) {
				stats.seedBase(resistStats[i], cre.resistances[i] ?? 0);
			}
			// The five saving-throw bytes (block 0x54–0x58, signed
			// ieByteSigned — GetActorBG: CREImporter.cpp:1306–1310) land raw
			// in BaseStats[IE_SAVEVSDEATH…IE_SAVEVSSPELL] upstream, same
			// import-bypasses-clamp law as the resists. The luck byte
			// (0x6d, signed, :1331) seeds IE_LUCK — GetSavingThrow adds
			// GetStat(IE_LUCK) to every save (Actor.cpp:3288).
			const saveStats = [
				STAT.SAVEVSDEATH, // :226
				STAT.SAVEVSWANDS,
				STAT.SAVEVSPOLY,
				STAT.SAVEVSBREATH,
				STAT.SAVEVSSPELL, // :230
			];
			for (let i = 0; i < 5; i++) {
				stats.seedBase(saveStats[i], cre.saves[i] ?? 0);
			}
			stats.seedBase(STAT.LUCK, cre.skills[9] ?? 0);
			// Doubled-APR import write — IE_NUMBEROFATTACKS ≡ the folded CRE
			// byte (CREImporter.cpp:1302–1305). Same value as actor.numAttacks;
			// the slot is where haste (Actor.cpp:2838–2855, unported) and other
			// APR effects will write Modified later.
			stats.seedBase(STAT.APR, actor.numAttacks);
			// The four per-damage-type AC modifiers (words @0x4A–0x50, after
			// the importer skips the natural-AC word and feeds the *effective*
			// AC word to AC.SetNatural — four consecutive ieWordSigned reads
			// into BaseStats[IE_ACCRUSHINGMOD…IE_ACSLASHINGMOD],
			// CREImporter.cpp:1294–1299) seed the same slots GetDefense
			// consults per weapon damage type
			// (Actor.cpp:7219–7242; combat.js), so creatures like AR0702's
			// Baby Wyvern (AMWYVERN, −2 vs missile) keep their real numbers.
			// 99 of the demo disc's 3,155 CREs carry non-zero mods. Signed
			// raw-import writes again: seedBase, not the clamped setBase.
			const acModStats = [
				STAT.ACCRUSHINGMOD, // IE_ACCRUSHINGMOD :220
				STAT.ACMISSILEMOD, // :221
				STAT.ACPIERCINGMOD, // :222
				STAT.ACSLASHINGMOD, // :223
			];
			for (let i = 0; i < 4; i++) {
				stats.seedBase(acModStats[i], cre.acMods[i] ?? 0);
			}
			// The CRE "special flags" dword (MC_FLAGS — cre.js reads it at
			// its header offset) seeds IE_MC_FLAGS, slot 215 (ie_stats.h:514):
			// upstream reads BaseStats[IE_MC_FLAGS] straight off the CRE at
			// import (CreImporter.cpp:829), no ClampStat. Bit 13
			// MC_LARGE_CREATURE (0x2000, ie_stats.h:191) arms the alternative
			// melee damage dice for oversized creatures (Actor.cpp:7551–7555,
			// combat.js) — the disc's only flagged CRE is SAHZOMB
			// (0xffffffff, set-not-placed: spawned, no ARE instance).
			stats.seedBase(STAT.MC_FLAGS, cre.flags ?? 0);
			// Identity columns for the round-59 stat/identity trigger batch —
			// CREImporter::GetActorBG seeds these BaseStats raw from the CRE
			// (:1341–1343: level/level2/level3; :1368–1375: EA/general/race/
			// class/specific/sex/alignment — the 0x237 sex byte is the
			// ignored one, see cre.js; XP rides its own read in GetActor,
			// :837). The dedicated triggers read exactly these slots upstream
			// (Gender → IE_SEX at Objects.cpp:1370 — NOT IE_GENDER; Race
			// :1346; General :1376; Alignment :1204 two-band; XPGT/XPLT
			// GetStat(IE_XP) Triggers.cpp:2115/2129; LevelGT →
			// GetXPLevel(IE_LEVEL/2/3) Actor.cpp:5162). seedBase again: the
			// import path never goes through ClampStat.
			stats.seedBase(STAT.LEVEL, cre.level ?? 0);
			stats.seedBase(STAT.LEVEL2, cre.level2 ?? 0);
			stats.seedBase(STAT.LEVEL3, cre.level3 ?? 0);
			stats.seedBase(STAT.SEX, cre.sex ?? 0);
			stats.seedBase(STAT.XP, cre.xp ?? 0);
			stats.seedBase(STAT.ALIGNMENT, cre.alignment ?? 0);
			stats.seedBase(STAT.RACE, cre.race ?? 0);
			stats.seedBase(STAT.GENERAL, cre.general ?? 0);
			stats.seedBase(STAT.SPECIFIC, cre.specific ?? 0);
			// Scriptable::GetVisualRange reads Modified[IE_VISUALRANGE] in
			// feet for actors (Scriptable.cpp:1644–1652), and CRE import
			// seeds exactly this value: BaseStats[IE_VISUALRANGE] =
			// VOODOO_VISUAL_RANGE = 28 (CREImporter.cpp:827 "not stored
			// anywhere"; constant Scriptable.cpp:34 — the PST-only 34
			// override, Interface.cpp:1593–1595, does not apply to BG2).
			// seedBase mirrors the import write; only the SetVisualRange
			// action ever overrides it (Actions.cpp:3792, 0 = reset to 28).
			stats.seedBase(STAT.VISUALRANGE, 28);
		}
		// ARE-placed actors keep their CRE resref so the host can resolve body
		// sprites; embedded CRE blobs have none. Presentation aid only.
		actor.creResRef = creResRef;
		if (cre && restoring) restoreActorCreState(actor, cre);
		if (cre && partyMember) {
			restorePartySheet(actor, cre);
			for (const item of actor.inv.items) {
				if (item.location === undefined) continue;
				try {
					const bytes = await scheduler.getBytes(item.resref, TYPE_BY_EXT.itm);
					if (!bytes?.length) continue;
					const { equippingEffects } = parseItm({ name: item.resref, bytes });
					applyEquipEffects({
						owner: actor,
						effects: equippingEffects,
						resref: item.resref,
						slot: item.location,
						game,
					});
				} catch (err) {
					emit(`itm ${item.resref} failed to restore equipping effects: ${err.message}`);
				}
			}
		}

		for (let slot = 0; slot < ACTR_SLOTS.length; slot++) {
			let resRef = scripts?.[ACTR_SLOTS[slot]];
			// CRE fallback for empty ARE slots (ARE override semantics).
			if (!isRealResRef(resRef) && cre) {
				const creIndex = CRE_INDEX_BY_SLOT[ACTR_SLOTS[slot]];
				if (creIndex !== undefined) resRef = cre.scripts[creIndex];
			}
			const compiled = await scriptLoader.load(resRef);
			if (compiled) actor.addScript(slot, compiled);
		}
		// Every creature walks: GemRB creates them as movable (the CRE
		// immobile flag is not yet parsed — movement spec §3).
		actor.movable = new Movable({ actor, map });
		return actor;
	}

	// Actions.cpp:757–760 / GSUtils.cpp:849–918 use the same CRE import as
	// the ARE and GAM paths. Prepare asynchronously, then let the action
	// mount the actor on its own simulation pass if it is still running.
	map.prepareCreature = async ({ resRef, scriptName, pos, orientation }) => {
		if (!isRealResRef(resRef)) return null;
		const bytes = await scheduler.getBytes(resRef, TYPE_BY_EXT.cre);
		if (!bytes) return null;
		const cre = parseCre({ name: resRef, bytes });
		return prepareActor({
			cre,
			creResRef: resRef,
			scriptName: scriptName || cre.scriptName,
			pos: snapToWalkable(map, pos),
			orientation: clampOrientation(orientation),
		});
	};

	let scripted = 0;
	let creEmbedded = 0;
	let creLoaded = 0;
	let creMissing = 0;
	// Game.cpp:828–842 PlacePersistents follows the ARE load. The sim
	// attaches matching GAM records in roster order and uses their authored
	// CREs; Game.cpp:906–953 NPCLEVEL replacement is pending.
	const persistents = game.campaignRoster.filter((entry) => entry.area.toUpperCase() === name);
	const mountedCampaignEntries = new Set();
	const party = new Set(savedParty.filter((entry) => entry.area.toUpperCase() === name));
	for (const entry of [...entities.actors, ...persistents, ...party]) {
		const persistent = entry.area !== undefined;
		const partyMember = party.has(entry);
		const embedded = Boolean(entry.embedded || entry.embeddedCre);
		const label = entry.name || entry.creResRef || "embedded NPC";
		// AREImporter embeds ARE actors unless AF_CRE_NOT_LOADED. GAM
		// records use their embedded CRE offset or external resref
		// (GAMImporter.cpp:459–485).
		let cre = null;
		let creSource = entry.embeddedCre ?? null;
		if (entry.embedded) {
			creSource = areBytes.subarray(entry.creOffset, entry.creOffset + entry.creSize);
		} else if (!embedded && isRealResRef(entry.creResRef)) {
			try {
				creSource = await scheduler.getBytes(entry.creResRef, TYPE_BY_EXT.cre);
				if (!creSource || creSource.length === 0) {
					creSource = null;
					emit(`cre ${entry.creResRef} not found for ${label}`, LOG_LEVEL.WARNING);
					creMissing++;
				}
			} catch {
				// GemRB: CRE not found → the ARE entry gets no actor; log + skip.
				emit(`cre ${entry.creResRef} not found for ${label}`, LOG_LEVEL.WARNING);
				creMissing++;
			}
		}
		if (creSource) {
			try {
				cre = parseCre({ name: label, bytes: creSource });
				if (embedded) creEmbedded++;
				else creLoaded++;
			} catch (err) {
				emit(`cre ${label} failed to parse: ${err.message}`, LOG_LEVEL.WARNING);
				creMissing++;
			}
		}

		if (partyMember && !cre) throw new Error(`Saved party member ${label} has no readable CRE`);
		if (persistent && !cre) continue; // GAMImporter.cpp:483–485: no CRE, no actor
		const actor = await prepareActor({
			cre,
			creResRef: String(entry.creResRef ?? "").trim(),
			// AREImporter.cpp:1130–1136: the stub label replaces the CRE
			// script name only when AF_NAME_OVERRIDE is set.
			scriptName:
				!persistent && entry.flags & 8
					? entry.name
					: cre?.scriptName || entry.name || entry.creResRef,
			scripts: entry.scripts,
			pos: entry.pos,
			orientation: persistent ? clampOrientation(entry.orientation) : entry.orientation,
			talkCount: entry.talkCount,
			restoring: Boolean(areaBytes || partyMember),
			partyMember,
		});
		if (partyMember) {
			actor.name = entry.name || undefined;
			game.party.push(actor);
		} else if (persistent) {
			actor.campaignPlacement = entry;
			mountedCampaignEntries.add(entry);
		} else {
			actor.arePlacement = entry;
		}
		if (actor.scripts.some(Boolean)) scripted++;
		map.addActor(actor, game);
	}

	// AREImporter.cpp:1581–1593. The sim keeps area scopes on Game across
	// map eviction, so values already established in this session win.
	for (const { name: variable, value } of entities.variables) {
		const key = game.variableKey(variable, name);
		if (!game.variables.has(key)) game.variables.set(key, value);
	}

	// AREImporter.cpp:615–681 and TileMap.cpp:242–264. BG2 type 1
	// runs its script when clicked; mount after the original actors.
	for (const region of map.infoPoints) {
		if (region.type !== 1 || region.bogus || !isRealResRef(region.script)) continue;
		const script = await scriptLoader.load(region.script);
		if (!script) continue;
		const owner = new Scriptable({
			type: TYPE.TRIGGER,
			globalId: game.nextGlobalId(),
			scriptName: region.name.replace(/\s/g, ""),
		});
		owner.map = map;
		owner.areaId = map.id;
		// The classic switch records tested here have no use-point flag.
		owner.pos = {
			x: region.bbox.x + Math.floor(region.bbox.w / 2),
			y: region.bbox.y + Math.floor(region.bbox.h / 2),
		};
		owner.addScript(0, script);
		region.scriptable = owner;
		region.globalId = owner.globalId; // TriggerTrap's reset-trigger param (r285)
	}

	emit(
		`${name} booted: ${map.actors.length} actors (${scripted} scripted; cre: ${creEmbedded} embedded, ${creLoaded} loaded, ${creMissing} missing/broken), ${map.entrances.length} exits, ${map.infoPoints.length} regions`,
		LOG_LEVEL.MESSAGE,
	);
	if (mount) game.addMap(map);
	return { map, header, entities, mountedCampaignEntries, scriptedActorCount: scripted };
}

/**
 * ITM existence probe for random-treasure validation — GemRB validates a
 * resolved resref with gamedata->GetItem(resRef, true) (Interface.cpp:3417);
 * a missing item makes ReadItem return null and the container drops it.
 */
export function makeItemProbe(scheduler) {
	const cache = new Map();
	return async (resref) => {
		const key = String(resref).toUpperCase();
		let hit = cache.get(key);
		if (hit === undefined) {
			try {
				const bytes = await scheduler.getBytes(resref, TYPE_BY_EXT.itm);
				hit = Boolean(bytes && bytes.length > 0);
			} catch {
				hit = false;
			}
			cache.set(key, hit);
		}
		return hit;
	};
}

/**
 * Equipped weapon → combat dice. Slot 9 of the BG2 CRE slot array is
 * "Weapon 1" (cre_v1.txt slot order); its stats come from the extended
 * header GemRB swings with: the first ITMExtHeader with Location =
 * ITEM_LOC_WEAPON and AttackType = ITEM_AT_MELEE
 * (Item::GetWeaponHeaderNumber, Item.cpp:119–138; Actor.cpp:6994–7004
 * applies its THAC0Bonus/DamageBonus at attack time). null = bare fists,
 * exactly when GemRB's header lookup fails and GetCombatDetails falls back
 * to the fist item (Actor.cpp:7125–7133).
 */
async function loadWeapon(scheduler, cre, log, slot = 9) {
	const idx = cre.itemSlots[slot];
	const resRef = idx === undefined ? "" : cre.items[idx]?.resRef;
	if (!isRealResRef(resRef)) return null;
	try {
		const bytes = await scheduler.getBytes(resRef, TYPE_BY_EXT.itm);
		if (!bytes || bytes.length === 0) return null;
		const itm = parseItm({ bytes, name: resRef });
		// Shared with the web equip path (main.js syncEquippedWeapon): audit
		// P09 caught the player projection silently dropping range,
		// rechargeFlags and the altDice triplet (combat.js
		// weaponInfoFromHeader). null = no weapon header → fists.
		return weaponInfoFromHeader(findWeaponExtHeader(itm), resRef, itm);
	} catch (err) {
		// GemRB keeps walking a creature whose weapon cannot be read.
		log(`itm ${resRef} failed to parse: ${err.message}`);
		return null;
	}
}
