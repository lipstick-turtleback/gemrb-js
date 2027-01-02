// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: no upstream counterpart — the scripts Icewind Dale II has of its own. They come before the shared
// ones of the same name, as GUIScripts/iwd2/ does on Python's search path (GUIScript.cpp:13266).

import * as AbilitiesIwd2Gui from "./Abilities.js";
import * as AlignmentIwd2Gui from "./Alignment.js";
import * as AppearanceIwd2Gui from "./Appearance.js";
import * as CharGenIwd2Gui from "./CharGen.js";
import * as CharGen2Iwd2Gui from "./CharGen2.js";
import * as CharGen3Iwd2Gui from "./CharGen3.js";
import * as CharGen4Iwd2Gui from "./CharGen4.js";
import * as CharGen5Iwd2Gui from "./CharGen5.js";
import * as CharGen6Iwd2Gui from "./CharGen6.js";
import * as CharGen7Iwd2Gui from "./CharGen7.js";
import * as CharGen8Iwd2Gui from "./CharGen8.js";
import * as CharGen9Iwd2Gui from "./CharGen9.js";
import * as CharOverviewIwd2Gui from "./CharOverview.js";
import * as ClassIwd2Gui from "./Class.js";
import * as CSoundIwd2Gui from "./CSound.js";
import * as EnemyIwd2Gui from "./Enemy.js";
import * as FeatsIwd2Gui from "./Feats.js";
import * as GameIwd2Gui from "./Game.js";
import * as GenderIwd2Gui from "./Gender.js";
import * as GUIINVIwd2Gui from "./GUIINV.js";
import * as GUIJRNLIwd2Gui from "./GUIJRNL.js";
import * as GUILOADIwd2Gui from "./GUILOAD.js";
import * as GUIRECIwd2Gui from "./GUIREC.js";
import * as GUISPLIwd2Gui from "./GUISPL.js";
import * as GUIWORLDIwd2Gui from "./GUIWORLD.js";
import * as ImportFileIwd2Gui from "./ImportFile.js";
import * as LoadScreenIwd2Gui from "./LoadScreen.js";
import * as MessageWindowIwd2Gui from "./MessageWindow.js";
import * as NameIwd2Gui from "./Name.js";
import * as OptionsIwd2Gui from "./Options.js";
import * as QuitGameIwd2Gui from "./QuitGame.js";
import * as RaceIwd2Gui from "./Race.js";
import * as SkillsIwd2Gui from "./Skills.js";
import * as SongsIwd2Gui from "./Songs.js";
import * as SPPartyIwd2Gui from "./SPParty.js";
import * as SPParty2Iwd2Gui from "./SPParty2.js";
import * as SPPartyFormationIwd2Gui from "./SPPartyFormation.js";
import * as SpellsIwd2Gui from "./Spells.js";
import * as StartIwd2Gui from "./Start.js";
import * as SubRacesIwd2Gui from "./SubRaces.js";

export const IWD2_MODULES = Object.freeze({
	// iwd2/QuitGame.py:10–12 is a pure hand-off to the shared death window, where bg2's
	// QuitGame quits and then chooses DemoEnd/Start by the QuitGame3 var.
	QuitGame: QuitGameIwd2Gui,
	// iwd2/Game.py asks for protagonist mode 2 (bg2 asks for 1), sets the save-dir token
	// before the message window, and upgrades saves straight to expansion 3.
	Game: GameIwd2Gui,
	// iwd2/Songs.py is IWD2-only: it lists the MUSIC table (songs instead of credits) on the
	// GUIMOVIE window. Nothing else in the tree loads MUSIC.
	Songs: SongsIwd2Gui,
	// iwd2/Start.py is the main menu itself: no campaign chooser (bg2's Start.py picks
	// SoA/ToB), a SaveDir of mpsave, the defend default bar and New Game → SPParty.
	Start: StartIwd2Gui,
	// iwd2/SPParty.py is what that menu's New Game loads: the party.ini list, whose
	// Done hands over to SPParty2 (or SPPartyFormation for the first entry).
	SPParty: SPPartyIwd2Gui,
	// iwd2/SPParty2.py — the create-then-form second half of that select.
	SPParty2: SPParty2Iwd2Gui,
	// iwd2/SPPartyFormation.py — where chargen ends: the six slots, the review sheet over
	// the formation window, and EnterGame (equipping the new party first).
	SPPartyFormation: SPPartyFormationIwd2Gui,
	// The first three chargen pages of IWD2's chain (CharOverview.py:18–28 step order):
	// gender (two radio pairs on one variable), race (RACETEXT rows and the subrace
	// branch) and alignment (ALIGNMNT decides which buttons are live).
	Gender: GenderIwd2Gui,
	Race: RaceIwd2Gui,
	Alignment: AlignmentIwd2Gui,
	// iwd2/SubRaces.py — what Race hands over to when SUBRACES.PURE_RACE is non-zero:
	// four buttons (the pure race + three named subraces) that all bind `Race`.
	SubRaces: SubRacesIwd2Gui,
	// iwd2/Class.py — the class/kit page the "Class" step opens: two passes over the
	// same buttons, the first from `clsrcreq` and the second from the picked class's kits.
	Class: ClassIwd2Gui,
	// iwd2/Appearance.py — the colour page: the paperdoll seeded from the chosen
	// portrait, in the IWD2 "G11" stance, saved only by Done.
	Appearance: AppearanceIwd2Gui,
	// iwd2/ImportFile.py — the overview's Import button: a .CHR list that creates the
	// picked character straight into the chargen slot.
	ImportFile: ImportFileIwd2Gui,
	// iwd2/CSound.py — the voice-set page: CHR_SOUNDS in the window, CHARSND order for
	// the previews, and the gender's first set preselected.
	CSound: CSoundIwd2Gui,
	// iwd2/GUILOAD.py — the load window over `mpsave`: five rows redrawn from the save
	// list, each row carrying its own index in the button value.
	GUILOAD: GUILOADIwd2Gui,
	// iwd2/GUIWORLD.py — IWD2's own world overlay: the pack places the continue button
	// (the shared file moves it under the message pane), GS_DIALOG refreshes the pane's
	// control status, and the death reason travels in `QuitGame1` because IWD2 alone has
	// a plot-critical death window (`Actor.cpp:5784–5787` asks for it by name).
	GUIWORLD: GUIWORLDIwd2Gui,
	// iwd2/GUIINV.py — IWD2's own inventory window: the transposed ground slots, four
	// colour pickers, portrait 84, the removed info label and the four quick-weapon radios.
	GUIINV: GUIINVIwd2Gui,
	// iwd2/GUISPL.py — the spellbook: the book radios, the memorised page, the book-spell page,
	// the three sub-windows and the memorise/unmemorise transactions. Keymap row
	// `Spellbook GUISPL ToggleSpellBookWindow` (unhardcoded/shared.js:755) now resolves.
	GUISPL: GUISPLIwd2Gui,
	// iwd2/GUIJRNL.py — the chapter diary only: no section radios, no sort toggle and no
	// note editor (bg2's copy has all three), and the date stamp publishes `GAMEDAY`
	// where bg2's publishes `GAMEDAYS`.
	GUIJRNL: GUIJRNLIwd2Gui,
	// iwd2/Abilities.py — the ability points of a new hero; iwd2/Enemy.py — the hated race of a ranger, which the
	// "Skills" step opens before the skills (CharOverview.py:25).
	Abilities: AbilitiesIwd2Gui,
	Enemy: EnemyIwd2Gui,
	// iwd2/Skills.py, iwd2/Feats.py — the two level-up pages that spend points; then
	// iwd2/Spells.py, the spell step: a dispatcher (nothing to pick goes straight on to the
	// record sheet) rather than a window of its own.
	Skills: SkillsIwd2Gui,
	Feats: FeatsIwd2Gui,
	Spells: SpellsIwd2Gui,
	// iwd2/LoadScreen.py — the load screen on the way into a game: areaload picture,
	// GTRBPSK2 skull and a pause as the window closes.
	LoadScreen: LoadScreenIwd2Gui,
	// iwd2/Name.py — the chargen name page: the only one with no CharOverview dependency.
	Name: NameIwd2Gui,
	// iwd2/CharOverview.py — the shared chargen frame every chargen window builds on.
	CharOverview: CharOverviewIwd2Gui,
	// iwd2/CharGen.py … CharGen8.py — the eight chargen step pages, in walking order:
	// the base creature, then gender, race, class/kit, alignment, the rolled abilities,
	// the hated race and the appearance. Each one is a couple of stat writes plus
	// CharOverview.UpdateOverview(n); bg2's same-named pages are a different flow.
	CharGen: CharGenIwd2Gui,
	CharGen2: CharGen2Iwd2Gui,
	CharGen3: CharGen3Iwd2Gui,
	CharGen4: CharGen4Iwd2Gui,
	CharGen5: CharGen5Iwd2Gui,
	CharGen6: CharGen6Iwd2Gui,
	CharGen7: CharGen7Iwd2Gui,
	CharGen8: CharGen8Iwd2Gui,
	// iwd2/GUIREC.py — the record sheet. Slice 1 is the window-free core (exportable, ECL,
	// next-level xp, the bonus-spell matrix, favoured class/enemy, the text builders); the
	// panes, the help window and the level-up windows follow in later rounds.
	GUIREC: GUIRECIwd2Gui,
	// iwd2/CharGen9.py — the last chargen page: it finalises the character (resistances,
	// saves, hp, gold, level, biography) and hands over to SPPartyFormation, and owns
	// the GUICG 51 bio editor. bg2's CharGen9 only shows the overview.
	CharGen9: CharGen9Iwd2Gui,
	// iwd2/Options.py — GUIOPT 13 with the keyboard button, reached from Start's
	// Options and the only page that disables the STARTWIN alias while it is up.
	Options: OptionsIwd2Gui,
	// iwd2/MessageWindow.py — not a variant of the shared file: IWD2 loads the whole bottom
	// HUD itself (windows 0, 1 and 7) and swaps the two text areas between them when a
	// dialogue starts. `iwd2/Game.py`'s `import MessageWindow` resolves here because GemRB
	// puts the game's own dir first on sys.path (GUIScript.cpp:13253–13266), and
	// Interface.cpp:752's UpdateControlStatus call resolves through this table.
	MessageWindow: MessageWindowIwd2Gui,
});
