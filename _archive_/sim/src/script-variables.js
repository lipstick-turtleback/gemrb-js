// SPDX-License-Identifier: GPL-2.0-or-later

import { Action, Trigger } from "@grb/core";
import { TYPE } from "./constants.js";
import { info } from "./log.js";

function resolveAddress(record, owner, world) {
	let name = record.str0 ?? "";
	let scope = record.str1?.toUpperCase();
	// GSUtils.cpp:1753–1795,1803–1854: BCS packs the scope into the
	// first six characters. Dialog text and synthetic records pass it separately.
	if (!scope && (record instanceof Action || record instanceof Trigger)) {
		scope = name.slice(0, 6).toUpperCase();
		name = name.slice(name[6] === ":" ? 7 : 6);
	}
	if (!name) return null;
	name = name.toUpperCase();
	if (!scope || scope === "0" || (scope === "LOCALS" && owner === world)) {
		scope = "GLOBAL";
	}
	if (scope === "LOCALS" && owner?.type !== TYPE.AREA) {
		return owner ? { name, localOwner: owner } : null;
	}
	if (scope === "MYAREA" || scope === "LOCALS") {
		scope = (owner === world ? world.currentMap : owner?.map)?.id?.toUpperCase();
	}
	if (scope === "GLOBAL" || world.maps?.some((map) => map.id.toUpperCase() === scope)) {
		return { name, scope };
	}
	return null;
}

/** An unset key is zero. An invalid scope has no value. */
export function readScriptVariable(record, owner, world) {
	const address = resolveAddress(record, owner, world);
	if (!address) return undefined;
	const { name, scope, localOwner } = address;
	const value = localOwner
		? localOwner.scriptVariables?.get(name)
		: world.getVariable?.(name, scope);
	return (value ?? 0) >>> 0;
}

export function writeScriptVariable(record, owner, world, value) {
	const address = resolveAddress(record, owner, world);
	if (!address) return;
	const { name, scope, localOwner } = address;
	const word = value >>> 0;
	if (localOwner) {
		localOwner.scriptVariables ??= new Map();
		const previous = localOwner.scriptVariables.get(name);
		localOwner.scriptVariables.set(name, word);
		info(
			"Vars",
			"LOCALS:{} on {} = {} (was {})",
			name,
			localOwner.globalId,
			word,
			previous ?? "unset",
		);
	} else {
		world.setVariable?.(name, scope, word);
	}
}
