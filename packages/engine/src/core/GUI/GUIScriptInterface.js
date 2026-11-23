// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/GUIScriptInterface.cpp core/GUI/GUIScriptInterface.h
// Purpose: GUIScriptInterface implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Scripting access into the GUI (the Python side's window/alias lookup). The
// registry itself is the already-ported ScriptEngine GUIDict
// (core/ScriptEngine.cpp:11–37); this module resolves GUI scripting groups.

import { LogLevel } from "../Logging/Logger.js";
import { log as Log } from "../Logging/Logging.js";
import { ScriptEngine, ScriptingRef } from "../ScriptEngine.js";

/** ViewScriptingRef (GUIScriptInterface.h:14–26) — a View alias for one group.
 * Deviation: ScriptingClass() (the Python proxy class id) is not ported; our
 * GUIScripts are JS modules with no proxy classes. */
export class ViewScriptingRef extends ScriptingRef {
	constructor(view, id, group) {
		super(view, id);
		this._group = group;
	}

	/** ScriptingGroup (ScriptEngine.h:34) — the group this alias was registered under. */
	scriptingGroup() {
		return this._group;
	}
}

/** WindowScriptingRef (GUIScriptInterface.h:41–65) — the Window flavor, created
 * by Window::CreateScriptingRef (Window.cpp:707–710). Deviation: the ScriptingClass()
 * and Clone() overrides are not ported; our JS virtual createScriptingRef keeps
 * the ref subclass through ReplaceScriptingRef without a C++ clone virtual. */
export class WindowScriptingRef extends ViewScriptingRef {
	/** GetWindow (GUIScriptInterface.h:61–64). */
	getWindow() {
		return this.getObject();
	}
}

/** ControlScriptingRef (GUIScriptInterface.h:66–120) — the Control flavor, created
 * by Control::CreateScriptingRef (Control.cpp:347–350). Deviation: ScriptingClass()
 * is the Python proxy selector only, not ported (JS GUIScripts need no proxies). */
export class ControlScriptingRef extends ViewScriptingRef {
	/** GetControl (GUIScriptInterface.h:115–118). */
	getControl() {
		return this.getObject();
	}
}

// Port seam for core->GetDictionary() (Interface.cpp:2009–2013): the GUI
// variable store that controls bind to (radio/checkbox/slider/scrollbar
// state). Upstream reaches it through the core singleton; here the host
// installs the same Map it exposes to the GUI scripts, and headless runs use
// a private Map until one is installed.
let guiDictionary = new Map();

/** Install the GUI variable dictionary (the host's engine dictionary). */
export function setGuiDictionary(map) {
	guiDictionary = map ?? new Map();
}

/** Interface::GetDictionary (Interface.cpp:2009–2013). */
export function getGuiDictionary() {
	return guiDictionary;
}

/** GUIScriptInterface::GetWindow (core/GUI/GUIScriptInterface.cpp:39–43) — only
 * WindowScriptingRefs resolve (the C++ dynamic_cast filter). */
export function getWindow(id = 0, group = "") {
	const ref = ScriptEngine.getScriptingRef(group, id);
	return ref instanceof WindowScriptingRef ? ref.getObject() : null;
}

/** GUIScriptInterface::GetViews (core/GUI/GUIScriptInterface.cpp:45–57) — every
 * view aliased into a scripting group, in registration order. */
export function getViews(group) {
	const views = [];
	for (const def of ScriptEngine.getScriptingGroup(group).values()) {
		views.push(def.getObject());
	}
	return views;
}

/** View.AddAlias (plugins/GUIScript/GUIScript.cpp:1087–1107, GemRB_View_AddAlias)
 * — alias a view into a group; Overwrite=true evicts the incumbent first. */
export function viewAddAlias(view, group, controlId = 0, overwrite = false) {
	if (overwrite) {
		const existing = ScriptEngine.getScriptingRef(group, controlId);
		if (existing) {
			existing.getObject().removeScriptingRef(existing);
		}
	}
	return view.assignScriptingRef(controlId, group);
}

/** RegisterScriptableWindow (core/GUI/GUIScriptInterface.cpp:81–87) — the pack
 * alias GUIFactory::CreateWindow (GUIFactory.cpp:14–22) gives every CHU window.
 * Upstream asserts this is the first alias; we log instead (rule 12). */
export function registerScriptableWindow(win, pack, id) {
	if (!win) return null;
	if (win.firstScriptingRef()) {
		Log(LogLevel.WARNING, "GUI", "Window alias {} {} registered over an existing alias", pack, id);
	}
	return win.assignScriptingRef(id, pack);
}
