// SPDX-License-Identifier: GPL-2.0-or-later

import { parseGam, parseSav, serializeAre, serializeGam, serializeSav } from "@grb/core";
import { ACTR_SLOTS, captureActorCre, classicInventorySlots } from "./actor-save.js";
import { bootArea } from "./area-boot.js";
import { Game } from "./game.js";
import { getHour } from "./time.js";

/** GemRB stores game locals in GAM and area locals in their ARE (GAMImporter.cpp:742,
 * AREImporter.cpp:2328). Split on the scope separator only. */
function variablesIn(game, scope) {
	const prefix = `${scope}:`;
	const variables = new Map();
	for (const [key, value] of game.variables) {
		if (key.startsWith(prefix)) variables.set(key.slice(prefix.length), value);
	}
	return variables;
}

function actorRecord(actor, slots, game) {
	return {
		creResRef: actor.creResRef ?? "",
		area: actor.map?.id ?? actor.areaId,
		pos: actor.pos,
		orientation: actor.facing,
		name: actor.name,
		talkCount: actor.talkCount,
		embeddedCre: captureActorCre(actor, slots, game),
	};
}

function saveArea({ map, header, entities }, game, party, slots) {
	// AREImporter.cpp:2208–2258: resident nonparty actors go in ARE.
	// Persistent campaign NPCs are already in the GAM roster.
	const actors = [];
	for (const actor of map.actors) {
		if (actor.destroyed || party.has(actor) || actor.campaignPlacement) continue;
		const pos = actor.pos;
		actors.push({
			...actor.arePlacement,
			name: actor.scriptName,
			pos,
			destination: pos,
			orientation: actor.facing ?? 0,
			dialog: actor.dialogResRef ?? "",
			talkCount: actor.talkCount ?? 0,
			schedule: actor.arePlacement?.schedule ?? 0xffffff,
			creResRef: actor.creResRef ?? "",
			scripts: Object.fromEntries(
				ACTR_SLOTS.map((name, i) => [name, actor.scripts[i]?.resRef ?? ""]),
			),
			embeddedCre: captureActorCre(actor, slots, game),
		});
	}
	// AREImporter.cpp:2266–2311: rebuild the flat item table using each
	// container's current slice, including the empty slices after looting.
	const items = [];
	const containers = map.containers.map((container, i) => {
		const itemIndex = items.length;
		items.push(...container.items);
		return {
			...entities.containers[i],
			itemIndex,
			itemCount: container.items.length,
			flags: container.flags,
			trapped: container.trapped,
			trapDetected: container.trapDetected,
		};
	});
	const doors = map.doors.map((door, i) => ({
		...entities.doors[i],
		flags: door.flags,
		trapped: door.trapped,
		trapDetected: door.trapDetected,
	}));
	const variables = Array.from(variablesIn(game, map.id), ([name, value]) => ({ name, value }));
	return serializeAre({
		...header,
		entities: {
			...entities,
			actors,
			items,
			containers,
			doors,
			infoPoints: map.infoPoints,
			spawns: map.spawnPoints,
			variables,
		},
	});
}

/**
 * Capture GAM and changed ARE bytes synchronously at the script's save
 * boundary. SaveGameIterator.cpp:387–438. The host owns slot storage and
 * compression and can perform them after the capture.
 * @param {{
 *   game: Game,
 *   areas: Iterable<Awaited<ReturnType<typeof bootArea>>>,
 *   selectedParty?: Set<object>,
 *   template?: ReturnType<typeof parseGam> | null
 * }} options
 */
export function captureCampaignSave({ game, areas, selectedParty, template }) {
	const current = game.currentMap;
	if (!current || !game.party.length || game.party.some((actor) => actor.map !== current)) {
		throw new Error("The party must gather in the current area before saving");
	}
	const loaded = [...areas];
	if (!loaded.some(({ map }) => map === current))
		throw new Error("Current area is missing from the save");
	const slots = classicInventorySlots(game.tableLoader?.peek("slottype"));
	const party = new Set(game.party);
	const placed = new Set(
		loaded.flatMap(({ mountedCampaignEntries }) => [...mountedCampaignEntries]),
	);
	const live = new Map();
	for (const { map } of loaded) {
		for (const actor of map.actors) {
			if (actor.campaignPlacement && !actor.destroyed) live.set(actor.campaignPlacement, actor);
		}
	}
	const pending = [...game.pendingAreaActors.values()].flat();
	for (const actor of pending) {
		if (actor.campaignPlacement) live.set(actor.campaignPlacement, actor);
	}
	// GAMImporter.cpp:1026–1080. A recruited NPC has one party record.
	// The original roster still supplies records for areas never loaded.
	const npcs = game.campaignRoster.flatMap((entry) => {
		const actor = live.get(entry);
		if (actor) return party.has(actor) ? [] : [{ ...entry, ...actorRecord(actor, slots, game) }];
		return placed.has(entry) ? [] : [entry];
	});
	for (const actor of pending) {
		if (!actor.campaignPlacement) npcs.push(actorRecord(actor, slots, game));
	}
	const gam = serializeGam({
		...template,
		gameTimeSeconds: Math.floor(game.gameTime / game.time.ticksPerSec),
		realTime: game.realTime,
		partyGold: game.party[0].inv?.gold ?? 0,
		npcAreaViewed: 0,
		lastMasterArea: current.id,
		worldMapArea: template?.worldMapArea || current.id,
		controlStatus: game.controlStatus,
		globals: variablesIn(game, "GLOBAL"),
		journal: game.journal,
		party: game.party.map((actor, partyOrder) => ({
			...actor.gamPlacement,
			...actorRecord(actor, slots, game),
			selected: selectedParty?.has(actor) ? 1 : 0,
			partyOrder,
		})),
		npcs,
	});
	return {
		gam,
		files: loaded.map((area) => ({
			name: `${area.map.id}.ARE`,
			bytes: saveArea(area, game, party, slots),
		})),
	};
}

/**
 * Interface.cpp:3904–3937 retains areas which the party has not revisited
 * since loading. The sim re-encodes those entries via the same compression
 * adapter. The captured area bytes take precedence over older records.
 */
export async function packCampaignSave(snapshot, compression, previousArchive) {
	const files = [...snapshot.files];
	const captured = new Set(files.map(({ name }) => name.toLowerCase()));
	for (const name of previousArchive?.names ?? []) {
		if (!captured.has(name))
			files.push({ name, bytes: await previousArchive.getBytes(name, compression) });
	}
	// ARE export can update auxiliary string files. Keep those records last
	// like GemRB's second cache pass (Interface.cpp:3914–3940).
	const aux = (file) => /\.to[ht]$/i.test(file.name);
	const sav = await serializeSav(
		[...files.filter((file) => !aux(file)), ...files.filter(aux)],
		compression,
	);
	return { gam: snapshot.gam, sav };
}

/**
 * GAMImporter.cpp:84–88/163–182/191–239. Construct a fresh world before
 * mounting the saved current area. The returned archive is lazy, so
 * other visited areas can be supplied to bootArea when traveled to.
 */
export function openCampaignSave({ gam, sav }, gameOptions = {}) {
	const campaign = parseGam({ name: "BALDUR.GAM", bytes: gam });
	const archive = parseSav({ name: "BALDUR.SAV", bytes: sav });
	const party = [...campaign.party].sort((a, b) => a.partyOrder - b.partyOrder);
	const currentArea = (
		party.find((actor) => actor.partyOrder === campaign.npcAreaViewed)?.area ||
		campaign.lastMasterArea ||
		party[0]?.area ||
		""
	).toUpperCase();
	if (
		!party.length ||
		party.some((actor) => actor.area.toUpperCase() !== currentArea) ||
		!archive.names.includes(`${currentArea.toLowerCase()}.are`)
	) {
		throw new Error("The save needs its party and current area");
	}
	const game = new Game({
		...gameOptions,
		campaignRoster: campaign.npcs,
		controlStatus: campaign.controlStatus,
	});
	game.gameTime = campaign.gameTimeSeconds * game.time.ticksPerSec;
	game.realTime = campaign.realTime;
	game.lastHour = getHour(game.gameTime, game.time);
	game.journal = campaign.journal;
	for (const [name, value] of campaign.globals) game.variables.set(game.variableKey(name), value);
	return {
		game,
		campaign,
		archive,
		currentArea,
		/** Load the active map and its party (GAMImporter.cpp:163–182). */
		async loadCurrentArea({ scheduler, searchmap, compression, log }) {
			const areaBytes = await archive.getBytes(`${currentArea}.are`, compression);
			const area = await bootArea({
				scheduler,
				searchmap,
				log,
				game,
				areaResRef: currentArea,
				areaBytes,
				savedParty: party,
			});
			game.party[0].inv.gold = campaign.partyGold;
			const selectedParty = new Set();
			for (const [i, actor] of game.party.entries()) {
				actor.gamPlacement = party[i];
				if (party[i].selected & 1) selectedParty.add(actor);
			}
			return { ...area, selectedParty };
		},
	};
}
