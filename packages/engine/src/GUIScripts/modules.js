// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: no upstream counterpart — the scripts every game can fall back on, by the name the engine
// calls them with. GemRB finds a script by its file name on Python's search path; here a table does it
// (plugins/GUIScript/ScriptModules.js). A game's own scripts are in the modules.js of its folder.

import * as ActionsWindowGui from "./ActionsWindow.js";
import * as AutodetectBg2Gui from "./Autodetect.js";
import * as AutodetectBg1Gui from "./bg1/Autodetect.js";
import * as CharGenGui from "./CharGen.js";
import * as CharGen2Gui from "./CharGen2.js";
import * as CharGen3Gui from "./CharGen3.js";
import * as CharGen4Gui from "./CharGen4.js";
import * as CharGen5Gui from "./CharGen5.js";
import * as CharGen6Gui from "./CharGen6.js";
import * as CharGen7Gui from "./CharGen7.js";
import * as CharGen8Gui from "./CharGen8.js";
import * as CharGen9Gui from "./CharGen9.js";
import * as CharGenEndGui from "./CharGenEnd.js";
import * as ClockGui from "./Clock.js";
import * as CommonWindowGui from "./CommonWindow.js";
import * as ConsoleGui from "./Console.js";
import * as ContainerGui from "./Container.js";
import * as DemoEndGui from "./DemoEnd.js";
import * as DevSetupGui from "./DevSetup.js";
import * as DevStartGui from "./DevStart.js";
import * as AutodetectDemoGui from "./demo/Autodetect.js";
import * as ExportFileGui from "./ExportFile.js";
import * as GameGui from "./Game.js";
import * as GUICG1Gui from "./GUICG1.js";
import * as GUICG2Gui from "./GUICG2.js";
import * as GUICG3Gui from "./GUICG3.js";
import * as GUICG4Gui from "./GUICG4.js";
import * as GUICG5Gui from "./GUICG5.js";
import * as GUICG6Gui from "./GUICG6.js";
import * as GUICG7Gui from "./GUICG7.js";
import * as GUICG8Gui from "./GUICG8.js";
import * as GUICG9Gui from "./GUICG9.js";
import * as GUICG10Gui from "./GUICG10.js";
import * as GUICG13Gui from "./GUICG13.js";
import * as GUICG15Gui from "./GUICG15.js";
import * as GUICG19Gui from "./GUICG19.js";
import * as GUICG22Gui from "./GUICG22.js";
import * as GUICG23Gui from "./GUICG23.js";
import * as GUICG24Gui from "./GUICG24.js";
import * as GUICommonGui from "./GUICommon.js";
import * as GUICommonWindowsGui from "./GUICommonWindows.js";
import * as GUIINVGui from "./GUIINV.js";
import * as GUIJRNLGui from "./GUIJRNL.js";
import * as GUILOADGui from "./GUILOAD.js";
import * as GUIMAGui from "./GUIMA.js";
import * as GUIMGGui from "./GUIMG.js";
import * as GUIMOVIEGui from "./GUIMOVIE.js";
import * as GUIOPTGui from "./GUIOPT.js";
import * as GUIPortraitCommonGui from "./GUIPortraitCommon.js";
import * as GUIPRGui from "./GUIPR.js";
import * as GUIRECGui from "./GUIREC.js";
import * as GUISAVEGui from "./GUISAVE.js";
import * as GUISONGSGui from "./GUISONGS.js";
import * as GUISTOREGui from "./GUISTORE.js";
import * as GUIWORLDGui from "./GUIWORLD.js";
import * as ImportFileGui from "./ImportFile.js";
import * as ImportGameGui from "./ImportGame.js";
import * as AutodetectIwdGui from "./iwd/Autodetect.js";
import * as AutodetectIwd2Gui from "./iwd2/Autodetect.js";
import { IWD2_MODULES } from "./iwd2/modules.js";
import { IWDEE_MODULES } from "./iwdee/modules.js";
import * as LoadScreenGui from "./LoadScreen.js";
import * as LUCommonGui from "./LUCommon.js";
import * as MenuWindowGui from "./MenuWindow.js";
import * as MessageWindowGui from "./MessageWindow.js";
import * as PartyReformGui from "./PartyReform.js";
import * as PortraitWindowGui from "./PortraitWindow.js";
import * as AutodetectPstGui from "./pst/Autodetect.js";
import { PST_MODULES } from "./pst/modules.js";
import * as QuitGameGui from "./QuitGame.js";
import * as StartGui from "./Start.js";
import * as Start2Gui from "./Start2.js";
import * as StartOptGui from "./StartOpt.js";
import * as TextScreenGui from "./TextScreen.js";
import * as AutodetectTestGui from "./test/Autodetect.js";

// GUIScript modules Interface::HandleEvents calls by name (RunFunction). Only the
// loop-driven ones land here; the rest reach the host via guiHooks/binding seams.
export const SHARED_MODULES = Object.freeze({
	// Interface.cpp:859–860 runs Console.OnLoad when the game is entered; the window comes from the
	// shared unhardcoded `console.chu` (Console.py:12–31), so it exists for every install.
	Console: ConsoleGui,
	Container: ContainerGui,
	ExportFile: ExportFileGui,
	GUILOAD: GUILOADGui,
	Start: StartGui,
	Start2: Start2Gui,
	// Port addition (mechanics/runtime/boot-order.md §3): the dev quickstart, GemRB's demo/Start.py +
	// demo/SetupGame.py chain, armed by a host dev entry in place of Start.
	DevStart: DevStartGui,
	DevSetup: DevSetupGui,
	Game: GameGui,
	MessageWindow: MessageWindowGui,
	GUIWORLD: GUIWORLDGui,
	// Game::LoadMap's StartLoadScreen/SetLoadScreen (Game.cpp:861)
	LoadScreen: LoadScreenGui,
	// Interface.cpp:720/:725 EF_SELECTION/EF_UPDATEANIM callbacks (GUIScript.cpp
	// RunFunction); functions take the GUI svc (boot's dialogGuiSvc extras).
	GUICommonWindows: GUICommonWindowsGui,
	// Character generation scripts, loaded by name from SetNextScript
	// (Interface.cpp:889–893); each OnLoad takes the GemRB facade services.
	CharGen: CharGenGui,
	CharGen2: CharGen2Gui,
	CharGen3: CharGen3Gui,
	CharGen4: CharGen4Gui,
	CharGen5: CharGen5Gui,
	CharGen6: CharGen6Gui,
	CharGen7: CharGen7Gui,
	CharGen8: CharGen8Gui,
	CharGen9: CharGen9Gui,
	CharGenEnd: CharGenEndGui,
	GUICG1: GUICG1Gui,
	GUICG10: GUICG10Gui,
	GUICG2: GUICG2Gui,
	GUICG22: GUICG22Gui,
	GUICG23: GUICG23Gui,
	GUICG24: GUICG24Gui,
	ImportFile: ImportFileGui,
	ImportGame: ImportGameGui,
	GUICG3: GUICG3Gui,
	GUICG4: GUICG4Gui,
	GUICG5: GUICG5Gui,
	GUICG6: GUICG6Gui,
	GUICG7: GUICG7Gui,
	GUICG8: GUICG8Gui,
	GUICG9: GUICG9Gui,
	GUIPortraitCommon: GUIPortraitCommonGui,
	GUICG15: GUICG15Gui,
	GUICG19: GUICG19Gui,
	GUICG13: GUICG13Gui,
	// RunFunction targets outside the chargen/loop set (audit w6-guiopt F1/F2/F5/F12
	// + w6-guimg G1): the options/quit-message window (Interface.cpp:1103 calls
	// GUIOPT.OpenQuitMsgWindow), the movie list, the save window, the start-menu
	// options, and the mage/sequencer window (fxCreateContingency/fxCreateSpellSequencer
	// call GUIMG.OpenSequencerWindow via Interface.js runGUI).
	GUIOPT: GUIOPTGui,
	GUIMOVIE: GUIMOVIEGui,
	GUISAVE: GUISAVEGui,
	MenuWindow: MenuWindowGui,
	GUICommon: GUICommonGui,
	GUIMG: GUIMGGui,
	// w8 V1: the modules the engine itself dispatches to by name (Interface::HandleEvents
	// EF_* flags, Game/GameControl/Actor RunFunction call sites). They were ported but
	// unregistered, so every dispatch logged "not available" and no-oped.
	PortraitWindow: PortraitWindowGui, // Interface.cpp:729 EF_PORTRAIT UpdatePortraitWindow
	ActionsWindow: ActionsWindowGui, // Interface.cpp:739 EF_ACTION UpdateActionsWindow
	GUIMA: GUIMAGui, // Interface.cpp:758 EF_SHOWMAP ShowMap + GameControl.cpp:2530 ToggleMapWindow + OpenTravelWindow
	GUISTORE: GUISTOREGui, // Interface.cpp:774 EF_OPENSTORE OpenStoreWindow
	TextScreen: TextScreenGui, // Interface.cpp:804 EF_TEXTSCREEN StartTextScreen
	PartyReform: PartyReformGui, // Game.cpp:1673 party-overflow OpenReformPartyWindow
	Clock: ClockGui, // Game.cpp:1448 UpdateClock
	GUIINV: GUIINVGui, // GameControl.cpp:2528 ToggleInventoryWindow
	GUIREC: GUIRECGui, // records window (keymap/SetNextScript rows)
	GUIPR: GUIPRGui, // priest spellbook window
	GUIJRNL: GUIJRNLGui, // journal window
	GUISONGS: GUISONGSGui, // song/sound options window (GUIOPT row)
	LUCommon: LUCommonGui, // Actor.cpp:6259 ApplyFeats
	CommonWindow: CommonWindowGui, // keymap Hide_Interface / Right_Interface rows
	// w9-GUISC-2: the remaining `SetNextScript` targets in the tree. Start2.py:22
	// binds the main menu's Options button to StartOpt, and TextScreen.py:185's
	// finale path sets QuitGame, which hands over to DemoEnd on the demo build.
	StartOpt: StartOptGui, // Start2.py:22 SetNextScript("StartOpt")
	QuitGame: QuitGameGui, // TextScreen.py:185, QuitGame.py:10
	DemoEnd: DemoEndGui, // QuitGame.py:14 SetNextScript("DemoEnd")
});

/**
 * The scripts of each game folder, tried before the shared ones (`sys.path` order, GUIScript.cpp:13266).
 * A script is in its folder only when its Python original differs between games; the shared ones are
 * bg2's. Keyed by folder, which the installation registry names (data/installations.js `scripts`).
 */
export const GAME_MODULES = Object.freeze({
	iwd2: IWD2_MODULES,
	iwdee: IWDEE_MODULES,
	pst: PST_MODULES,
});

/**
 * The per-game `Autodetect` modules `GameType=auto` runs: all seven the pinned checkout ships
 * (`GUIScripts/<dir>/Autodetect.py`). GUIScript.cpp:13277–13304 walks the directories and runs
 * each body; a hint replaces the winner only when strictly heavier (GUIScript.cpp:12699), so
 * on a tie the first directory wins. The keys keep the checkout's alphabetical order for
 * that tie, though no two shipped bodies can tie on one install (AUTODET-1, r2183). Each
 * entry probes the file dictionary `AutodetectCommon` built from the game path and adds a
 * weighted hint. The flat directory is BG2's, the way every other bg2 script is flat.
 */
export const AUTODETECT_MODULES = Object.freeze({
	// bg1/Autodetect.py — the three shared start-up files, priority 80.
	bg1: AutodetectBg1Gui,
	bg2: AutodetectBg2Gui,
	// demo/Autodetect.py — GemRB's GPL demo (three PNG screens + riddler.dlg), priority 110.
	demo: AutodetectDemoGui,
	// iwd/Autodetect.py — EXPTABLE/MUSIC on top of the shared files: iwd 90, or how 95 with
	// CHMB1A1.BAM and TRACKING.2DA.
	iwd: AutodetectIwdGui,
	iwd2: AutodetectIwd2Gui,
	// pst/Autodetect.py — START.CHU + STARTPOS/STARTARE.2DA and the three PST-only files
	// VAR.VAR, RESDATA.INI, BEAST.INI, for a priority-100 hint.
	pst: AutodetectPstGui,
	// test/Autodetect.py — PALETTE0.PNG (listed twice upstream), priority 110.
	test: AutodetectTestGui,
});
