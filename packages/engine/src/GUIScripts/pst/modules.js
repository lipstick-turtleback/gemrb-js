// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: no upstream counterpart — the scripts Planescape: Torment has of its own. They come before the shared
// ones of the same name, as GUIScripts/pst/ does on Python's search path (GUIScript.cpp:13266).

import * as ClockPstGui from "./Clock.js";
import * as FloatMenuWindowPstGui from "./FloatMenuWindow.js";
import * as GamePstGui from "./Game.js";
import * as GuiInvPstGui from "./GUIINV.js";
import * as GuiJrnlPstGui from "./GUIJRNL.js";
import * as GuiLoadPstGui from "./GUILOAD.js";
import * as GuiMaPstGui from "./GUIMA.js";
import * as GuiMgPstGui from "./GUIMG.js";
import * as GuiOptPstGui from "./GUIOPT.js";
import * as GuiPrPstGui from "./GUIPR.js";
import * as GuiRecPstGui from "./GUIREC.js";
import * as GuiSavePstGui from "./GUISAVE.js";
import * as GuiWorldPstGui from "./GUIWORLD.js";
import * as LoadScreenPstGui from "./LoadScreen.js";
import * as MazePstGui from "./Maze.js";
import * as MessageWindowPstGui from "./MessageWindow.js";
import * as NewLifePstGui from "./NewLife.js";
import * as PortraitWindowPstGui from "./PortraitWindow.js";
import * as QuitGamePstGui from "./QuitGame.js";
import * as StartPstGui from "./Start.js";

export const PST_MODULES = Object.freeze({
	QuitGame: QuitGamePstGui,
	// pst/GUIREC.py — the record sheet: the window (GUIREC 3), the information and
	// biography pages (5, 12) and the level-up page (4) with the accept and the
	// specialisations. `GetStatOverview`/`GetCharacterHeader` are the shared builders.
	GUIREC: GuiRecPstGui,
	// pst/GUIOPT.py — the options pages: the "peacock tail" main window (it pauses once and
	// force-saves the config), the video/audio/gameplay/feedback/autopause modals, the
	// load/quit questions (the Load Game label is whitespace-squished), the key map
	// (GUIKEYS 0, data-driven pages) and the movie list (GUIMOVIE 0).
	GUIOPT: GuiOptPstGui,
	// pst/Clock.py — PST's dial, not the shared CGEAR/CDIAL one: the WMTIME animation, an
	// unpause-on-press, and the three CLOCK_* tokens of a 12-hour game day.
	Clock: ClockPstGui,
	// pst/PortraitWindow.py — GUIWORLD:1 with six `portrait`-bound slots, the FILLBAR HP bar
	// (clipped picture or "hp / max" text, per slot's `Health Bar Settings` bit) and the
	// two-portrait state animation. The shared PortraitWindow.py is the BG2/EE pane instead.
	PortraitWindow: PortraitWindowPstGui,
	// pst/GUIWORLD.py — the dialog Continue/End button lives on MSGWIN control 0 (strrefs
	// 34602/34603, press copying DialogOption into DialogChoose) and pack window 27 is the
	// thirteen-button formation picker. Both files import each other upstream; the port keeps
	// that cycle.
	// pst/FloatMenuWindow.py — the right-click wheel (GUIWORLD 3) for PST's HAS_FLOAT_MENU:
	// seven modes over five slot buttons, a pause + selection-handler hijack, and OnClose
	// *using* whatever slot was selected (item, weapon or spell).
	FloatMenuWindow: FloatMenuWindowPstGui,
	GUIWORLD: GuiWorldPstGui,
	// pst/MessageWindow.py — PST's own bottom HUD: it loads windows 0, 2 and 7 itself rather
	// than taking the host's pane, shifts the portrait window 16 px left, replaces (not ORs)
	// the message text area's flag word, and paints the party's gold into label 0x10000003
	// whenever a dialog flag is up.
	MessageWindow: MessageWindowPstGui,
	// pst/Game.py — EnterGame sets the party size and the protagonist mode, then hands to PST's
	// own HUD; CheckKarachUpgrade is Dak'kon's blade upgrade, run by Actions.cpp with three
	// arguments (which is what made the `Game` dispatch drop them a bug).
	Game: GamePstGui,
	// pst/Start.py — the three-movie intro chain, the single START window 0 menu (New Life,
	// Resume, Quit + Escape), the fixed 640×30 version label on FONTDLG and `Main.mus`; the Quit
	// press is a grey-shadowed modal START window 3.
	Start: StartPstGui,
	// pst/Maze.py + maze_defs.py — the modron maze generator: a random spanning tree over the 8×8
	// table (4/6/8 per difficulty, 5/12/20 traps), then per-area exit rewiring the first time a
	// room is entered.
	Maze: MazePstGui,
	// pst/GUIINV.py — the avslots-driven sheet: 46 remapped slots (SlotMap from the
	// character's SPECIFIC row), the 0-based ItemButton var, the blue/red stack border
	// pair, the ten ground buttons and PST's own OnAutoEquip dustman-robe hack.
	GUIINV: GuiInvPstGui,
	// pst/GUIMA.py — GUIMA:3 (BG2's page is GUIMAP:2): the authored note editor is
	// control 4, linked to a map control built around it and reparented under it, with
	// the MAPNAME row as the name label; the travel pane is GUIWMAP:0 under WIN_PSTWMAP.
	GUIMA: GuiMaPstGui,
	// pst/GUILOAD.py — its own four-row page, not the shared binder: cancel 46, load 14–17,
	// delete 18–21, previews 1–4, portraits from 22, scrollbar 13, labels 0x10000004/0x10000008,
	// and every row button carrying its row in the `LoadIdx` dictionary variable.
	GUILOAD: GuiLoadPstGui,
	// pst/GUIMG.py — not the shared 837-line sorcerer book: the plain 12-memorized / 20-known
	// grid on controls 2–13 / 14–33, level arrows on 0/1, the info window GUIMG:4 and the
	// unmemorize confirmation GUIMG:6.
	GUIMG: GuiMgPstGui,
	// pst/GUIPR.py — the priest twin of pst/GUIMG: 12 memorized on 2–13 (border +
	// `Memorized` binding, re-installed each redraw), 20 known on 14–33 whose values the
	// draw writes, levels 0–5, the visibility gate, info window GUIPR:4 and confirm GUIPR:6.
	GUIPR: GuiPrPstGui,
	// pst/GUISAVE.py — the load page's twin with one extra "new game" row: cancel 46, save
	// 14–17 (`SaveIdx`), delete 18–21, previews 1–4, portraits 22+i*6+j, detail window 1,
	// delete question on window 3 (the page is hidden, not shadowed), and both windows toggling.
	GUISAVE: GuiSavePstGui,
	// pst/GUIJRNL.py — no chapters, sections or user entries: quests and beasts are recomputed
	// from quests.ini/beasts.ini on every open, and the log prints the last 250 chapter-0
	// entries with a day counter from the YEARS table.
	GUIJRNL: GuiJrnlPstGui,
	// pst/NewLife.py — PST's chargen page as GUICG 0: 21 points over six stats clamped to
	// 9…18 with the 18/xx STR ladder, and the same page reused for TNO's level-up (pool =
	// the level difference, limits 25, Cancel disabled).
	NewLife: NewLifePstGui,
	// pst/LoadScreen.py — PST's load screen: no loadhint table at all, the game's own
	// STR_LOADMOS mosaic or one of three random families by screen kind (GUILS/GUISG/
	// GUIDS10), and the GSKULOFF→GSKULON skull on the bar's EndReached.
	LoadScreen: LoadScreenPstGui,
});
