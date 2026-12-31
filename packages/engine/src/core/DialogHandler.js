// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/DialogHandler.cpp core/DialogHandler.h
// Purpose: DialogHandler implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// GemRB core/DialogHandler.{h,cpp}. Presentation crosses the emit seam as
// state, string references and option indices. The host projects them to UI.

import { BitOp, GFFlags } from "@gemrb-js/formats/core/globals.js";
import { ieStrRef } from "@gemrb-js/formats/core/ie_types.js";
import { Point } from "@gemrb-js/formats/core/Region.js";
import { STRING_FLAGS } from "@gemrb-js/formats/core/StringMgr.js";
import {
	DLG_TR_FINAL,
	DLG_TR_IMMEDIATE,
	DLG_TR_JOURNAL,
	DLG_TR_SOLVED,
	DLG_TR_TRIGGER,
	DLG_TR_UNSOLVED,
} from "@gemrb-js/formats/plugins/DLGImporter/DLGImporter.js";
import { ScriptableType } from "./Core.js";
import { GUIColors } from "./DisplayMessage.js";
import { GAME_TOB } from "./Game.js";
import { ownAction } from "./GameScript/GSUtils.js";
import { ACF_REALLOW_SCRIPTS } from "./GameScript/ScriptFlags.js";
import { ControlAction } from "./GUI/Control.js";
import {
	DF_FREEZE_SCRIPTS,
	DF_IN_DIALOG,
	DF_INTERACT,
	DF_OPENCONTINUEWINDOW,
	DF_OPENENDWINDOW,
	DF_POSTPONE_SCRIPTS,
	DF_TALKCOUNT,
	DF_UNBREAKABLE,
} from "./GUI/GameControlDefs.js";
import { COLOR_TYPE } from "./GUI/TextArea.js";
import { EventFlags } from "./Interface.js";
import { JournalSection } from "./Journal.js";
import { IF } from "./Scriptable/Scriptable.js";

const DIALOG_MOVE_SPEED = 75; // DialogHandler.cpp:25
// GE_DIM_SPOKEN_CHOICES — the GUIEnhancements bit that turns on the dimming of replies already
// picked (DialogHandler.cpp:379–380, GUIDefines.py:332).
const GE_DIM_SPOKEN_CHOICES = 128;
const CS_DIALOG = 8; // Game.h:72
const { ST_ACTOR } = ScriptableType;
const sameRef = (a, b) => a.toLowerCase() === b.toLowerCase();
const asActor = (entity) => (entity?.Type === ST_ACTOR ? entity : null);

export class DialogHandler {
	constructor({
		game,
		gameControl,
		runtime,
		loadDialog,
		// core->GetGame()->journal at call time (DialogHandler.cpp:35–48); the getter below
		// resolves it, so a `Game#reset()` journal swap cannot leave this handler writing into
		// the previous game's book (JRNL-STALE-1). An explicit journal (tests) still wins.
		journal = null,
		loadTable = () => null,
		dictionary = new Map(),
		emit = () => {},
		setCircleSize = () => {},
		toggleViewsEnabled = () => {},
		setCutSceneMode = () => {},
		setEventFlag = () => {},
		// Interface::GetMessageTextArea (Interface.cpp:3034–3036) — GetControl<TextArea>("MsgSys", 0).
		// DialogHandler.cpp:273–279,442–453 append the dialogue lines through it;
		// displaymsg->DisplayStringName carries the speaker markup (DisplayMessage.cpp:23–28).
		getMessageTextArea = () => null,
		// displaymsg->GetSpeakerColor (DisplayMessage.cpp) for the option-install
		// SetColor(speakerColor, COLOR_SELECTED) at DialogHandler.cpp:457
		getSpeakerColor = () => null,
		// displaymsg->GetColor (DisplayMessage.h:18–47) — the TA_LB_SPOKEN tint the options of an
		// already-picked reply carry (DialogHandler.cpp:195–202).
		getColor = () => null,
		displayStringNameRef = () => {},
		getString = () => "",
		// GUIWORLD callbacks the pump and EndDialog run (Interface.cpp:1929–1960,
		// DialogHandler.cpp:168): DialogStarted / NextDialogState / OpenContinue… /
		// DialogEnded.
		runGUIScript = () => {},
	}) {
		// w10 GS-6: set once a real MsgSys text area has been seen, so a later null is the
		// upstream abort rather than the headless interim case.
		this.sawMessageArea = false;
		Object.assign(this, {
			game,
			gameControl,
			runtime,
			loadDialog,
			loadTable,
			dictionary,
			emit,
			setCircleSize,
			toggleViewsEnabled,
			setCutSceneMode,
			setEventFlag,
			getMessageTextArea,
			getSpeakerColor,
			getColor,
			displayStringNameRef,
			getString,
			runGUIScript,
		});
		this.journalOverride = journal;
		const { Main, Unsolved, Solved, UserBit } = JournalSection;
		this.sectionMap = runtime.hasFeature(GFFlags.JOURNAL_HAS_SECTIONS)
			? [UserBit, Unsolved, Solved, Main]
			: [Main, Main, Main, Main];
		// DialogHandler.cpp:275 — replied-to strrefs per dialog resource, for the dimming. Bounded
		// by the dialogs a session visits (a ResRefMap upstream, a Map here).
		this.spokenChoices = new Map();
		this.dlg = null;
		this.ds = null;
		this.speakerID = 0;
		this.targetID = 0;
		this.originalTargetID = 0;
		this.initialState = -1;
		this.prevViewPortLoc = new Point();
	}

	/**
	 * The live journal, resolved through the Game on every use (DialogHandler.cpp:35–48:
	 * upstream reads `core->GetGame()->journal`). Game#reset() replaces the Journal, so a
	 * caption that added a journal line through a captured object would vanish on the first
	 * load (JRNL-STALE-1).
	 */
	get journal() {
		return this.journalOverride ?? this.game?.journal ?? this.runtime?.journal ?? null;
	}

	/** InitDialog (DialogHandler.cpp:51–128). */
	initDialog(speaker, target, dialogRef, stateIndex = -1) {
		this.dlg = null;
		if (!dialogRef || dialogRef.startsWith("*")) return false;
		// DialogHandler.cpp:59–61 — a stream the importer cannot read leaves `dlg` null and
		// takes the "Cannot start dialog" arm below; a decoder throw must not escape into the
		// action processor (DLG50-2, r2185).
		try {
			this.dlg = this.loadDialog(dialogRef);
		} catch (error) {
			this.runtime.log(
				"error",
				`Dialog ${dialogRef} failed to decode: ${error?.message ?? error}`,
				"DialogHandler",
			);
			this.dlg = null;
		}
		if (!this.dlg) {
			this.runtime.log(
				"error",
				`Cannot start dialog (${dialogRef}): ${speaker.getName()} with ${target.getName()}`,
				"DialogHandler",
			);
			return false;
		}
		this.dlg.resRef = dialogRef;
		const oldTarget = this.#getLocalActor(this.targetID);
		this.setSpeaker(speaker);
		this.setTarget(target);
		if (!this.originalTargetID) this.originalTargetID = this.targetID;
		if (asActor(target)) {
			speaker.objects.LastTalker = this.targetID;
			target.objects.LastTalker = this.speakerID;
			this.setCircleSize(target);
		}
		if (oldTarget) this.setCircleSize(oldTarget);
		if (!this.gameControl) return false;

		const continuing = this.initialState !== -1;
		if (continuing && this.originalTargetID !== this.targetID) {
			this.initialState = stateIndex | 0;
		} else {
			this.initialState = this.dlg.findFirstState(target, this.runtime);
			if (continuing && this.initialState < 0) this.initialState = stateIndex | 0;
		}
		if (this.initialState < 0) {
			this.runtime.log("debug", "Could not find a proper state", "DialogHandler");
			return false;
		}
		this.toggleViewsEnabled(false, "NOT_DLG");
		const { origin } = this.gameControl.viewport();
		this.prevViewPortLoc = new Point(origin.x, origin.y);
		this.aimCamera(target);
		const freeze = this.dlg.Flags & 7 ? 0 : DF_FREEZE_SCRIPTS;
		this.gameControl.setDialogueFlags(DF_IN_DIALOG | freeze, BitOp.OR);
		return true;
	}

	/** InitDialog's camera move to the one talked to (DialogHandler.cpp:114). Its own method because
	 * the message window aims once more when it has grown (GUIScripts/MessageWindow.js, DLGVIEW-1). */
	aimCamera(target = asActor(this.getTarget())) {
		if (!target) {
			// a dialog with a door or a trigger point has no body to look at
			this.runtime.log("debug", "aimCamera: the dialog target is no actor", "DialogHandler");
			return;
		}
		this.gameControl.moveViewportTo(target.Pos, true, DIALOG_MOVE_SPEED);
	}

	/** EndDialog (DialogHandler.cpp:131–175). */
	endDialog(tryToBreak = false) {
		if (!this.dlg) {
			// DialogHandler.cpp:133–135 — silent upstream ("no dialog, nothing to do");
			// logged here so a stray EndDialog leaves a trace (rule 12, port addition).
			this.runtime.log("debug", "EndDialog without a dialog, nothing to do", "DialogHandler");
			return;
		}
		// FIXME: is this useful for anything concrete? Currently never true, since nothing
		// sets DF_UNBREAKABLE (unused since it was introduced) — DialogHandler.cpp:137–140.
		if (tryToBreak && this.gameControl.getDialogueFlags() & DF_UNBREAKABLE) {
			this.runtime.log("debug", "EndDialog(try to break) refused: DF_UNBREAKABLE", "DialogHandler");
			return;
		}
		// DialogHandler.cpp:142–147: reset the message text area (portrait, options,
		// dialog-start anchor) before anything else.
		const ta = this.getMessageTextArea();
		if (ta) {
			ta.setSpeakerPicture(null);
			ta.clearSelectOptions();
			ta.clearDialogStart();
		}
		this.emit({ type: "clear" });
		const speaker = this.getSpeaker();
		const target = asActor(this.getTarget());
		this.setTarget(null);
		this.setSpeaker(null);
		this.originalTargetID = 0;
		speaker?.leftDialog();
		if (target) {
			target.leftDialog();
			this.setCircleSize(target);
		}
		this.ds = null;
		this.dlg = null;
		this.toggleViewsEnabled(true, "NOT_DLG");
		// DialogHandler.cpp:168: GUIWORLD.DialogEnded closes the continue button.
		this.runGUIScript("GUIWORLD", "DialogEnded");
		this.emit({ type: "ended" });
		this.game.setControlStatus(CS_DIALOG, BitOp.NAND);
		this.gameControl.setDialogueFlags(0, BitOp.SET);
		this.gameControl.moveViewportTo(this.prevViewPortLoc, false, DIALOG_MOVE_SPEED);
		this.setEventFlag(EventFlags.PORTRAIT);
	}

	/** DialogChooseInitial (DialogHandler.cpp:239–266). */
	#chooseInitial(target) {
		if (asActor(target)) {
			const flags = this.gameControl.getDialogueFlags();
			if (flags & DF_TALKCOUNT) {
				this.gameControl.setDialogueFlags(DF_TALKCOUNT, BitOp.NAND);
				target.TalkCount = (target.TalkCount + 1) >>> 0;
			} else if (flags & DF_INTERACT) {
				this.gameControl.setDialogueFlags(DF_INTERACT, BitOp.NAND);
				target.InteractCount = (target.InteractCount + 1) >>> 0;
			}
		}
		if (!this.runtime.hasFeature(GFFlags.RULES_3ED) && !(target.getInternalFlag() & IF.NOINT))
			target.stop();
	}

	/** UpdateJournalForTransition (DialogHandler.cpp:35–48). */
	#updateJournal(transition) {
		if (!(transition.Flags & DLG_TR_JOURNAL)) return;
		const index =
			Number(Boolean(transition.Flags & DLG_TR_UNSOLVED)) |
			(Number(Boolean(transition.Flags & DLG_TR_SOLVED)) << 1);
		this.journal.addJournalEntry(
			transition.journalStrRef,
			this.sectionMap[index],
			(transition.Flags >>> 16) & 0xff,
		);
	}

	/** FindBanter and external target lookup (DialogHandler.cpp:180–193,323–360). */
	#redirectTarget(target, ref) {
		const original = this.#getLocalActor(this.originalTargetID);
		if (original && sameRef(original.getDialog(), ref)) return original;
		const area = target.getCurrentArea();
		if (!area) return null;
		const byDialog = area.getScriptableByDialog(ref);
		if (byDialog) return byDialog;
		const table = this.loadTable("interdia");
		if (table) {
			const col = table.getColumnIndex(this.game.expansion === GAME_TOB ? "25FILE" : "FILE");
			const row = table.findTableValue(col, ref);
			const banter = row >= 0 ? area.getActorByScriptName(table.getRowName(row)) : null;
			if (banter) return banter;
		}
		return this.runtime.hasFeature(GFFlags.AREA_OVERRIDE) ? area.getItemByDialog(ref) : null;
	}

	/** DialogChooseTransition (DialogHandler.cpp:268–377). */
	#chooseTransition(transition, target, speaker) {
		this.#updateJournal(transition);
		// DialogHandler.cpp:273–279: the reply line goes into the message text
		// area itself (newline + DisplayStringName with the party dialog colour).
		if (transition.textStrRef !== ieStrRef.INVALID) {
			// DialogHandler.cpp:275 — the reply is remembered against the dialog's own resref.
			this.#recordSpokenChoice(transition.textStrRef);
			const ta = this.getMessageTextArea();
			if (!ta) {
				this.runtime.log("warning", "Dialog reply has no message text area", "DialogHandler");
			} else {
				ta.appendText("\n");
			}
			this.displayStringNameRef(
				transition.textStrRef,
				GUIColors.DIALOGPARTY,
				speaker,
				STRING_FLAGS.SOUND | STRING_FLAGS.SPEECH | STRING_FLAGS.ALLOW_ZERO,
			);
			this.emit({
				type: "line",
				entity: speaker,
				strRef: transition.textStrRef,
				reply: true,
				allowZero: true,
			});
		}
		target.immediateEvent();
		target.processActions(this.runtime);
		const { actions } = transition;
		if (actions.length) {
			if (!(target.getInternalFlag() & IF.NOINT)) target.releaseCurrentAction();
			target.addAction(this.runtime.generateAction("SetInterrupt(FALSE)"), this.runtime);
			if (
				!this.runtime.hasFeature(GFFlags.AREA_OVERRIDE) &&
				!this.runtime.hasFeature(GFFlags.RULES_3ED) &&
				!(transition.Flags & DLG_TR_IMMEDIATE)
			) {
				target.addAction(this.runtime.generateAction("BreakInstants()"), this.runtime);
			}
			for (const [i, scripted] of actions.entries()) {
				const action = ownAction(scripted); // SHAREDACTION-1: the dialog is cached too
				if (i === actions.length - 1) action.flags |= ACF_REALLOW_SCRIPTS;
				target.addAction(action, this.runtime);
			}
			target.addAction(this.runtime.generateAction("SetInterrupt(TRUE)"), this.runtime);
		}
		if (transition.Flags & DLG_TR_FINAL) {
			if (actions.length) this.gameControl.setDialogueFlags(DF_POSTPONE_SCRIPTS, BitOp.OR);
			this.endDialog();
			// DialogHandler.cpp:375–377 — ta->AppendText("\n") after EndDialog
			this.getMessageTextArea?.()?.appendText?.("\n");
			this.emit({ type: "separator" });
			return -1;
		}

		this.setCutSceneMode(false);
		const index = transition.stateIndex | 0;
		const ref = transition.Dialog;
		if (!ref || sameRef(ref, this.dlg.resRef)) return index;
		target.leftDialog();
		const next = this.#redirectTarget(target, ref);
		if (!next) {
			this.runtime.log("warning", "Can't redirect dialog", "DialogHandler");
			this.endDialog();
			return -1;
		}
		const old = this.#getLocalActor(this.targetID);
		this.setTarget(next);
		if (asActor(next)) this.setCircleSize(next);
		if (old) this.setCircleSize(old);
		if (!this.initDialog(speaker, next, ref, index)) {
			this.endDialog();
			return -1;
		}
		return index;
	}

	/**
	 * SpokenChoices (DialogHandler.cpp:382–389) — the set of replies picked before in the current
	 * dialog, or null when the GUIEnhancements bit is off (the default: 23 has bit 128 clear).
	 */
	spokenChoicesFor() {
		if (!((this.dictionary.get("GUIEnhancements") ?? 0) & GE_DIM_SPOKEN_CHOICES)) return null;
		// A ResRefMap compares resrefs case-insensitively (ResRefMap.h), so does this map.
		return this.spokenChoices.get((this.dlg?.resRef ?? "").toLowerCase()) ?? null;
	}

	/** DialogHandler.cpp:275 — `spokenChoices[dlg->resRef].insert(tr->textStrRef)`. */
	#recordSpokenChoice(strRef) {
		const key = (this.dlg?.resRef ?? "").toLowerCase();
		let set = this.spokenChoices.get(key);
		if (!set) {
			set = new Set();
			this.spokenChoices.set(key, set);
		}
		set.add(strRef);
	}

	/**
	 * DialogOptionTint (DialogHandler.cpp:195–202) — the tint a reply's option carries: the
	 * TA_LB_SPOKEN colour when it was picked before, white (untinted) otherwise.
	 */
	#dialogOptionTint(strRef, spoken) {
		if (!spoken?.has(strRef)) return null;
		return this.getColor(GUIColors.TA_LB_SPOKEN) ?? null;
	}

	/** GetDialogOptions (DialogHandler.cpp:203–237). */
	#presentOptions(target) {
		const options = [];
		let count = 0;
		for (let i = this.ds.transitionsCount - 1; i >= 0; i--) {
			const transition = this.ds.transitions[i];
			if (!transition) {
				// The DLG importer fills every slot upstream (GetDialogOptions dereferences each,
				// DialogHandler.cpp:207–208); the port skips a missing record and says so
				// (rule 12, DLG50-3, r2185).
				this.runtime.log(
					"error",
					`GetDialogOptions: transition ${i} missing in ${this.dlg?.resRef ?? "?"}`,
					"DialogHandler",
				);
				continue;
			}
			const passes = () =>
				!(transition.Flags & DLG_TR_TRIGGER) ||
				!transition.condition ||
				this.runtime.evaluateCondition(transition.condition, target);
			if (!passes()) continue;
			count++;
			if (transition.textStrRef !== ieStrRef.INVALID) {
				options.push({ index: i, strRef: transition.textStrRef });
				continue;
			}
			this.dictionary.set("DialogOption", i);
			if (transition.Flags & DLG_TR_FINAL) {
				this.gameControl.setDialogueFlags(DF_OPENENDWINDOW, BitOp.OR);
				break;
			}
			if (!passes()) continue; // GemRB rechecks a textless Continue condition.
			this.gameControl.setDialogueFlags(DF_OPENCONTINUEWINDOW, BitOp.OR);
			break;
		}
		// DialogHandler.cpp:454–460: the options are installed on the message text
		// area itself, numbered, with the Select action routing back into
		// DialogChoose. (Deviation: the port resolves the strrefs through the
		// getString seam instead of TextArea's own StringMgr reach.)
		// DialogHandler.cpp:235 reverses the ascending list once; both the TextArea
		// install (:458 SetSelectOptions) and the emit see the reversed order
		options.reverse();
		const spoken = this.spokenChoicesFor();
		const ta = this.getMessageTextArea();
		if (ta) {
			// DialogHandler.cpp:457 — ta->SetColor(displaymsg->GetSpeakerColor(tmp,
			// speaker), COLOR_SELECTED) before the options are installed.
			const speakerColor = this.getSpeakerColor(this.getSpeaker?.());
			if (speakerColor) ta.setColor?.(speakerColor, COLOR_TYPE.SELECTED);
			ta.setSelectOptions(
				options.map((opt) => ({
					value: opt.index,
					text: this.getString(opt.strRef, STRING_FLAGS.NONE),
					// DialogHandler.cpp:235 — the option's tint rides into SetSelectOptions (:458).
					tint: this.#dialogOptionTint(opt.strRef, spoken),
				})),
				true,
			);
			ta.setAction(ControlAction.Select, (control) => this.dialogChoose(control.getValue()));
		} else {
			this.runtime.log("warning", "Dialog options have no message text area", "DialogHandler");
		}
		this.emit({ type: "options", options });
		if (!count) {
			this.runtime.log("warning", "There were no valid dialog options!", "DialogHandler");
			this.gameControl.setDialogueFlags(DF_OPENENDWINDOW, BitOp.OR);
		}
	}

	/** DialogChoose (DialogHandler.cpp:391–471). */
	dialogChoose(choice = -1) {
		// DialogHandler.cpp:394–412: three distinct bail-outs, each logged and each
		// ending the dialog (r1396 — was one combined message)
		// DialogHandler.cpp:393–398: `TextArea* ta = core->GetMessageTextArea(); if (!ta)`
		// abort. The check now resolves the real control instead of the constant-`true`
		// `hasMessageArea` seam that made this branch dead code (w10 GS-6).
		const ta0 = this.getMessageTextArea();
		if (!ta0) {
			if (this.sawMessageArea) {
				// A message window was there and is gone (dialog reload / GUI swap): abort
				// exactly like upstream.
				this.runtime.log("error", "Dialog aborted???", "DialogHandler"); // :395
				this.endDialog();
				return false;
			}
			// Interim headless deviation (rule 13): upstream always has a MsgSys window, a
			// headless boot/CLI does not — the dialogue state still runs and the host
			// projects it (the same seam DisplayMessage.cpp:133–138 documents for boot
			// narration). The abort above covers the real "window disappeared" case.
			this.runtime.log(
				"warning",
				"DialogChoose without a message text area (headless)",
				"DialogHandler",
			);
		} else {
			this.sawMessageArea = true;
		}
		const speaker = this.getSpeaker();
		if (!speaker) {
			this.runtime.log("error", "Speaker gone???", "DialogHandler"); // :380
			this.endDialog();
			return false;
		}
		let target = this.getTarget();
		if (!target) {
			this.runtime.log("error", "Target gone???", "DialogHandler"); // :387
			this.endDialog();
			return false;
		}
		let index;
		if (choice >>> 0 === 0xffffffff) {
			index = this.initialState;
			if (index < 0) {
				this.endDialog();
				return false;
			}
			this.#chooseInitial(target);
		} else {
			// DialogHandler.cpp:428 — `transitionsCount <= choose` returns false. Upstream is
			// silent; the log is a rule-12 port addition (DLG50-3, r2185).
			const transition =
				this.ds && choice >>> 0 < this.ds.transitionsCount
					? this.ds.transitions[choice >>> 0]
					: null;
			if (!transition) {
				this.runtime.log(
					"error",
					`DialogChoose: transition ${choice >>> 0} out of range (${this.ds?.transitionsCount ?? 0}) in ${this.dlg?.resRef ?? "?"}`,
					"DialogHandler",
				);
				return false;
			}
			index = this.#chooseTransition(transition, target, speaker);
			if (index < 0) return false;
			target = this.getTarget();
		}
		this.ds = this.dlg?.getState(index);
		if (!this.ds) {
			this.runtime.log("warning", "Can't find next dialog", "DialogHandler");
			this.endDialog();
			return false;
		}
		this.emit({ type: "state", index, target });
		// DialogHandler.cpp:442–453: the NPC line, speaker portrait, and the
		// dialog-start scroll anchor are applied on the message text area (the span starts on
		// MarkDialogStart; the line above it is blank and belongs to the previous block).
		const ta = this.getMessageTextArea();
		if (ta) {
			ta.markDialogStart();
			if (asActor(target)) {
				const portrait = target.copyPortrait?.(1) ?? null;
				ta.setSpeakerPicture(portrait);
			}
			ta.appendText("\n");
		} else {
			this.runtime.log("warning", "Dialog state has no message text area", "DialogHandler");
		}
		this.displayStringNameRef(
			this.ds.StrRef,
			GUIColors.DIALOG,
			target,
			STRING_FLAGS.SOUND | STRING_FLAGS.SPEECH,
		);
		this.emit({
			type: "line",
			entity: target,
			strRef: this.ds.StrRef,
			reply: false,
			allowZero: false,
		});
		this.#presentOptions(target);
		return true;
	}

	/** Current-area participant lookups (DialogHandler.cpp:473–502). */
	#getLocalActor(id) {
		return id ? (this.game?.getCurrentArea()?.getActorByGlobalID(id) ?? null) : null;
	}

	getSpeaker() {
		return this.#getLocalActor(this.speakerID);
	}

	getTarget() {
		return this.targetID
			? (this.game?.getCurrentArea()?.getScriptableByGlobalID(this.targetID) ?? null)
			: null;
	}

	/** Participant checks and dictionary state (DialogHandler.h:33, DialogHandler.cpp:504–539). */
	isSpeaker(entity) {
		return this.speakerID === entity.getGlobalID();
	}

	isTarget(entity) {
		return this.targetID === entity.getGlobalID();
	}

	inDialog(entity) {
		return this.isSpeaker(entity) || this.isTarget(entity);
	}

	setSpeaker(entity) {
		this.dictionary.set("DLG_SPEAKER", Number(asActor(entity)?.InParty ?? 0));
		this.speakerID = entity?.getGlobalID() ?? 0;
		return this.speakerID;
	}

	setTarget(entity) {
		this.dictionary.set("DLG_TARGET", Number(asActor(entity)?.InParty ?? 0));
		this.targetID = entity?.getGlobalID() ?? 0;
		return this.targetID;
	}
}
