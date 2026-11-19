// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GameScript/GSUtils.cpp
// Purpose: Resolve BCS variable scope and storage.
// Readiness: 53% (partial)
// Priority: wave 4
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Scoped variable operations from GemRB core/GameScript/GSUtils.cpp.

import { DebugMode, inDebugMode } from "../Debug.js";
import { IE_VARIABLE_SIZE, RESREF_SIZE } from "../ie_types.js";
import { LogLevel } from "../Logging/Logger.js";
import { log as Log, logData } from "../Logging/Logging.js";
import { Point } from "../Region.js";

export class ScriptVariables {
	constructor(game, { noCreate = false, hasKaputz = false } = {}) {
		this.game = game;
		this.noCreate = noCreate;
		this.hasKaputz = hasKaputz;
	}

	/** FindMap/GetMap(index) (Game.cpp:665–683) only looks at loaded areas. */
	#areaLocals(context) {
		if (!this.game) return null;
		const index = this.game.findMap(context);
		return index < 0 ? null : this.game.getMap(index)?.locals;
	}

	/** SetVariable / CheckVariable address decoding (GSUtils.cpp:1753–1795,1803–1854). */
	#address(sender, name, context) {
		let scope = context.slice(0, RESREF_SIZE);
		let key = name;
		if (!scope) {
			scope = name.slice(0, 6);
			key = name.slice(name[6] === ":" ? 7 : 6);
		}
		scope = scope.toUpperCase();
		let vars;
		switch (scope) {
			case "MYAREA":
				vars = sender.getCurrentArea()?.locals;
				break;
			case "LOCALS":
				vars = sender.locals;
				break;
			case "GLOBAL":
				vars = this.game?.locals;
				break;
			default:
				vars = this.hasKaputz && scope === "KAPUTZ" ? this.game?.kaputz : this.#areaLocals(scope);
		}
		return { vars, key: key.slice(0, IE_VARIABLE_SIZE) };
	}

	setVariable(sender, name, value, context = "") {
		const { vars, key } = this.#address(sender, name, context);
		if (!vars) {
			// GSUtils.cpp:1792–1794
			if (inDebugMode(DebugMode.VARIABLES))
				Log(LogLevel.WARNING, "GameScript", "Invalid variable {} {} in SetVariable", context, name);
			return;
		}
		// Port addition: the VARIABLES trace of every successful set (globals are
		// game state; upstream only reports the invalid case above).
		if (inDebugMode(DebugMode.VARIABLES))
			logData(
				LogLevel.DEBUG,
				"Variables",
				{
					scope: context || null,
					name: key,
					value: value >>> 0,
					sender: sender?.getScriptName?.() ?? null,
				},
				"SetVariable {}{} = {}",
				context ? `${context}:` : "",
				key,
				value >>> 0,
			);
		vars.updateOrCreate(key, value >>> 0, this.noCreate);
	}

	/** Null represents an invalid scope. An unset variable in a valid scope reads as zero. */
	checkVariable(sender, name, context = "") {
		const { vars, key } = this.#address(sender, name, context);
		return vars ? (vars.find(key)?.value ?? 0) >>> 0 : null;
	}

	/** SetPointVariable / CheckPointVariable (GSUtils.cpp:1798–1801,1856–1860). */
	setPointVariable(sender, name, point, context) {
		this.setVariable(sender, name, ((point.y & 0xffff) << 16) | (point.x & 0xffff), context);
	}

	checkPointVariable(sender, name, context) {
		const value = this.checkVariable(sender, name, context);
		return value === null ? null : new Point(value & 0xffff, value >>> 16);
	}

	/** VariableExists (GSUtils.cpp:1862–1888). Uses the literal name in every scope. */
	variableExists(sender, name, context = "") {
		const key = name.slice(0, IE_VARIABLE_SIZE);
		return Boolean(
			sender.getCurrentArea()?.locals.find(key) ||
				sender.locals.find(key) ||
				(this.hasKaputz && this.game?.kaputz.find(key)) ||
				this.game?.locals.find(key) ||
				this.#areaLocals(context.slice(0, RESREF_SIZE).toUpperCase())?.find(key),
		);
	}
}
