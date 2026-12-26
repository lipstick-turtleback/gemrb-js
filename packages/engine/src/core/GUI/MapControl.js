// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/MapControl.cpp core/GUI/MapControl.h
// Purpose: MapControl implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// GemRB port: core/GUI/MapControl.cpp + MapControl.h — the area-map control of
// the GUIMA window: the small map MOS centered in the frame, fog of war, the
// game-viewport rectangle, party ground circles and the map notes (view/set/
// edit/reveal states shared with the GUI dictionary).
//
// Port seam (no global `core`): the class takes a `services` record:
//   getGame()/game                 core->GetGame
//   getGameControl()/gameControl   core->GetGameControl (Viewport)
//   cursorAt(index)                core->Cursors[…] (IE_CURSOR_CAST/GRAB/PRESSED)
//   getDictionary()                core->GetDictionary (MapControlX/Y on click)
//   getDebugFlags()                GameControl::DebugFlags (fog debug switch)
//   hasFeature(flag)               core->HasFeature (PST_STATE_FLAGS)
//   setMoveViewPort(p, spd, c)     core->timer.SetMoveViewPort

// Interface::HasFeature (Interface.cpp:1397–1400) — the canonical store, the default for an unset seam (UE-UA-5)
import { BitOp, hasFeature as coreHasFeature, GFFlags } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region, Size } from "@gemrb-js/formats/core/Region.js";
import { ColorBlack, ColorGreen, ColorGreenDark } from "@gemrb-js/formats/core/RGBAColor.js";
import { IE_CURSOR } from "../../includes/ie_cursors.js";
import { MapDebugFlags } from "../Map.js";
import { Control, ControlType } from "./Control.js";
import { GEM_KEY, GEM_MB, mouseButtonState } from "./EventMgr.js";
import { getGuiDictionary } from "./GUIScriptInterface.js";
import { TextEditBG } from "./TextEdit.js";
import { ViewFlags } from "./View.js";

/** MapControl::NOTE_STATE (MapControl.h:32–38) — the common control value. */
export const MapNoteState = Object.freeze({
	NO_NOTES: 0,
	VIEW_NOTES: 1,
	SET_NOTE: 2,
	REVEAL: 3,
	EDIT_NOTE: 4,
});

export class MapControl extends Control {
	/** MapControl (MapControl.cpp:21–27) — the FLAG1 note BAM is injected (the
	 * CreateView side loads it); services are the core seams listed above. */
	constructor(frame, mapFlags = null, services = {}) {
		super(frame);
		this.ControlType = ControlType.MAP;
		this.mapFlags = mapFlags;
		this.services = services;
		this.mosRgn = new Region();
		this.notePos = new Point();
		this.MapMOS = null; // MapControl.h:47 — small map bitmap
		this.MyMap = null; // MapControl.h:49
		this.LinkedLabel = null; // MapControl.h:51
		this.setValueRange(MapNoteState.NO_NOTES, MapNoteState.EDIT_NOTE);
		this.updateMap();
	}

	get game() {
		return this.services.getGame?.() ?? this.services.game ?? null;
	}
	get gameControl() {
		return this.services.getGameControl?.() ?? this.services.gameControl ?? null;
	}

	/** MapControl.h:55 — the map constantly updates actor positions. */
	isAnimated() {
		return true;
	}

	/** UpdateMap (MapControl.cpp:29–42) — adopt the current area and its small map. */
	updateMap() {
		const newMap = this.game?.getCurrentArea?.() ?? null;
		if (newMap !== this.MyMap) {
			this.MyMap = newMap;
			this.MapMOS = newMap?.SmallMap ?? null;
			this.markDirty();
		}
	}

	/** DrawFog (MapControl.cpp:45–68) — black dots on the unexplored cells. The loop
	 * divides by mosRgn (not rgn) upstream; callers always pass mosRgn.
	 * Deviation (perf, forced by JS): upstream accumulates `std::vector<BasePoint>`
	 * (contiguous 2-int rows); the JS equivalent is a packed Int32Array of x,y pairs
	 * instead of 300k+ Point objects per repaint, and the scanline runs are emitted
	 * in row order so the video seam can batch them into fill spans
	 * (SDL20Video.cpp:651–663 draws the vector as points). */
	drawFog(video, rgn) {
		if (!this.MyMap) return;
		const mapsize = this.MyMap.getSize();
		const points = new Int32Array(rgn.w * rgn.h * 2);
		let n = 0;
		// Upstream passes gameP by value each cell; a reused scratch point is the
		// JS equivalent of that stack copy.
		const gameP = new Point();
		for (let py = 0; py < rgn.h; py++) {
			gameP.y = Math.trunc((py * mapsize.h) / this.mosRgn.h);
			for (let px = 0; px < rgn.w; px++) {
				gameP.x = Math.trunc((px * mapsize.w) / this.mosRgn.w);
				if (!this.MyMap.isExplored(gameP)) {
					points[n] = px + rgn.origin.x;
					points[n + 1] = py + rgn.origin.y;
					n += 2;
				}
			}
		}
		video.drawPoints(points.subarray(0, n), ColorBlack);
	}

	/** ConvertPointToGame (MapControl.cpp:70–82). */
	convertPointToGame(p) {
		const mapsize = this.MyMap.getSize();
		const q = this.convertPointToSuper(p).sub(this.mosRgn.origin);
		return new Point(
			Math.trunc((q.x * mapsize.w) / this.mosRgn.w),
			Math.trunc((q.y * mapsize.h) / this.mosRgn.h),
		);
	}

	/** ConvertPointFromGame (MapControl.cpp:84–93). */
	convertPointFromGame(p) {
		const mapsize = this.MyMap.getSize();
		const scaled = new Point(
			Math.trunc((p.x * this.mosRgn.w) / mapsize.w),
			Math.trunc((p.y * this.mosRgn.h) / mapsize.h),
		);
		return scaled.add(this.mosRgn.origin);
	}

	/** UpdateState (MapControl.cpp:95–98). */
	updateState(val) {
		this.setValue(val);
	}

	/** WillDraw (MapControl.cpp:100–120) — refresh the area, the linked label's
	 * event state and the centered MOS rect. */
	willDraw(_video, _drawFrame, _clip) {
		this.updateMap();

		if (this.LinkedLabel) {
			if (this.getValue() === MapNoteState.EDIT_NOTE) {
				this.LinkedLabel.setFlags(ViewFlags.IgnoreEvents, BitOp.NAND);
				this.LinkedLabel.setFocus();
			} else {
				this.LinkedLabel.setFlags(ViewFlags.IgnoreEvents, BitOp.OR);
			}
		}

		if (this.MapMOS) {
			const mosSize = this.MapMOS.Frame.size;
			// int division per term (MapControl.cpp:115: frame.w / 2 - mosSize.w / 2)
			const center = new Point(
				Math.trunc(this.frame.w / 2) - Math.trunc(mosSize.w / 2),
				Math.trunc(this.frame.h / 2) - Math.trunc(mosSize.h / 2),
			);
			this.mosRgn = new Region(this.Origin().add(center), mosSize);
		} else {
			this.mosRgn = new Region(new Point(0, 0), this.Dimensions());
		}
	}

	/** GetViewport (MapControl.cpp:122–136) — the game viewport in map pixels. */
	getViewport() {
		const gc = this.gameControl;
		if (!gc || !this.MyMap) {
			Log(LogLevel.ERROR, "MapControl", "GetViewport without a game control or area");
			return new Region();
		}
		const vp = new Region(gc.getViewport());
		const mapsize = this.MyMap.getSize();
		vp.x = Math.trunc((vp.x * this.mosRgn.w) / mapsize.w);
		vp.y = Math.trunc((vp.y * this.mosRgn.h) / mapsize.h);
		vp.w = Math.trunc((vp.w * this.mosRgn.w) / mapsize.w);
		vp.h = Math.trunc((vp.h * this.mosRgn.h) / mapsize.h);
		vp.x += this.mosRgn.x;
		vp.y += this.mosRgn.y;
		return vp;
	}

	/** DrawSelf (MapControl.cpp:139–198). */
	drawSelf(video, drawFrame, _clip) {
		video.drawRect(drawFrame, ColorBlack, true);

		if (this.MyMap === null) return;

		if (this.MapMOS) video.blitSprite(this.MapMOS, this.mosRgn.origin);

		const debugFlags = this.services.getDebugFlags?.() ?? 0;
		if ((debugFlags & MapDebugFlags.SHOW_FOG_UNEXPLORED) === 0) {
			this.drawFog(video, this.mosRgn);
		}

		const vp = this.getViewport();
		video.drawRect(vp, ColorGreen, false);

		// PCs' ellipses
		const game = this.game;
		let i = game.getPartySize(true);
		while (i--) {
			const actor = game.getPC(i, true);
			if (this.MyMap.hasActor(actor)) {
				const pos = this.convertPointFromGame(actor.Pos);
				const s = new Size(6, 4);
				const r = new Region(pos.sub(s.center()), s);
				video.drawEllipse(r, actor.Selected ? ColorGreen : ColorGreenDark);
			}
		}
		// Map notes, turned off through the common control value (NO_NOTES).
		if (this.getValue() !== MapNoteState.NO_NOTES) {
			i = this.MyMap.getMapNoteCount();
			while (i--) {
				const mn = this.MyMap.getMapNote(i);

				// skip unexplored notes unless they are player added; PST draws
				// user notes regardless of visibility (MapControl.cpp:177–182)
				const visible = this.MyMap.isExplored(mn.Pos);
				const pst = (this.services.hasFeature ?? coreHasFeature)(GFFlags.PST_STATE_FLAGS);
				if (!visible && (!pst || mn.readonly)) continue;

				const pos = this.convertPointFromGame(mn.Pos);
				// GetFrame(0, mn.color): frame 0, the note color is the cycle
				const anim = this.mapFlags ? this.mapFlags.getFrame(0, mn.color) : null;
				if (anim) {
					const p = new Point(Math.trunc(anim.Frame.w / 2), Math.trunc(anim.Frame.h / 2));
					video.blitSprite(anim, pos.sub(p));
				} else {
					const s = new Size(12, 10);
					const r = new Region(pos.sub(s.center()), s);
					video.drawEllipse(r, mn.getColor());
				}
			}
		}
	}

	/** ClickHandle (MapControl.cpp:199–208) — publish the clicked map cell and
	 * switch the linked edit box to its editing background. */
	clickHandle() {
		// core->GetDictionary (MapControl.cpp:201) — the host's GUI variable store
		const vars = this.services.getDictionary?.() ?? getGuiDictionary();
		if (!vars?.set) {
			Log(LogLevel.ERROR, "MapControl", "ClickHandle: no GUI dictionary");
		} else {
			vars.set("MapControlX", this.notePos.x);
			vars.set("MapControlY", this.notePos.y);
		}

		if (
			this.LinkedLabel &&
			this.LinkedLabel.ControlType === ControlType.EDIT &&
			this.getValue() === MapNoteState.EDIT_NOTE
		) {
			this.LinkedLabel.setBackground(TextEditBG.Editing);
		}
	}

	/** UpdateViewport (MapControl.cpp:210–221) — center the game view on p. */
	updateViewport(vp) {
		const vp2 = this.getViewport();
		const p = new Point(vp.x - Math.trunc(vp2.w / 2), vp.y - Math.trunc(vp2.h / 2));
		const gameP = this.convertPointToGame(p);

		if (this.services.setMoveViewPort) {
			// clear any previously scheduled moves and do it asap, so it works while paused
			this.services.setMoveViewPort(gameP, 0, false);
		} else {
			Log(LogLevel.ERROR, "MapControl", "UpdateViewport: no SetMoveViewPort seam");
		}

		this.markDirty();
	}

	/** UpdateCursor (MapControl.cpp:223–238). */
	updateCursor() {
		const cursors = this.services.cursorAt;
		switch (this.getValue()) {
			case MapNoteState.REVEAL: // farsee effect
				this.setCursor(cursors?.(IE_CURSOR.IE_CURSOR_CAST) ?? null);
				break;
			case MapNoteState.SET_NOTE:
				this.setCursor(cursors?.(IE_CURSOR.IE_CURSOR_GRAB) ?? null);
				break;
			default:
				this.setCursor(
					mouseButtonState(GEM_MB.ACTION) ? (cursors?.(IE_CURSOR.IE_CURSOR_PRESSED) ?? null) : null,
				);
				break;
		}
	}

	/** MapNoteAtPoint (MapControl.cpp:240–249). */
	mapNoteAtPoint(p) {
		const gamePoint = this.convertPointToGame(p);
		const mapsize = this.MyMap.getSize();

		const scalar = mapsize.w / this.mosRgn.w;
		// MapControl.cpp:247 — `mapFlags ? mapFlags->GetFrame(0)->Frame.w / 2 : 5`:
		// the 5 fire only when there is no mapFlags sprite at all, so a present but
		// zero-width frame yields 0 (r1680 W10-UIC-9 was `flagW > 0 ? … : 5`).
		const flagW = this.mapFlags?.getFrame(0, 0)?.Frame.w ?? 0;
		const radius = Math.trunc((this.mapFlags ? Math.trunc(flagW / 2) : 5) * scalar) >>> 0;

		return this.MyMap.mapNoteAtPoint(gamePoint, radius);
	}

	/** OnMouseDown (MapControl.cpp:252–272) — a press centers the view (unless
	 * the click is on a note in view mode). */
	onMouseDown(point, event) {
		if (this.MyMap === null) return false;

		if ((event?.buttonStates ?? 0) & GEM_MB.ACTION) {
			if (this.getValue() === MapNoteState.VIEW_NOTES) {
				const mn = this.mapNoteAtPoint(point);
				if (!mn || mn.readonly) this.updateViewport(point);
			} else {
				this.updateViewport(point);
			}
		}

		this.updateCursor();
		return true;
	}

	/** OnMouseOver (MapControl.cpp:274–309) — show the hovered note's text. */
	onMouseOver(point, _event) {
		if (this.MyMap === null) return false;

		const edit = this.LinkedLabel?.ControlType === ControlType.EDIT ? this.LinkedLabel : null;

		if (this.getValue() === MapNoteState.VIEW_NOTES) {
			const mn = this.mapNoteAtPoint(point);
			if (mn) {
				this.notePos = new Point(mn.Pos.x, mn.Pos.y);

				if (this.LinkedLabel) this.LinkedLabel.setText(mn.text ?? "");
				if (edit) edit.setBackground(TextEditBG.Over);
			} else if (this.LinkedLabel) {
				this.LinkedLabel.setText("");
				if (edit) edit.setBackground(TextEditBG.Normal);
			}
		}

		this.updateCursor();
		return true;
	}

	/** OnMouseDrag (MapControl.cpp:310–318) — drag-scroll in view mode. The
	 * event-only call form comes from the touch/controller converters. */
	onMouseDrag(point, event = null) {
		const me = event ?? point;
		const p = event ? point : (me?.pos ?? new Point());
		if (this.getValue() === MapNoteState.VIEW_NOTES) {
			if ((me?.buttonStates ?? 0) & GEM_MB.ACTION) {
				this.updateViewport(p);
			}
		}
		return true;
	}

	/** OnMouseUp (MapControl.cpp:321–363) — the note state machine. */
	onMouseUp(point, event) {
		switch (this.getValue()) {
			case MapNoteState.EDIT_NOTE:
				this.setValue(MapNoteState.VIEW_NOTES);
				break;
			case MapNoteState.REVEAL:
				this.updateViewport(point);
				this.notePos = this.convertPointToGame(point);
				break;
			case MapNoteState.SET_NOTE:
				this.notePos = this.convertPointToGame(point);
				this.setValue(MapNoteState.EDIT_NOTE);
				break;
			case MapNoteState.NO_NOTES:
				this.updateViewport(point);
				break;
			case MapNoteState.VIEW_NOTES:
				// the action button centers; the menu button edits an editable note
				if ((event?.buttonStates ?? 0) & GEM_MB.ACTION) {
					this.updateViewport(point);
				} else {
					const mn = this.mapNoteAtPoint(point);
					if (mn && !mn.readonly) {
						this.notePos = new Point(mn.Pos.x, mn.Pos.y);
						this.setValue(MapNoteState.EDIT_NOTE);
					} else {
						this.notePos = this.convertPointToGame(point);
					}
				}
				break;
			default:
				break;
		}

		this.clickHandle(event);
		Control.prototype.onMouseUp.call(this, point, event);
		this.updateCursor();
		return true;
	}

	/** OnKeyPress (MapControl.cpp:364–376) — arrows drive the game viewport. */
	onKeyPress(key, mod) {
		switch (key?.keycode) {
			case GEM_KEY.LEFT:
			case GEM_KEY.RIGHT:
			case GEM_KEY.UP:
			case GEM_KEY.DOWN:
				this.gameControl?.onKeyPress?.(key, mod);
				return true;
		}
		return Control.prototype.onKeyPress.call(this, key, mod);
	}
}
