// Script opcode registry assembly — what Game boot hands to every
// Scriptable through the world context. IDS text (TRIGGER.ids / ACTION.ids,
// loose or from the KEY) maps symbol names onto the numeric handler ids the
// runner looks up.
// SPDX-License-Identifier: GPL-2.0-or-later

import { parseIds } from "@grb/core";
import { registerDialogActions } from "./dialog.js";
import { info } from "./log.js";
import { bindActionIds, registerCoreActions } from "./script-actions.js";
import { parseProtoIdsTable } from "./script-text.js";
import { bindTriggerIds, registerCoreTriggers } from "./script-triggers.js";

/**
 * @param {{ triggerIdsText?: string, actionIdsText?: string, objectIdsText?: string }} [tables]
 *   IDS file contents; core opcodes are registered either way, an absent
 *   table just means hosts must bind names themselves.
 * @returns {{ triggersByName: Map, triggersById: Map, actionsByName: Map,
 *   actionsById: Map, triggerPrototypes: Map, actionPrototypes: Map,
 *   idsTables: Map, objectIds: import("@grb/core").IdsTable|null }}
 */
export function buildScriptRegistry({
	triggerIdsText,
	actionIdsText,
	objectIdsText,
	instantIdsText,
	actSleepIdsText,
} = {}) {
	const registry = {
		triggersByName: new Map(),
		triggersById: new Map(),
		actionsByName: new Map(),
		actionsById: new Map(),
		// name(lower) → { value, proto } from the IDS prototype suffixes
		// ("ForceSpell(O:OBJECT*,I:SPELL*)" → proto "o:object*,i:spell*");
		// consumed by script-text.js like GemRB's triggersTable/actionTable.
		triggerPrototypes: new Map(),
		actionPrototypes: new Map(),
		// named IDS tables for GetIdsValue(src, tableName) (ParseText.cpp):
		// "object" at minimum; hosts may add "spell", "state", ...
		idsTables: new Map(),
		objectIds: null,
		// GameScript.cpp:1790–1797: BG2 uses one INSTANT table and ACTSLEEP.
		instantActionIds: new Set(
			instantIdsText ? parseIds(instantIdsText, "INSTANT.ids").symbolToValue.values() : [],
		),
		sleepActionIds: new Set(
			actSleepIdsText ? parseIds(actSleepIdsText, "ACTSLEEP.ids").symbolToValue.values() : [],
		),
	};
	registerCoreTriggers(registry);
	registerCoreActions(registry);
	if (triggerIdsText !== undefined) {
		const ids = parseIds(triggerIdsText, "TRIGGER.ids");
		bindTriggerIds(registry, ids);
		registry.idsTables.set("trigger", ids);
		for (const [name, proto] of ids.prototypes) {
			registry.triggerPrototypes.set(name.toLowerCase(), { value: ids.valueOf(name), proto });
		}
	}
	if (actionIdsText !== undefined) {
		const ids = parseIds(actionIdsText, "ACTION.ids");
		bindActionIds(registry, ids);
		registry.idsTables.set("action", ids);
		for (const [name, proto] of ids.prototypes) {
			registry.actionPrototypes.set(name.toLowerCase(), { value: ids.valueOf(name), proto });
		}
	}
	if (objectIdsText !== undefined) {
		const ids = parseIds(objectIdsText, "OBJECT.ids");
		registry.objectIds = ids;
		registry.idsTables.set("object", ids);
	}
	// EndDialogue closes the active dialog panel and dispatches through the
	// name fallback (no ACTION.ids entry in our tables); registered last so
	// disc bindings win. Dialogue and StartDialogueNoSet are BD-law actions
	// ported in script-actions.js — no longer registered here (round 57).
	registerDialogActions(registry);
	info(
		"Script",
		"registry built: {} triggers, {} actions, {} ids tables",
		registry.triggersByName.size,
		registry.actionsByName.size,
		registry.idsTables.size,
	);
	return registry;
}

/**
 * Typed IDS tables the opcode prototypes reference — `SetInterrupt(I:State*
 * Boolean)` (demo ACTION.ids:86) names table "boolean"; GemRB loads exactly
 * that table lazily inside GetIdsValue via core->LoadSymbol(idsTabName)
 * (ParseText.cpp:55–79 → :30–53), logging "Missing IDS file {} for symbol
 * {}!" and yielding −1 when it is absent (ParseText.cpp:43–45). A host with
 * a resource scheduler must feed these in before text compilation, or every
 * boolean parameter warns and parses −1 — which **inverts** SetInterrupt,
 * because a nonzero int0 ENABLES interrupts (Actions.cpp:6777). Returns the
 * lowercase table names not yet present in registry.idsTables.
 * @returns {string[]}
 */
export function missingIdsTables(registry) {
	const names = new Set();
	for (const map of [registry.actionPrototypes, registry.triggerPrototypes]) {
		for (const { proto } of map.values()) {
			for (const part of (proto ?? "").split(",")) {
				const table = parseProtoIdsTable(part);
				if (table && !registry.idsTables.has(table)) names.add(table);
			}
		}
	}
	return [...names];
}
