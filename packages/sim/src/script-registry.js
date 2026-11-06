// Script opcode registry assembly — what Game boot hands to every
// Scriptable through the world context. IDS text (TRIGGER.ids / ACTION.ids,
// loose or from the KEY) maps symbol names onto the numeric handler ids the
// runner looks up.
// SPDX-License-Identifier: GPL-2.0-or-later

import { parseIds } from "@grb/core";

import { bindActionIds, registerCoreActions } from "./script-actions.js";
import { bindTriggerIds, registerCoreTriggers } from "./script-triggers.js";

/**
 * @param {{ triggerIdsText?: string, actionIdsText?: string }} [tables]
 *   IDS file contents; core opcodes are registered either way, an absent
 *   table just means hosts must bind names themselves.
 * @returns {{ triggersByName: Map, triggersById: Map, actionsByName: Map, actionsById: Map }}
 */
export function buildScriptRegistry({ triggerIdsText, actionIdsText } = {}) {
	const registry = {
		triggersByName: new Map(),
		triggersById: new Map(),
		actionsByName: new Map(),
		actionsById: new Map(),
	};
	registerCoreTriggers(registry);
	registerCoreActions(registry);
	if (triggerIdsText !== undefined)
		bindTriggerIds(registry, parseIds(triggerIdsText, "TRIGGER.ids"));
	if (actionIdsText !== undefined) bindActionIds(registry, parseIds(actionIdsText, "ACTION.ids"));
	return registry;
}
