// SPDX-License-Identifier: GPL-2.0-or-later
// What the game says: into its message window, and into the log of the console.
import { IE, LOG_LEVEL, mainLogger, markupToPlainText, ScriptableType } from "@gemrb-js/engine";

/** A text of the game, or "" with a warning when it cannot be read. */
export const readText = (eng, ref) =>
	eng.prefetchString(ref).catch((error) => {
		mainLogger.event(
			LOG_LEVEL.WARNING,
			"Host",
			{ strRef: ref },
			"prefetchString({}) failed: {}",
			ref,
			error?.message ?? error,
		);
		return "";
	});

/** GemRB's getSpeakerColor and the ladder of RGBAColor.h: the party green, enemies red, the others amber. */
function speakerColor(actor) {
	if (!actor) return "#9aa0b4";
	if (actor.InParty) return "#70e070";
	// getStat is abstract on what is no actor: a trigger throws
	const ea = actor.Type === ScriptableType.ST_ACTOR ? actor.getStat(IE.IE_EA) : 0;
	return ea >= IE.EA_EVILCUTOFF ? "#ff9090" : "#ffd080";
}

const nameOf = (actor) =>
	actor?.getName?.() || actor?.creResRef || (actor?.InParty ? "Party" : "Someone");

/** An actor in a few words, for the data of a log line. */
const inShort = (actor) =>
	actor
		? {
				name: actor.getScriptName?.() || actor.creResRef || actor.getName?.() || "unknown",
				id: actor.getGlobalID?.(),
				area: actor.getCurrentArea?.()?.getScriptName?.(),
			}
		: null;

function logLine(text, actor = null, kind = "game") {
	const name = actor?.getName?.() || actor?.creResRef || actor?.getScriptName?.() || null;
	mainLogger.event(
		LOG_LEVEL.MESSAGE,
		"GameLog",
		{ name, color: speakerColor(actor), kind },
		"{}",
		name ? `${name}: ${text}` : text,
	);
}

/** Text as DisplayMessage colors it (DisplayMessage.cpp:199–221); markup of the engine stays as it is. */
function toMarkup(text, color) {
	if (text.includes("[")) return text;
	const hex = color?.packed?.().toString(16).padStart(8, "0").toUpperCase();
	return hex ? `[p][color=${hex}]${text}[/color][/p]` : `[p]${text}[/p]`;
}

/**
 * Every DisplayMessage goes into the text area "MsgSys" (DisplayMessage.cpp:133–138). That window comes after
 * the first words of a game, so they wait for it. Lines of a conversation get there through the engine's own
 * DialogHandler (DialogHandler.cpp:264–269, 420–431) and are only logged here.
 * @param {object} eng boot result
 * @param {{ travel: (ref: string) => void }} options `travel` hears of a place that is not read yet
 */
export function bindMessages(eng, { travel }) {
	let pane = null;
	const waiting = []; // until `showIn`, which comes with the windows of the game

	eng.onDebugEvent = (event) => {
		if (event.type === "attack-roll") {
			const { attacker, target, roll, rollMod, hit, critical } = event;
			const math = `${roll} ${rollMod < 0 ? "−" : "+"} ${Math.abs(rollMod)} = ${roll + rollMod}`;
			const result = hit ? (critical ? "Critical hit" : "Hit") : "Miss";
			logLine(`${result} against ${nameOf(target)} · Roll ${math}`, attacker, "combat");
		} else if (event.type === "damage" && event.damage > 0) {
			const { target, hitter, damage } = event;
			const from = hitter && hitter !== target ? ` from ${nameOf(hitter)}` : "";
			logLine(`Takes ${damage} damage${from}`, target, "combat");
		} else if (event.type === "travel-unavailable") travel(event.area);
	};

	eng.onDisplayString = (text, actor, presentation) => {
		const markup = toMarkup(text, presentation?.color);
		if (pane) pane.appendMessage(markup);
		else waiting.push(markup);
		const plain = markupToPlainText(text);
		const speaker = inShort(actor);
		mainLogger.event(
			LOG_LEVEL.MESSAGE,
			"DisplayMessage",
			{ speaker, text: plain, presentation: presentation ?? null },
			"{}: {}",
			speaker?.name ?? "-",
			plain,
		);
		// what a place tells is nobody's speech
		if (!presentation?.area && !presentation?.noName) return logLine(plain, actor);
		logLine(plain, null, "system");
		mainLogger.message("WorldMap", "{}", plain);
	};

	eng.onDialogEvent = async (event) => {
		if (event.type === "feedback") {
			const text = await eng.prefetchString(event.constant);
			if (text) logLine(text);
		} else if (event.type === "line") {
			const text = await readText(eng, event.strRef);
			const speaker = inShort(event.entity);
			mainLogger.event(
				LOG_LEVEL.MESSAGE,
				"DialogHandler",
				{ speaker, strRef: event.strRef, reply: Boolean(event.reply), text },
				"{} {}: {}",
				event.reply ? "reply" : "line",
				speaker?.name ?? "-",
				text,
			);
			logLine(text || `#${event.strRef}`, event.entity, "dialog");
		}
	};

	return {
		/** @param {{ appendMessage: (markup: string) => void }} window the windows of the game */
		showIn(window) {
			pane = window;
			for (const markup of waiting.splice(0)) pane.appendMessage(markup);
		},
	};
}
