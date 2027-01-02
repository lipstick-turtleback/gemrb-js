// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: a part of boot.js, which stands in for the constructor of `Interface` and its globals.
// The state behind the bindings of GUIScript.cpp: whose inventory is open, which tokens are set, how options are kept.

import { getChannelByName, SFXChannel } from "@gemrb-js/formats/core/Audio/AudioSettings.js";
import { ieStrRef } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { LOG_LEVEL, logTo } from "@gemrb-js/formats/core/Logging/MainLogger.js";
import { STRING_FLAGS } from "@gemrb-js/formats/core/StringMgr.js";
import { PY_NONE_AS_INT } from "../core/GUI/GUIScriptInterface.js";
import {
	getFont,
	getResourceDirectory,
	getCurrentContainer as interfaceGetCurrentContainer,
	setEventFlag,
} from "../core/Interface.js";
import {
	getJournalEntry,
	getJournalSize,
	runRestScripts as guiRunRestScripts,
	setJournalEntry,
	updateJournalNote,
} from "../plugins/GUIScript/GUIScript.js";

/** @param {object} boot what `bootEngine` has by then; what comes or changes later is read from it at each use */
export function createGuiScriptModule(boot) {
	const {
		actorServices,
		audioSettings,
		audioSvc,
		cache,
		characterConfig,
		closeCurrentContainer,
		coreGameControl,
		dictionary,
		displaymsg,
		game,
		gameData,
		gameRef,
		getString,
		hf,
		logger,
		palettes16At,
		refreshActorConfig,
		registry,
		restPartyScript,
		scriptCoreSeams,
		setCurrentContainer,
		setTokenSeam,
		timeStruct,
		userProfilePath,
		writeCharacterExport,
	} = boot;

	const guiScript = {
		...scriptCoreSeams,
		hasFeature: hf,
		displaymsg,
		applySpell: (ref, target, caster, level) =>
			actorServices.applySpell(ref, target, caster, level),
		log: (msg) => logTo(logger, LOG_LEVEL.MESSAGE, "GUIScript", msg),
		// the inventory entry points (DragItem … SetItemIcon, GUIScript.cpp)
		gameData,
		getGame: () => gameRef.game,
		// Control_SetFont (GUIScript.cpp:2553–2573) also runs through svc.gs.
		getFont: (ref) => getFont(ref) ?? cache.peekBamFont?.(ref) ?? null,
		/** GemRB.GetString (GUIScript.cpp:4054 area) — `PARSE_ARGS(args, "O|i")` with
		 * `flags = 0`, then `core->GetString(strref, STRING_FLAGS(flags))`
		 * (Interface.cpp:1354–1373). The flag word is *not* optional upstream: NONE is what
		 * lets the core apply the dictionary's "Strref On" and the ALL_STRINGS_TAGGED
		 * feature (Interface.cpp:1359–1367). The seam used to drop the argument entirely, so
		 * the core received `undefined` and, on a game without ALL_STRINGS_TAGGED, computed
		 * `flags | undefined` — a NaN flag word that silently lost "Strref On". */
		getString: (ref, flags = STRING_FLAGS.NONE) => getString(ref, flags),
		setCurrentContainer,
		/** Interface::GetCurrentContainer/CloseCurrentContainer (Interface.cpp:3480–3495)
		 * for the ported Container.py bindings (PartyID 0 = the current container). */
		getCurrentContainer: () => interfaceGetCurrentContainer(),
		closeCurrentContainer,
		// EffectQueue::ResolveEffect (EffectQueue.cpp:2268–2272) — the GUI scripts resolve
		// named EffectRefs (fx_learn_spell_ref, GUIScript.cpp:102, 9181) through the
		// opcode registry, exactly as the C++ plugin's Globals singleton does.
		resolveEffect: (ref) => registry.resolveEffect(ref),
		/** Interface::GetResourceDirectory (Interface.cpp:2272–2310) — the GUI
		 * TextArea_ListResources seam (GUIScript.cpp:4637–4712). */
		getResourceDirectory: (type, profile = false) =>
			getResourceDirectory(
				{ config: characterConfig, hasFeature: hf, userProfilePath },
				type,
				profile,
			),
		getLocalizedSoundDirectory: (type) =>
			getResourceDirectory(
				{ config: characterConfig, hasFeature: hf, userProfilePath },
				type,
				false,
				true,
			),
		/** GemRB.PlaySound (GUIScript.cpp:3753–3778) — the named channel builds its preset
		 * with `ConfigPresetScreenAction(channel)` (or `ConfigPresetByChannel` when a position
		 * is given) and plays through **Play**, not the speech source. The port ran the speech
		 * source with the Dialog preset and handed the raw object into a channel-name
		 * parameter, so the channel volume collapsed to the `>= COUNT` fallback (AUD-F1, P2,
		 * r2111: measured 89 vs the oracle's 128 at Volume Voices=70). */
		playSound: (ref, channel, pos = null) => {
			let config = audioSettings.configPresetScreenAction(SFXChannel.GUI);
			if (channel) {
				const index = getChannelByName(channel);
				config =
					pos && (pos.x || pos.y)
						? audioSettings.configPresetByChannel(index, pos)
						: audioSettings.configPresetScreenAction(index);
			}
			return audioSvc.playback.play(ref, config);
		},
		// Interface::WriteCharacter (Interface.cpp:3778–3809); the host may redirect
		// the user-profile dir and the file write (platform filesystem boundary).
		writeCharacter: writeCharacterExport,
		setToken: setTokenSeam,
		/** GemRB.GetVar (GUIScript.cpp:4054–4075) / SetVar (GUIScript.cpp:3956–3977) — the GUI
		 * variable dictionary controls bind to. Python None round-trips through
		 * the `Py_NoneAsInt` magic (GUIScript.cpp:3925): SetVar(None) stores
		 * -12345 and GetVar answers None (null) for it or a missing key. */
		getVar: (name) => {
			const value = dictionary.get(String(name));
			return value === undefined || value === PY_NONE_AS_INT ? null : value;
		},
		setVar: (name, value) => {
			dictionary.set(
				String(name),
				value === null || value === undefined ? PY_NONE_AS_INT : Number(value) | 0,
			);
			refreshActorConfig();
		},
		/** GemRB.SetGlobal (GUIScript.cpp:4128–4155) — write a script variable in an explicit
		 * scope: GLOBAL (and KAPUTZ/area names) need no sender, LOCALS/MYAREA resolve the
		 * GameControl's last actor or the current area exactly like the binding, and a missing
		 * runtime is a logged refusal (rule 12). */
		setGlobal: (name, context, value) => {
			const variables = boot.script?.runtime?.variables ?? null;
			if (!variables?.setVariable) {
				Log(LogLevel.ERROR, "GUIScript", "SetGlobal: no script runtime for {}", name);
				return null;
			}
			const ctx = String(context ?? "");
			let sender = null;
			if (ctx === "MYAREA" || ctx === "LOCALS") {
				sender = coreGameControl?.getLastActor?.() ?? game?.getCurrentArea?.() ?? null;
				if (!sender) {
					Log(LogLevel.ERROR, "GUIScript", "SetGlobal: no sender for {} {}", ctx, name);
					return null;
				}
			}
			variables.setVariable(sender, String(name), Number(value) | 0, ctx);
			return null;
		},
		/** GemRB.GetGameVar (GUIScript.cpp:4176–4184) — GLOBAL game variables. */
		getGameVar: (name) => (gameRef.game?.getGlobal(String(name).toUpperCase(), 0) ?? 0) >>> 0,
		// GemRB.GetGameTime (GUIScript.cpp:4793–4800) is SECONDS: GameTime divided by
		// core->Time.defaultTicksPerSec. The internal fx/effect services keep the raw tick
		// count (their consumers compare ticks), so only the GUI binding converts.
		getGameTime: () =>
			Math.trunc((gameRef.game?.gameTime ?? 0) / (timeStruct.defaultTicksPerSec || 15)),
		/** The journal bindings (GUIScript.cpp:5003–5139). New user text is
		 * allocated through core->GetNextStrRef + UpdateString, i.e. the TLK
		 * override table. */
		getJournalSize: (chapter, section = -1) => getJournalSize(gameRef.game, chapter, section),
		getJournalEntry: (chapter, index, section = -1) =>
			getJournalEntry(gameRef.game, chapter, index, section),
		setJournalEntry: (refOrText, section = -1, chapter = -1, feedback = ieStrRef.INVALID) =>
			setJournalEntry(gameRef.game, refOrText, section, chapter, feedback, (text) =>
				boot.tlkImporter.updateString(ieStrRef.INVALID, text),
			),
		updateJournalNote: (ref, chapter, text) =>
			updateJournalNote(gameRef.game, ref, chapter, text, (strRef, content) =>
				boot.tlkImporter.updateString(strRef, content),
			),
		getPalette16: (idx) => palettes16At(idx)?.colors ?? null,
		setEventFlag: (flag) => {
			setEventFlag(flag);
		},
		/** GemRB.RestParty (GUIScript.cpp:11617–11655) — the dict the Rest button's
		 * law consumes (MenuWindow.py:315–333): check first, return { Error, ErrorMsg,
		 * Cutscene }. ErrorMsg is a StrRef; the caller displays it. */
		restParty: (flags, dream, hp) => restPartyScript(flags, dream, hp),
		runRestScripts: () => guiRunRestScripts(guiScript),
		/** GemRB.DisplayString (GUIScript.cpp:12072–12087): strref + Color → the
		 * message window with STRING_FLAGS::SOUND (:12084), the colour arriving
		 * through ColorFromPy (PythonConversions.cpp:16–39; the ported scripts hold
		 * Color constants, MenuWindow.py:331 passes ColorRed). */
		displayString: (ref, color) => displaymsg.displayStringRef(ref, color, STRING_FLAGS.SOUND),
		/** Interface::GetKeyMap (Interface.h:492) — the installation keymap the
		 * GUIScripts' SetHotKey(name) resolves (GUIScript.cpp:2973). Declared below;
		 * the getter runs only after boot. */
		get keyMap() {
			return boot.keyMap;
		},
		/** The GUIScript-side RunFunction: SetHotKey(name) repointed a button's
		 * OnPress at its keymap function (GUIScript.cpp:2987–2997), so clicking the
		 * button runs the same row the key does. */
		runKeymapFunction: (moduleName, functionName, button) =>
			boot.runKeymapFunction(moduleName, functionName, button),
	};
	return guiScript;
}
