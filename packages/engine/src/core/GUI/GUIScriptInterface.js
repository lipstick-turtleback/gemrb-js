// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/GUIScriptInterface.cpp core/GUI/GUIScriptInterface.h
// Purpose: GUIScriptInterface implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Scripting access into the GUI (the Python side's window/alias lookup). The
// registry itself is the already-ported ScriptEngine GUIDict
// (core/ScriptEngine.cpp:11–37); this module resolves GUI scripting groups.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ScriptEngine, ScriptingRef, scriptingRefCast } from "../ScriptEngine.js";

/** ViewScriptingRef (GUIScriptInterface.h:19–31) — a View alias for one group.
 * Deviation: ScriptingClass() (the Python proxy class id) is not ported; our
 * GUIScripts are JS modules with no proxy classes. */
export class ViewScriptingRef extends ScriptingRef {
	constructor(view, id, group) {
		super(view, id);
		this._group = group;
		this.scope = view.manager ?? view.window?.manager;
	}

	/** ScriptingGroup (ScriptEngine.h:35) — the group this alias was registered under. */
	scriptingGroup() {
		return this._group;
	}
}

/** WindowScriptingRef (GUIScriptInterface.h:45–69) — the Window flavor, created
 * by Window::CreateScriptingRef (Window.cpp:707–710). Deviation: the ScriptingClass()
 * and Clone() overrides are not ported; our JS virtual createScriptingRef keeps
 * the ref subclass through ReplaceScriptingRef without a C++ clone virtual. */
export class WindowScriptingRef extends ViewScriptingRef {
	/** GetWindow (GUIScriptInterface.h:61–64). */
	getWindow() {
		return this.getObject();
	}
}

/** ControlScriptingRef (GUIScriptInterface.h:70–124) — the Control flavor, created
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
/**
 * `Py_NoneAsInt` (GUIScript.cpp:3924) — the int32 a Python None becomes when it
 * reaches the dictionary. `GemRB.SetVar(name, None)` stores this, and every reader
 * that casts to `ieDword` (Interface.cpp:1927's `DialogChoose`, GUIScript.cpp:4061's
 * `GetVar`) sees the raw −12345 bit pattern, NOT a "missing" sentinel. A JS `null`
 * would compare unequal to -2/-3 and `null >>> 0 === 0`, i.e. it would silently
 * become option 0 — the defect found in the dialog continue window (found-issues
 * DLG-1). One home for the constant so no call site re-invents it.
 */
export const PY_NONE_AS_INT = -12345;

let guiDictionary = new Map();

// Port seam for core->HasFeature (Interface.cpp:1397–1400, Label.cpp:39,61): the live feature
// table every control can reach, even before it is parented to a window. The host installs
// it from the active WindowManager (Interface.setWindowManager), the same shape as the GUI
// dictionary seam below.
let labelFeatureProvider = null;

/** Install the LOWER_LABEL_TEXT feature source (the engine's `core->HasFeature`). */
export function setLabelFeatureProvider(hasFeature) {
	labelFeatureProvider = hasFeature ?? null;
}

/** The installed `core->HasFeature`, or null when no manager is attached yet. */
export function labelFeature(flag) {
	return labelFeatureProvider?.(flag) ?? false;
}

/** Install the GUI variable dictionary (the host's engine dictionary). */
export function setGuiDictionary(map) {
	guiDictionary = map ?? new Map();
}

/** Interface::GetDictionary (Interface.cpp:2010–2014). */
export function getGuiDictionary() {
	return guiDictionary;
}

/** GUIScriptInterface::GetWindow (core/GUI/GUIScriptInterface.cpp:39–43) — only
 * WindowScriptingRefs resolve (the C++ dynamic_cast filter). */
export function getWindow(id = 0, group = "", manager) {
	const ref = ScriptEngine.getScriptingRef(group, id, manager);
	return ref instanceof WindowScriptingRef ? ref.getObject() : null;
}

/** GemRB.GetView (plugins/GUIScript/GUIScript.cpp:1129–1159) with a string alias
 * — any view alias in the group with that id; the id defaults to 0. */
export function getScriptingView(group, id = 0, manager) {
	return ScriptEngine.getScriptingRef(group, id, manager)?.getObject() ?? null;
}

/** GUIScriptInterface::GetViews (core/GUI/GUIScriptInterface.cpp:45–57) — every
 * view aliased into a scripting group, in registration order. */
export function getViews(group) {
	const views = [];
	// GUIScriptInterface.cpp:45–57 iterates ScriptingDefinitions, a
	// std::map<ScriptingId, …> — ascending scripting-id order, not
	// registration order.
	for (const def of [...ScriptEngine.getScriptingGroup(group).entries()]
		.sort((a, b) => a[0] - b[0])
		.map(([, d]) => d)) {
		views.push(def.getObject());
	}
	return views;
}

/** View.AddAlias (plugins/GUIScript/GUIScript.cpp:1087–1107, GemRB_View_AddAlias)
 * — alias a view into a group; Overwrite=true evicts the incumbent first. */
export function viewAddAlias(view, group, controlId = 0, overwrite = false) {
	if (overwrite) {
		const scope = view.manager ?? view.window?.manager;
		const existing = ScriptEngine.getScriptingRef(group, controlId, scope);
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

// ScriptingId is uint64_t (ScriptEngine.h:20); the composite control key packs
// the window id into the upper 32 bits and marks the low word as a control id.
const CTRL_ID_MASK = 0xffffffffn;
const WIN_ID_SHIFT = 32n;
const CTRL_ID_FLAG = 0x8000000000000000n;
const CONTROL_GROUP = "Control";

/** ModifiedCtrlIdForWin (GUIScriptInterface.cpp:10–19) — control ids registered
 * on a window use the window's scripting group and a composite 64-bit key so
 * that control 0 on window 0 differs from a raw id-0 view. A windowless control
 * keeps its plain id in the global "Control" group. */
export function modifiedCtrlIdForWin(id, winref) {
	if (!winref) return id;
	const ctrlId = BigInt(id) & CTRL_ID_MASK;
	return ctrlId | (BigInt(winref.Id) << WIN_ID_SHIFT) | CTRL_ID_FLAG;
}

/** GetControlRef (GUIScriptInterface.cpp:21–36) — resolve through the window's
 * scripting group when one is given. Upstream's cast to ControlScriptingRef is
 * unchecked here (the registry only holds refs assigned by the GUI side). */
export function getControlRef(id, win) {
	let group = CONTROL_GROUP;
	let key = id;
	if (win) {
		const winref = win.firstScriptingRef();
		if (winref) {
			group = winref.scriptingGroup();
			key = modifiedCtrlIdForWin(id, winref);
		}
	}
	return ScriptEngine.getScriptingRef(group, key, win?.firstScriptingRef()?.scope);
}

/** GetControl (GUIScriptInterface.cpp:33–37). */
export function getControl(id, win) {
	return scriptingRefCast(getControlRef(id, win));
}

/** RegisterScriptableControl (GUIScriptInterface.cpp:59–79) — alias a control
 * under its window's pack (composite key), or globally as a bare "Control".
 * ControlID keeps the plain lower-32-bit id (`(ieDword) id`, cpp:72) while the
 * registry key carries the composite. An `existing` alias is replaced in place. */
export function registerScriptableControl(ctrl, id, existing = null) {
	if (!ctrl) return null;
	let group = CONTROL_GROUP;
	let key = id;
	const win = ctrl.window;
	if (win) {
		const winref = win.firstScriptingRef();
		if (winref) {
			key = modifiedCtrlIdForWin(id, winref);
			group = winref.scriptingGroup();
		}
	}
	ctrl.controlId = Number(BigInt(key) & CTRL_ID_MASK);
	return existing
		? ctrl.replaceScriptingRef(existing, key, group)
		: ctrl.assignScriptingRef(key, group);
}
