// DisplayStringCore port — the one funnel every script message goes
// through (core/GameScript/GSUtils.cpp:468–521). The flag int decides the
// routes (constants.js DS_*): DS_CONSOLE hands the string to the message
// log (GemRB: displaymsg->DisplayString[Name] — a GUI object, our host
// seam `world.onDisplayString`), DS_HEAD|DS_AREA write the per-scriptable
// overhead bubble (OverHeadText). Audio (char sound channel, DS_CONST/
// DS_SILENT) is mocked: no playback, flags preserved on the wire.
//
// Deviations documented in-file: (1) the Subtitles dictionary console echo
// (GSUtils.cpp:476–479) is skipped — BG2 runs Subtitles=ON and the host
// decides presentation from flags, no user-dictionary gate exists yet;
// (2) the PST ONSCREEN_TEXT append branch (:505–517) never exists in BG2.
// SPDX-License-Identifier: GPL-2.0-or-later

import { DS_AREA, DS_CONSOLE, DS_HEAD } from "./constants.js";
import { describeActor } from "./debug-label.js";
import { dbg, info } from "./log.js";

/** An strref is "not real" exactly where GemRB tests `== INVALID` (-1). */
export function isRealStrRef(strref) {
	return typeof strref === "number" && strref >= 0;
}

/**
 * @param {object} world world/game object (carries gameTime + the
 *   onDisplayString sink injected by the host)
 * @param {object} target the scriptable the message belongs to (GemRB
 *   resolves the action's object operand to this; falls back to Sender)
 * @param {{ strref?: number, text?: string, flags: number, param?: number }} msg text is an
 *   optional pre-resolved string (host/tests convenience); the wire keeps
 *   strrefs numeric. `param` mirrors Game::DisplayConstantStringValue
 *   (DisplayMessage.cpp:274–280): the value that DisplayFormatValue
 *   (`[p][color=…]{}: {}[/color][/p]`, DisplayMessage.cpp:26) appends after
 *   the resolved TLK text. The sim never formats text (rule 5: the host is
 *   the view), so the number rides the payload and the host renders
 *   `"{text}: {param}"`; the GOLD/XPCHANGE color is host presentation.
 */
export function displayStringCore(world, target, { strref, text, flags, param }) {
	// GSUtils.cpp:470 — nothing to show and no sound → drop silently.
	if (!isRealStrRef(strref) && !text) return;

	// GSUtils.cpp:476–479: with subtitles on (BG2 default), overhead speech
	// also reaches the message window when the sender is visible — so the
	// player reads every on-screen NPC replica, while far-away spam is
	// skipped. With fog disabled the map reports everything visible.
	if (
		world.subtitles &&
		(flags & DS_HEAD) !== 0 &&
		target?.pos &&
		world.currentMap?.isVisible?.(target.pos)
	) {
		flags |= DS_CONSOLE;
	}

	// One line per displayed text: the console route is an event the player
	// "hears" (MESSAGE), the bubble route an observation (DEBUG). GemRB
	// shows these in its GUI message window; the log keeps the same trace.
	const shown = text ?? `strref:${strref}${param !== undefined ? ` = ${param}` : ""}`;
	const console = (flags & DS_CONSOLE) !== 0;
	const head = (flags & (DS_HEAD | DS_AREA)) !== 0;
	if (console) {
		// GemRB's ownerless console lines — DisplayConstantStringValue
		// (DisplayMessage.cpp:274, the HC-string chatter like GotGold and
		// LostItem) — carry no actor prefix; print the same shape for a
		// null target instead of "null says".
		if (target) {
			info("Display", "{} says (console, flags {}): {}", describeActor(target), flags, shown);
		} else {
			info("Display", "(console, flags {}): {}", flags, shown);
		}
	} else if (head) {
		dbg("Display", "{} overhead (flags {}): {}", describeActor(target), flags, shown);
	}

	// GSUtils.cpp:491–501: the console route. GemRB picks DisplayString vs
	// DisplayStringName from DS_NONAME (DisplayMessage.cpp:110–149) — the
	// host reads flags instead, so it gets the exact same information the
	// GUI would.
	if ((flags & DS_CONSOLE) !== 0) {
		world.onDisplayString?.({ owner: target, strref, text, flags, param });
	}

	// GSUtils.cpp:497: overhead bubble. The write itself is the
	// OverHeadText::SetText port on Scriptable (OverHeadText.cpp:21–28):
	// empty invalidates (hides), BG2 always replaces slot 0.
	// since = gameTime in world ticks (10 Hz); the view computes
	// ms = ticks*100 for the 6000 ms life (OverHeadText.cpp:103–136).
	if ((flags & (DS_HEAD | DS_AREA)) !== 0) {
		target.setOverHeadText?.({ strref, text, since: world.gameTime });
	}
}
