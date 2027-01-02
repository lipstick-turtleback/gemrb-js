// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: a part of boot.js, which stands in for the constructor of `Interface` and its globals.
// Lines for the log about scripts, conversations and shops.

import { LOG_LEVEL, logTo } from "@gemrb-js/formats/core/Logging/MainLogger.js";

/** JSON-friendly reference to a scriptable for log payloads (never the live object). */
export function logRef(scr) {
	if (!scr) return null;
	return {
		name: scr.getScriptName?.() || scr.creResRef || scr.getName?.() || "unknown",
		id: scr.getGlobalID?.(),
		area: scr.getCurrentArea?.()?.getScriptName?.() ?? null,
	};
}

const refName = (scr) => logRef(scr)?.name ?? "-";

/**
 * Project the structured onDebugEvent seam into the log (mechanics/runtime/logging.md):
 * each event type → (level, owner, message, data). attack-roll and damage are
 * not here — Actor.js logs them at the upstream Log(COMBAT, "Attack"/"Actor")
 * sites (Actor.cpp:7542–7704, 4604).
 */
export function logDebugEvent(logger, event) {
	const L = LOG_LEVEL;
	switch (event?.type) {
		case "door":
			return logTo(
				logger,
				L.MESSAGE,
				"Door",
				`${refName(event.door)} ${event.open ? "opened" : "closed"}`,
				{
					door: logRef(event.door),
					open: event.open,
				},
			);
		case "door-lock":
			return logTo(
				logger,
				L.MESSAGE,
				"Door",
				`${refName(event.door)} ${event.locked ? "locked" : "unlocked"}`,
				{
					door: logRef(event.door),
					locked: event.locked,
				},
			);
		case "region-click":
		case "region-enter":
			return logTo(
				logger,
				L.MESSAGE,
				"InfoPoint",
				`${event.type} ${refName(event.region)} by ${refName(event.actor)}`,
				{
					region: logRef(event.region),
					actor: logRef(event.actor),
				},
			);
		case "travel-unavailable":
			return logTo(logger, L.MESSAGE, "Map", `destination ${event.area} not loaded yet — loading`, {
				category: "travel",
				area: event.area,
				actor: logRef(event.actor),
			});
		case "script-travel-failed":
			return logTo(logger, L.WARNING, "GSUtils", `scripted area transfer to ${event.area} failed`, {
				category: "travel",
				area: event.area,
				actor: logRef(event.actor),
			});
		case "actor-area-changed":
			return logTo(
				logger,
				L.MESSAGE,
				"Map",
				`${refName(event.actor)} moved ${event.source?.getScriptName?.() ?? "?"} → ${event.destination?.getScriptName?.() ?? "?"}`,
				{
					actor: logRef(event.actor),
					from: event.source?.getScriptName?.() ?? null,
					to: event.destination?.getScriptName?.() ?? null,
				},
			);
		case "party-joined":
			return logTo(
				logger,
				L.MESSAGE,
				"Party",
				`${refName(event.actor)} joined (slot ${event.slot})`,
				{
					actor: logRef(event.actor),
					slot: event.slot,
				},
			);
		case "party-left":
			return logTo(logger, L.MESSAGE, "Party", `${refName(event.actor)} left`, {
				actor: logRef(event.actor),
			});
		default:
			return false;
	}
}

/** Project DialogHandler's GUI events into the log (owner DialogHandler, category dialog). */
export function logDialogEvent(logger, ev, handler) {
	const L = LOG_LEVEL;
	const dlg = handler?.dlg?.resRef ?? null;
	switch (ev?.type) {
		case "state":
			return logTo(
				logger,
				L.MESSAGE,
				"DialogHandler",
				`${dlg ?? "dialog"} state ${ev.index} with ${refName(ev.target)}`,
				{
					dialog: dlg,
					state: ev.index,
					target: logRef(ev.target),
				},
			);
		case "line":
			return logTo(
				logger,
				L.DEBUG,
				"DialogHandler",
				`${ev.reply ? "reply" : "line"} #${ev.strRef} by ${refName(ev.entity)}`,
				{
					dialog: dlg,
					strRef: ev.strRef,
					reply: ev.reply,
					entity: logRef(ev.entity),
				},
			);
		case "options":
			return logTo(logger, L.DEBUG, "DialogHandler", `${ev.options?.length ?? 0} options`, {
				dialog: dlg,
				options: ev.options?.map(({ index, strRef }) => ({ index, strRef })),
			});
		case "ended":
			return logTo(logger, L.MESSAGE, "DialogHandler", `${dlg ?? "dialog"} ended`, { dialog: dlg });
		default:
			return false;
	}
}

/**
 * Log every StoreSession transaction (the port's GUISTORE.py role): Store owner
 * for trade, Steal owner for StealPressed. Failures (`ok:false`) are warnings
 * with their reason, so nothing a store refuses passes silently.
 */
export function logStoreSession(logger, ref, session) {
	for (const op of [
		"buy",
		"sell",
		"sellSelected",
		"steal",
		"identify",
		"rentRoom",
		"buyDrink",
		"buyCure",
	]) {
		const fn = session[op];
		if (typeof fn !== "function") continue;
		session[op] = (...args) => {
			const res = fn.apply(session, args);
			const owner = op === "steal" ? "Steal" : "Store";
			const who = args[0] && typeof args[0] === "object" ? refName(args[0]) : null;
			const level = res?.ok
				? LOG_LEVEL.MESSAGE
				: res?.reason === "caught"
					? LOG_LEVEL.MESSAGE
					: LOG_LEVEL.WARNING;
			logTo(
				logger,
				level,
				owner,
				`${ref} ${op}(${args.filter((a) => typeof a !== "object").join(", ")})${who ? ` by ${who}` : ""}: ${res?.ok ? "ok" : `failed (${res?.reason})`}`,
				{
					store: ref,
					op,
					args: args.map((a) => (a && typeof a === "object" ? logRef(a) : a)),
					result: res,
				},
			);
			return res;
		};
	}
	return session;
}
