// port-resolve.mjs — the one home for the upstream-name → port-name resolver.
//
// `port-methods.mjs` (name census) and `port-depth.mjs` (function-body depth
// census) must agree on what "this upstream function is ported" means, or their
// two reports contradict each other. So the resolution layers live here, once:
//
//   1. PascalCase → camelCase (`GetStat` → `getStat`),
//   2. explicit upstream→port renames (`ALIASES`),
//   3. C++ constructors → JS `constructor`,
//   4. behavior folded into another ported function (`FOLDED`, each entry must
//      name where it lives),
//   5. relocation to the GemRB-canonical sibling module (`resolveElsewhere`).
//
// Every layer keeps the number honest in both directions: a relocated or folded
// method counts as present but is still listed for audit, and anything
// unresolved stays a real gap. New layers go here, never in one of the callers.
//
// SPDX-License-Identifier: GPL-2.0-or-later

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

export const ROOT = new URL("..", import.meta.url).pathname;
export const ORACLE = join(ROOT, "_blobs_/gemrb-master/gemrb");

// PascalCase / acronym → camelCase used by the JS port (GetStat → getStat,
// GetHPPercent → getHPPercent, ApplyEffectCopy → applyEffectCopy).
export function toCamel(name) {
	// lowercase a leading run of capitals only when followed by a lowercase
	// (GetStat → getStat) but keep acronym-heavy names (GetHP → getHP).
	const m = name.match(/^([A-Z]+)([A-Z][a-z].*)$/);
	if (m) return m[1].toLowerCase() + m[2];
	return name.charAt(0).toLowerCase() + name.slice(1);
}

// C++ snake_case helper names → the port's camelCase. Opcode plugins are the
// main user: `fx_acid_resistance_modifier` → `fxAcidResistanceModifier`,
// `power_word_stun_iwd2` → `powerWordStunIwd2`. Returns null when the name is
// not snake_case, so callers can keep it out of the candidate list.
export function snakeToCamel(name) {
	if (!/^[a-z0-9]+(?:_[a-z0-9]+)+$/.test(name)) return null;
	return name.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
}

// Genuine upstream→port renames (not camelCase-derivable).
export const ALIASES = {
	QuerySlottip: "querySlotTip", // Interface.cpp:2837 — upstream lowercases the "t" in Slottip
};

// Methods whose behavior lives inside another ported function/file, keyed
// "<upstream file>:<method>". Each entry must name where it lives.
export const FOLDED = {
	"core/Scriptable/Actor.cpp:GetClabIWD2":
		"applyKit resolves the iwd2 kit clab through getIWD2KitIndex + the indexOf row (Actor.js:5231–5236; audit-actor-2026-12-06.md §2)",
	"core/PathFinder.cpp:MakeCircleOffsetTable":
		"TileProps.circleSpans reads the precomputed `circles` table built by plotCircle (PathFinder.cpp:71–78, Geometry.cpp:132–194)",
	"core/PathFinder.cpp:StepCost":
		"PathFinder.fixedDistance is the same floor(COST_SCALE * sqrt(dx*dx+dy*dy) + 0.5), named for its second caller (PathFinder.cpp:90–96)",
	"core/PathFinder.cpp:IsNoOpaqueBlockerOnTheLine":
		"isVisibleLOS walks the same GridRayCast and returns false on SIDEWALL inline (PathFinder.cpp:816–824)",
	"core/Interface.cpp:InitItemTypes":
		"boot.js builds the ItemTypeTable (itemtype + itemdata) instead of Interface::InitItemTypes (Interface.cpp:2676–2700)",
	"plugins/SDLVideo/SDLVideo.cpp:SetSurfacePalette":
		"lives with its only caller: SDLSurfaceSprite2D.updatePaletteForSurface calls the exported SetSurfacePalette (SDLSurfaceSprite2D.cpp:246), the SDL_SetPaletteColors branch (SDLVideo.cpp:486–498)",
	"plugins/SDLVideo/SDL20Video.cpp:SetWindowIcon":
		"BAKE_ICON embeds gemrb-icon.h, generated at configure time from gemrb.png; this port has no such asset and the host owns the window/page icon (SDL20Video.cpp:20–36; drivers' header note)",
	"plugins/TTFImporter/TTFFontManager.cpp:loadFT":
		"the host loader owns the FreeType library: `loadFace` (the platform face seam) initialises it per call, so there is no process-global FT_Library and no PLUGIN_INITIALIZER (TTFFontManager.cpp:20–26)",
	"plugins/TTFImporter/TTFFontManager.cpp:destroyFT":
		"no global library to tear down: the seam frees the face when the font object is dropped (TTFFontManager.cpp:28–35)",
	"plugins/TLKImporter/TlkOverride.cpp:ClaimFreeSegment":
		"no in-place allocator: an override is kept in memory and the whole TOT is rewritten compact on save (serializeAux), so a segment is 'claimed' by appending a chain (TlkOverride.cpp:163–189; decisions r1823)",
	"plugins/TLKImporter/TlkOverride.cpp:ReleaseSegment":
		"released by dropping the entry's bytes: the compact rewrite leaves no free segment behind and writes INVALID_OFFSET as the free-list head (TlkOverride.cpp:191–203; decisions r1823)",
	"plugins/TLKImporter/TlkOverride.cpp:GetAuxHdr":
		"boot reads the save archive's default.toh through the platform filesystem and hands the bytes to Init (TlkOverride.cpp:287–309)",
	"plugins/TLKImporter/TlkOverride.cpp:GetAuxTlk":
		"boot reads the save archive's default.tot; Init ports the size validation itself (TlkOverride.cpp:310–337)",
	"plugins/TTFImporter/TTFFont.cpp:AliasBlank":
		"TTFFont.getGlyph aliases a missing glyph to char 32 inline (TTFFont.cpp:23–27,79–86)",
	"core/Map.cpp:Get":
		"Spawns::Get's function-static singleton has no port: each Map owns its spawns array (spawns are area data, not a global), so there is nothing to fold into — recorded so the row stops pairing with an unrelated `get()` (Map.cpp:52–56)",
	"core/Interface.cpp:LoadGame":
		"boot.js + SaveGameAREExtractor: the whole load path is the boot sequence — the two LoadProgress marks, the ARE extractor, the GAM/WMP importers and the ambient reset (Interface.cpp:2507–2621); the SAV/ARE extraction law lives in core/SaveGameAREExtractor.js",
	"core/Interface.cpp:AbilityTables":
		"GameData.getAbilityTables lazily loads the same six bonus tables and keeps the strmodex 101-row rule (GameData.js:690, Interface.cpp:88–137)",
	"core/Interface.cpp:GetGUIScriptEngine":
		"the GUI-script engine is an injected plugin: boot builds it and Game reads it as services.guiScriptEngine (Interface.cpp:1685, rule 14)",
	"core/Interface.cpp:Main":
		"Interface::Main is the boot sequence, ported as bootEngine() (Interface.cpp:355–640)",
	// The symbol-table setup family: three near-identical per-kind loops upstream,
	// one generic factory in the port. Each entry names the factory and the span it
	// mirrors; the diagnostics are audited in docs/engine/archive/audits/audit-gamescript-2026-12-06.md.
	"core/GameScript/GameScript.cpp:SetupTriggers":
		"generic createOpcodeTable('trigger') loop, ScriptTables.js:107 (GameScript.cpp:1383–1446)",
	"core/GameScript/GameScript.cpp:SetupActions":
		"generic createOpcodeTable('action') loop, ScriptTables.js:107 (GameScript.cpp:1448–1501)",
	"core/GameScript/GameScript.cpp:SetupObjects":
		"generic createOpcodeTable('object') loop, ScriptTables.js:107 (GameScript.cpp:1503–1553)",
	"core/GameScript/GameScript.cpp:SetupOverrideTriggers":
		"applyOverrides, ScriptTables.js:160 (GameScript.cpp:1590–1635)",
	"core/GameScript/GameScript.cpp:SetupOverrideActions":
		"applyOverrides, ScriptTables.js:160 (GameScript.cpp:1555–1588)",
	"core/GameScript/GameScript.cpp:LoadActionFlags":
		"loadActionFlags closure, ScriptTables.js:330 (GameScript.cpp:1341–1370)",
	"core/GameScript/GameScript.cpp:SetupSavedTriggers":
		"applyFlags('svtriobj'), ScriptTables.js:199,345 (GameScript.cpp:1637–1664)",
	"core/GameScript/GameScript.cpp:InitializeObjectIDS":
		"readObjectLayouts, ScriptTables.js:215 (GameScript.cpp:1666–1696)",
	"core/GameScript/GameScript.cpp:InitializeDialogObjectIDS":
		"readObjectLayouts dialog block, ScriptTables.js:232 (GameScript.cpp:1701–1734)",
	"core/GameScript/GameScript.cpp:FindIdentifier":
		"idTargets lookup with the same warning, ScriptTables.js:245 (GameScript.cpp:1300–1311)",
	"core/GameScript/GameScript.cpp:CheckSynonym":
		"the function-identity lookup at ScriptTables.js:148 (GameScript.cpp:1373–1381)",
	"core/GameScript/GameScript.cpp:CheckDeadException":
		"inlined in GameScript.executeAction, GameScript.js:544 (GameScript.cpp:2223–2232)",
	"core/GameScript/GameScript.cpp:CleanupIEScript":
		"no process-global table exists: initializeIEScript returns them and GC owns them (GameScript.cpp:1314–1321,1738)",
	"core/GameScript/GameScript.cpp:PrintAction":
		"no buffer to append to: the trace passes PrintAction's own format string to logData, `Action: {} {}\\nSender: {}` — GameScript.js:605–614 (calls at GameScript.cpp:2278,2287) — and the unknown-action path renders the same text inline, GameScript.js:637",
	// The GUI dispatch/motion helpers are folded into the Window/WindowManager
	// event pass rather than kept as separate functions: the port's dispatch is one
	// method that does the same steps in upstream's order, so a JS twin per C++
	// helper would only split an already-read law (audit-gui-seams-2026-12-07.md,
	// r1930 seam census).
	"core/GUI/Window.cpp:DispatchMouseMotion":
		"inline in Window.dispatchEvent's MouseMove arm — MouseLeave/MouseEnter around the move, the drag-radius and buttonState test, the drag-op start, hoverView last (Window.js:677–701; Window.cpp:361–386)",
	"core/GUI/Window.cpp:DispatchMouseDown":
		"inline in Window.dispatchEvent's MouseDown arm — Focus only for GEM_MB_ACTION outside IgnoreEvents, TrySetFocus, MouseDown, then trackingView/dragOrigin (Window.js:651–667; Window.cpp:388–401)",
	"core/GUI/Window.cpp:DispatchMouseUp":
		"inline in Window.dispatchEvent's MouseUp arm — accepted drop first, then the tracked view (identity or TracksMouseDown), else the target, then #endDrag + trackingView = NULL (Window.js:707–753; Window.cpp:403–419)",
	"core/GUI/Window.cpp:PerformAction":
		"eventHandlers lookup + call under a responder-stack entry — Window.#runEventHandler, reached from close/focusLost/focusGained (Window.js:359–369; Window.cpp:346–354)",
	"core/GUI/Window.cpp:SupportsAction":
		"the `if (!handler) return;` guard at the top of Window.#runEventHandler is Window::SupportsAction (Window.js:360–361; Window.cpp:356–359)",
	"core/GUI/WindowManager.cpp:ScreenPosFromEvent":
		"the controller-mask branch of nextEventWindows: controller events hit-test at mousePos(), everything else at event.pos (WindowManager.js:267–277; WindowManager.cpp:351–358)",
	"core/GUI/View.cpp:DragOp":
		"the DragOp class itself — constructor fields plus the ~DragOp law in dispose(), which every drag clear calls (View.js:70–81; View.cpp:20–28)",
	"core/GUI/TextArea.cpp:KeyEvent":
		"the event monitor SpanSelector.setup registers — reads event.character, not the physical key, then OnKeyPress (TextArea.js:126–137; TextArea.cpp:102–105)",
	"core/GUI/TextSystem/TextContainer.cpp:EraseContent":
		"eraseContentAt / eraseContentRange — parent cleared, layout row dropped, layoutPoint reset, ContentRemoved, then the contents splice; the range form walks with the shrinking end index (TextContainer.js:491–508; TextContainer.cpp:421–441)",
	"core/Map.cpp:Spawns":
		"readSpawnGroups, core/Spawn.js:31 — the spawngrp 2DA reader (Map.cpp:59–83)",
	"core/Map.cpp:MapNote": "the MapNote class constructor, core/Map.js:243 (Map.cpp:144–157)",
	// Renamed: the port returns the out-parameters instead of taking references.
	// GetClabIWD2 stays deliberately unported until Phase 7 (IWD2), so it is NOT
	// folded — the census must keep reporting it.
	"core/Scriptable/Actor.cpp:GetClab":
		"getClabForKitRow, core/CharGen.js:428 — returns {clab, kitclass} instead of out-references (Actor.cpp:716–732)",
	"core/GUI/GameControl.cpp:Formations":
		"the module-level getFormation reader, core/GUI/GameControl.js (GameControl.cpp:43–77)",
	"core/System/VFS.cpp:DirectoryIterator#2":
		"JS has no move constructor: objects are references, so assignment moves the handle and the class re-lists on demand (VFS.cpp:664–676)",
	"core/EffectQueue.cpp:DecreaseEffect":
		"the dec closure inside EffectQueue.resolveEffect's immunity chain, core/EffectQueue.js:1964 (EffectQueue.cpp:764–771)",
	"core/Game.cpp:CastOnRest":
		"castOnRest, core/Rest.js:30 — the wounded-priority selection loop (Game.cpp:2027–2134)",
	"core/Game.cpp:CastOnRestHealingAmount": "estimateHealing, core/Rest.js:17 (Game.cpp:2014–2024)",
	"core/Game.cpp:HealingResource":
		"the {caster, ref, amount, count} records core/Rest.js builds (Game.cpp:44–45)",
	"core/Game.cpp:Injured": "the {actor, needed} targets core/Rest.js sorts (Game.cpp:56–60)",
	"core/Game.cpp:AddJournalEntry":
		"Journal.addJournalEntry + its #notify feedback path, core/Journal.js:73 (Game.cpp:1029–1098)",
	"core/Scriptable/Actor.cpp:OfType":
		"the local ofType helper inside Map::updateScripts' bump check, Actor.js:3560 (Actor.cpp:5521–5537)",
};

// Every JS module's source, for relocations outside the ledger target.
let engineSources = null;
export function engineTree() {
	if (engineSources) return engineSources;
	engineSources = new Map();
	const walk = (dir) => {
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			const full = join(dir, entry.name);
			if (entry.isDirectory()) walk(full);
			else if (entry.name.endsWith(".js")) {
				engineSources.set(
					relative(join(ROOT, "packages/engine/src"), full),
					readFileSync(full, "utf8"),
				);
			}
		}
	};
	walk(join(ROOT, "packages/engine/src"));
	return engineSources;
}

// Where else in the engine is `name` defined? Returns the first few relative paths.
export function resolveElsewhere(name, target) {
	const hits = [];
	const re = new RegExp(
		`^(?:\\t(?:async\\s+|static\\s+|get\\s+|set\\s+)?#?|(?:export\\s+)?(?:async\\s+)?function\\s+|(?:export\\s+)?const\\s+)${name}\\s*[(=]`,
		"m",
	);
	for (const [rel, src] of engineTree()) {
		if (target.includes(rel)) continue;
		if (re.test(src)) hits.push(rel);
		if (hits.length >= 3) break;
	}
	return hits;
}

// The primary class name for a source file (Actor.cpp → Actor, Map.cpp → Map).
export function classNameFor(rel) {
	const base = rel
		.split("/")
		.pop()
		.replace(/\.cpp$/, "");
	return base;
}

// Does the JS target file declare a `constructor(`? (port-methods filters the
// keyword from jsMethods, so C++ `Class::Class` needs a direct check.)
export function hasConstructor(target) {
	for (const part of target.split("+").map((s) => s.trim())) {
		const jsPath = join(ROOT, part);
		if (!existsSync(jsPath)) continue;
		if (/^\tconstructor\s*\(/m.test(readFileSync(jsPath, "utf8"))) return true;
	}
	return false;
}
