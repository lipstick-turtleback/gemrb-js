// SPDX-License-Identifier: GPL-2.0-or-later
// Which effects, script actions, triggers and object filters does an install use, and does the engine have each?
// (port addition — test tooling, no GemRB counterpart.)
//
// The engine says so itself, but only when a player meets the thing: an unknown opcode logs when the spell lands, an
// unknown action when the script runs (GameScript.cpp:2318–2323). This reads every file that can name one. Nothing is
// known about a game here: the numbers come from the files and the names from the install's own tables.

import { TF_NEXT_OBJECT } from "@gemrb-js/engine/core/GameScript/ScriptFlags.js";
import { decodeCreEffect, parseCre } from "@gemrb-js/engine/plugins/CREImporter/CREImporter.js";
import { TYPE_BY_EXT } from "@gemrb-js/formats/core/Resources/resource-types.js";
import {
	parseDlg,
	splitDialogStatements,
} from "@gemrb-js/formats/plugins/DLGImporter/DLGImporter.js";
import { parseEff } from "@gemrb-js/formats/plugins/EFFImporter/EFFImporter.js";
import { parseItm } from "@gemrb-js/formats/plugins/ITMImporter/ITMImporter.js";
import { parseSpl } from "@gemrb-js/formats/plugins/SPLImporter/SPLImporter.js";
import { scriptRuntimeOf } from "./scripts.js";

export const KINDS = /** @type {const} */ (["effect", "action", "trigger", "object"]);

/** How often each number of a kind is used, and the files that do, a few of them by name. */
export class Census {
	constructor() {
		/** @type {Record<string, Map<number, {count: number, files: Set<string>}>>} */
		this.uses = Object.fromEntries(KINDS.map((kind) => [kind, new Map()]));
		/** @type {string[]} files and texts that could not be read */
		this.problems = [];
	}

	add(kind, id, file) {
		const uses = this.uses[kind];
		const use = uses.get(id) ?? { count: 0, files: new Set() };
		use.count++;
		use.files.add(file);
		uses.set(id, use);
	}

	/** An object names up to five filters (GameScript.h:158–166); 0 is none. */
	addObject(object, file) {
		for (const filter of object?.objectFilters ?? []) if (filter) this.add("object", filter, file);
	}

	addTrigger(trigger, file) {
		if (!trigger) return;
		this.add("trigger", trigger.triggerID, file);
		this.addObject(trigger.objectParameter, file);
	}

	addAction(action, file) {
		if (!action) return;
		this.add("action", action.actionID, file);
		for (const object of action.objects ?? []) this.addObject(object, file);
	}

	addScript(script, file) {
		for (const block of script?.responseBlocks ?? []) {
			for (const trigger of block.condition?.triggers ?? []) this.addTrigger(trigger, file);
			for (const response of block.responseSet?.responses ?? [])
				for (const action of response.actions ?? []) this.addAction(action, file);
		}
	}
}

const opcodesOf = {
	spl: (name, bytes) => {
		const spell = parseSpl({ name, bytes });
		return [...spell.castingFeatures, ...spell.extHeaders.flatMap((header) => header.effects)];
	},
	itm: (name, bytes) => {
		const item = parseItm({ name, bytes });
		return [...item.equippingEffects, ...item.extHeaders.flatMap((header) => header.effects)];
	},
	eff: (name, bytes) => [parseEff(bytes, name)],
	cre: (name, bytes) =>
		parseCre({ name, bytes }).effects.map((entry) => decodeCreEffect(entry.bytes)),
};

/**
 * Read every file of an install that can name an effect or a line of script.
 *
 * @param {object} engine the booted engine
 * @param {object} [options]
 * @param {(ref: string, type: string) => boolean} [options.wanted]
 * @returns {Promise<Census>}
 */
export async function takeCensus(engine, { wanted = () => true } = {}) {
	const census = new Census();
	const runtime = scriptRuntimeOf(engine);
	const readers = {
		...Object.fromEntries(
			Object.entries(opcodesOf).map(([type, read]) => [
				type,
				(name, bytes, file) => {
					for (const fx of read(name, bytes)) census.add("effect", fx.opcode ?? fx.Opcode, file);
				},
			]),
		),
		bcs: (name, _bytes, file) => census.addScript(runtime.cacheScript(name), file),
		bs: (name, _bytes, file) => census.addScript(runtime.cacheScript(name, true), file),
		dlg: (name, bytes, file) => {
			const dialog = parseDlg({ name, bytes });
			const read = (text, parse, add) => {
				for (const line of splitDialogStatements(text ?? "")) {
					const parsed = parse(line);
					if (parsed) add(parsed);
					else census.problems.push(`${file}: ${line}`);
				}
			};
			const trigger = (text) =>
				read(
					text,
					(line) => runtime.generateTrigger(line),
					(t) => census.addTrigger(t, file),
				);
			for (const state of dialog.states) trigger(state.triggerText);
			for (const transition of dialog.transitions) {
				trigger(transition.conditionText);
				read(
					transition.actionText,
					(line) => runtime.generateAction(line),
					(action) => census.addAction(action, file),
				);
			}
		},
	};
	for (const [type, read] of Object.entries(readers)) {
		const code = TYPE_BY_EXT[type];
		for (const entry of engine.key.resources.values()) {
			if (entry.type !== code || !wanted(entry.resRef, type)) continue;
			const file = `${entry.resRef}.${type}`.toUpperCase();
			try {
				const bytes = await engine.scheduler.getBytes(entry.resRef, code);
				if (bytes) read(entry.resRef, bytes, file);
				else census.problems.push(`${file}: no bytes`);
			} catch (error) {
				// rule 12: exempt, the census prints its problems
				census.problems.push(`${file}: ${error?.message ?? error}`);
			}
		}
	}
	return census;
}

/**
 * What the engine has for a number: "yes", "no", or "empty" for a handler that does nothing.
 *
 * @param {Function|null|undefined} handler
 * @returns {"yes"|"no"|"empty"}
 */
export function answerOf(handler) {
	if (typeof handler !== "function") return "no";
	// FXOpcodes.cpp keeps these two for numbers that it does not do
	if (/^fx_?(?:unknown|crash)$/iu.test(handler.name)) return "no";
	const body = String(handler).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gmu, "");
	return /(?:\{\s*(?:return[^;{}]*;)?\s*\}|=>\s*(?:0|1|true|false|null|undefined|[A-Z_]+\.[A-Z_]+))\s*,?\s*$/u.test(
		body,
	) && !/\(.*\).*\(/su.test(body)
		? "empty"
		: "yes";
}

/**
 * The census beside the engine's own tables.
 *
 * @param {Census} census
 * @param {object} engine
 * @returns {{kind: string, id: number, name: string, answer: string, count: number, files: string[]}[]}
 */
export function compare(census, engine) {
	const runtime = scriptRuntimeOf(engine);
	const filters = runtime.matching?.objects ?? [];
	// NextTriggerObject has no handler by design: the parser gives its object to the trigger behind it.
	const fnOf = (id) =>
		runtime.triggerFlags?.[id] & TF_NEXT_OBJECT
			? runtime.parser.redirectTriggers
			: runtime.triggers[id];
	const look = {
		effect: (id) => engine.registry.getOpcodeDesc(id),
		action: (id) => ({ name: runtime.getActionName(id), fn: runtime.actions[id] }),
		// A condition carries 0x4000 in trigger.ids (TF_CONDITION); the handlers are kept without it.
		trigger: (id) => ({
			name: runtime.getTriggerName(id) || runtime.getTriggerName(id | 0x4000),
			fn: fnOf(id),
		}),
		object: (id) => ({ name: runtime.matching?.getObjectFilterName?.(id), fn: filters[id] }),
	};
	return KINDS.flatMap((kind) =>
		[...census.uses[kind]]
			.sort(([a], [b]) => a - b)
			.map(([id, use]) => {
				const found = look[kind](id);
				return {
					kind,
					id,
					name: found?.name ? String(found.name) : "?",
					answer: answerOf(found?.fn),
					count: use.count,
					files: [...use.files],
				};
			}),
	);
}
