// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/Button.cpp core/GUI/Button.h
// Purpose: Button implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { AnimationFlags } from "@gemrb-js/formats/core/Animation.js";
import { SFXChannel } from "@gemrb-js/formats/core/Audio/AudioSettings.js";
import {
	IE_FONT_ALIGN_BOTTOM,
	IE_FONT_ALIGN_CENTER,
	IE_FONT_ALIGN_LEFT,
	IE_FONT_ALIGN_MIDDLE,
	IE_FONT_ALIGN_RIGHT,
	IE_FONT_ALIGN_TOP,
	PrintColors,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { BitOp, GFFlags } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region, Size } from "@gemrb-js/formats/core/Region.js";
import { Color, ColorBlack, ColorWhite } from "@gemrb-js/formats/core/RGBAColor.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { DS } from "../../includes/defsounds.js";
import { getDictionary } from "../Interface.js";
import { VideoDriver } from "../Video/Video.js";
import { Control, ControlAction, ControlType } from "./Control.js";
import { EventType, GEM_KEY, GEM_MB } from "./EventMgr.js";
import { ColorAnimation, globalColorCycle } from "./GUIAnimation.js";

/** IE_GUI_BUTTON_* flags (Button.h:13–33). */
export const ButtonFlags = Object.freeze({
	NO_IMAGE: 0x00000001,
	PICTURE: 0x00000002,
	SOUND: 0x00000004,
	CAPS: 0x00000008,
	CHECKBOX: 0x00000010,
	RADIOBUTTON: 0x00000020,
	SHADE_BASE: 0x00000040,
	ALIGN_LEFT: 0x00000100,
	ALIGN_RIGHT: 0x00000200,
	ALIGN_TOP: 0x00000400,
	ALIGN_BOTTOM: 0x00000800,
	ANCHOR: 0x00001000,
	LOWERCASE: 0x00002000,
	CENTER_PICTURES: 0x00100000,
	BG1_PAPERDOLL: 0x00200000,
	HORIZONTAL: 0x00400000,
	NO_TOOLTIP: 0x00800000,
});

/** IE_GUI_BUTTON_ALIGNMENT_FLAGS (Button.h:41): the four ALIGN_* bits OR-ed. */
const ButtonAlignmentFlags =
	ButtonFlags.ALIGN_LEFT |
	ButtonFlags.ALIGN_RIGHT |
	ButtonFlags.ALIGN_TOP |
	ButtonFlags.ALIGN_BOTTOM;

/** ButtonImage (Button.h:65–72). */
export const ButtonImage = Object.freeze({
	Unpressed: 0,
	Pressed: 1,
	Selected: 2,
	Disabled: 3,
	None: 4,
});

/**
 * Button::State (Button.h:87–98). `ENABLED` is the GUIScripts-side alias of the same
 * value (`IE_GUI_BUTTON_ENABLED = 0x0`, GUIDefines.py:115 — "keep these synchronized"
 * Button.h:86), so a ported GUI script may name either spelling.
 */
export const ButtonState = Object.freeze({
	ENABLED: 0,
	UNPRESSED: 0,
	PRESSED: 1,
	SELECTED: 2,
	DISABLED: 3,
	LOCKED: 4,
	FAKEDISABLED: 5,
	FAKEPRESSED: 6,
	LOCKED_PRESSED: 7,
});

/** Button (Button.cpp) — a Control with text + BAM image states + anchor. */
export class Button extends Control {
	/** drawLabel logs a missing font once per instance (host wiring guard, rule 12). */
	#warnedNoFont = false;
	/** HotKeyCallback (Button.cpp:21) — one stable callback keeps (un)registration exact. */
	#hotKeyCallback = null;

	constructor(frame) {
		super(frame);
		this.ControlType = ControlType.BUTTON;
		this.flags |= ButtonFlags.SOUND; // SetFlags(IE_GUI_BUTTON_NORMAL=0x4, OR) (Button.cpp:24)
		this.text = "";
		this.state = ButtonState.UNPRESSED;
		this.anchor = null;
		this.images = null; // { bam, cycle, unpressed, pressed, selected, disabled }
		this.buttonImages = Array(ButtonImage.None).fill(null);
		this.picture = null;
		this.pictureList = [];
		this.font = null; // SetFont (Button.cpp:391), e.g. NUMBER for stack counts
		// Button::SetFont (Button.cpp:391) — assigned a resolved Font, never a resref.
		// ButtonBorder[MAX_NUM_BORDERS=3] (Button.h:55–63,176): selection/disabled overlays.
		this.borders = Array(3).fill(null);
		// hasText (Button.h:154) — set by SetText (Button.cpp:549–557); DrawLabel skips when false.
		this.hasText = false;
		this.textColor = new Color(ColorWhite.r, ColorWhite.g, ColorWhite.b, ColorWhite.a); // Button.h:157
		this.textBGColor = new Color(ColorBlack.r, ColorBlack.g, ColorBlack.b, ColorBlack.a); // Button.h:158
		// PushOffset = Point(2,2) (Button.h:174): pressed-state label/chrome nudge.
		this.pushOffset = new Point(2, 2);
		this.clipping = 1.0; // Clipping (Button.h:168): 0 = overlay over full button, 1 = none.
		// overlayAnim value member (Button.h:170): default-constructed ColorAnimation is
		// immediately ended (GUIAnimation.cpp:52), so it behaves as a no-op tint.
		this.overlayAnim = new ColorAnimation();
		this.animation = null; // Holder<SpriteAnimation> (Button.h:169); null = unset.
		this.pulseBorder = false; // pulseBorder (Button.cpp:156).
		// hotKey (Button.h:188) — the binding SetHotKey installed; null = none.
		this.hotKey = null;
		this.#hotKeyCallback = (e) => this.handleHotKey(e);
	}

	/**
	 * The DI clock seam for GetMilliseconds() (Button.cpp:97, 674): the engine has no
	 * global core, so the host's clock arrives via manager.services (decision r1018).
	 */
	#clock() {
		return this.window?.manager?.services?.getMilliseconds?.() ?? 0;
	}

	/** SetBorder (Button.cpp:369–378; GUIScript.cpp Button_SetBorder): the Python
	 * order is (index, color, enabled, filled, rect); rect defaults to the full button. */
	/** SetFont (Button.cpp:391) — takes a resolved Font object (Control_SetFont
	 * resolves the resref via core->GetFont first, GUIScript.cpp:2557–2561). */
	setFont(newFont) {
		this.font = newFont;
	}

	setBorder(index, color, enabled = false, filled = false, rect = null) {
		if (index < 0 || index >= this.borders.length) return;
		this.borders[index] = {
			rect: rect ?? new Region(new Point(), this.frame.size),
			color,
			filled,
			enabled,
		};
		this.markDirty();
	}

	/** EnableBorder (Button.cpp:380–388). */
	enableBorder(index, enabled) {
		const border = this.borders[index];
		if (!border || border.enabled === enabled) return;
		border.enabled = enabled;
		this.markDirty();
	}

	/** SetAnchor (Button.cpp:680–683) — anchor point for ANCHOR buttons. */
	setAnchor(x, y) {
		this.anchor = { x, y };
	}

	/** SetPushOffset (Button.cpp:685–688) — the pressed-state sprite offset the
	 * GUI scripts tune (GUIClasses.py:332, e.g. FloatMenuWindow.py:190). */
	setPushOffset(x, y) {
		this.pushOffset = new Point(x, y);
	}

	/** SetText (Button.cpp:549–562): store the transformed label. */
	setText(t) {
		this.text = String(t ?? "");
		this.hasText = this.text.length > 0;
		if (this.flags & ButtonFlags.LOWERCASE) this.text = this.text.toLowerCase();
		else if (this.flags & ButtonFlags.CAPS) this.text = this.text.toUpperCase();
		this.markDirty();
	}

	/** QueryText (Button.h:132), also used by TooltipText (Button.cpp:433). */
	queryText() {
		return this.text ?? "";
	}

	/** SetState (Button.cpp:315–335), including the disabled view flag. A button
	 * entering SELECTED while bound pushes its value into the dictionary unless
	 * the caller suppresses it (UpdateState's checkbox path). */
	setState(state, setval = true) {
		// Button.cpp:315–319 drops an out-of-range state silently; the port names the
		// refusal (rule 12) — an `undefined` state used to slip through the old range
		// test and corrupt ButtonState.
		if (
			!Number.isInteger(state) ||
			state < ButtonState.UNPRESSED ||
			state > ButtonState.LOCKED_PRESSED
		) {
			Log(
				LogLevel.ERROR,
				"Button",
				"SetState: invalid state {} (control {:#x})",
				state,
				this.controlId ?? -1,
			);
			return;
		}
		this.setDisabled(state === ButtonState.DISABLED);
		if (this.state === state) return;
		this.state = state;
		if (setval && state === ButtonState.SELECTED) this.updateDictValue();
		this.markDirty();
	}

	/** GetDictOp (Button.cpp:564–575) — a checkbox XORs its bit, everything else SETs. */
	getDictOp() {
		return this.flags & ButtonFlags.CHECKBOX ? BitOp.XOR : BitOp.SET;
	}

	/** UpdateState (Button.cpp:574–591) — radio: exact value match; checkbox: bit test. */
	updateState(sum) {
		if (this.isDisabled()) return; // upstream FIXME kept: disabled wins over state
		if (this.flags & ButtonFlags.RADIOBUTTON) {
			this.setState(sum === this.value ? ButtonState.SELECTED : ButtonState.UNPRESSED);
		} else if (this.flags & ButtonFlags.CHECKBOX) {
			this.setState(sum & this.value ? ButtonState.SELECTED : ButtonState.UNPRESSED, false);
		}
	}

	/** DoToggle (Button.cpp:592–595). */
	doToggle() {
		this.updateDictValue();
	}

	/** TooltipText (Button.cpp:396–438): disabled or NO_TOOLTIP buttons show
	 * nothing; with the dictionary key "Hotkeys On Tooltips" the hotkey name is
	 * prefixed. Falls back to the View base (:437). */
	tooltipText() {
		if (this.isDisabled() || this.flags & ButtonFlags.NO_TOOLTIP) return ""; // :398–400
		const showHotkeys = getDictionary()?.get?.("Hotkeys On Tooltips", 0) ?? 0; // :402
		if (showHotkeys && this.hotKey) {
			let s = ""; // :404–432 — FIXME kept: these names are not localized
			switch (this.hotKey.key) {
				case GEM_KEY.ESCAPE:
					s = "Esc";
					break;
				case GEM_KEY.RETURN:
					s = "Enter";
					break;
				case GEM_KEY.PGUP:
					s = "PgUp";
					break;
				case GEM_KEY.PGDOWN:
					s = "PgDn";
					break;
				default: {
					// GEM_FUNCTIONX (EventMgr.h:58): 0x90–0x9f spell as F1..F16
					if (this.hotKey.key >= 0x90 && this.hotKey.key <= 0x9f) {
						const offset = this.hotKey.key - 0x90 + 1;
						s = offset < 10 ? `F${offset}` : `F1${offset - 10}`;
					} else {
						s = String.fromCharCode(this.hotKey.key).toUpperCase(); // :428 towupper
					}
					break;
				}
			}
			const tt = this.tooltip.length ? this.tooltip : this.queryText(); // :433
			return tt.length ? `${s}: ${tt}` : s; // :434–435
		}
		return super.tooltipText(); // :437 Control::TooltipText (View.h:251)
	}

	/** UnregisterHotKey (Button.cpp:38–47). The C++ destructor calls it for global
	 * bindings; here it is also the re-bind preamble of SetHotKey. */
	unregisterHotKey() {
		const hotKey = this.hotKey;
		if (!hotKey) return;
		this.hotKey = null;
		if (hotKey.global) {
			this.getWindow()?.manager?.events?.unRegisterHotKeyCallback(
				this.#hotKeyCallback,
				hotKey.key,
				hotKey.mod,
			);
		} else {
			this.window?.unRegisterHotKeyCallback(this.#hotKeyCallback, hotKey.key);
		}
	}

	/**
	 * ~Button (Button.cpp:27–36) — the picture list is dropped and a **global** hotkey leaves
	 * the process-wide EventMgr table (a local binding lives on its window's key map, which dies
	 * with the window; `unregisterHotKey` covers both). Without this pass every window ever
	 * opened kept one `EventMgr.hotKeys` closure that retained Button → Window → the whole
	 * control tree — 40 windows left 40 callbacks (found-issues KEYS-FOCUS-2, re-measured
	 * r2092, fixed r2093 by the `View#dispose` cascade below).
	 */
	dispose() {
		this.clearPictureList();
		this.unregisterHotKey();
		super.dispose();
	}

	/** SetHotKey (Button.cpp:690–716). A global binding rides the EventMgr hotkey
	 * table (WindowManager.h:76 owns the EventMgr); a local one lives on the
	 * window's key map (Window::RegisterHotKeyCallback). Key 0 clears. */
	setHotKey(key, mod = 0, global = false) {
		this.unregisterHotKey();
		if (!key) return true; // Button.cpp:694–696
		if (global) {
			const events = this.getWindow()?.manager?.events;
			if (!events?.registerHotKeyCallback(this.#hotKeyCallback, key, mod)) {
				Log(
					LogLevel.WARNING,
					"GUI",
					"button {} global hotkey 0x{} not registered",
					this.controlId ?? "",
					key.toString(16),
				);
				return false;
			}
		} else if (!this.window?.registerHotKeyCallback(this.#hotKeyCallback, key)) {
			Log(
				LogLevel.WARNING,
				"GUI",
				"button {} hotkey 0x{} has no window",
				this.controlId ?? "",
				key.toString(16),
			);
			return false;
		}
		this.hotKey = { key, mod, global };
		return true;
	}

	/** HandleHotKey (Button.cpp:718–729): a key-down toggles and fires the action. */
	handleHotKey(event) {
		if (this.isReceivingEvents() && event.type === EventType.KeyDown) {
			this.doToggle();
			return this.performAction();
		}
		return false;
	}

	/** MakeDefault (GUIClasses.py:346–347) — the Python `GButton` convenience
	 * wrapper `return self.SetHotKey(GEM_RETURN, 0, glob)`. Ported onto the
	 * control itself because our GUIScripts call the C++ control directly
	 * instead of going through a Python wrapper class; the behavior is the
	 * wrapper's, unchanged (r1648 W10-GUISB-1: the name genuinely exists
	 * upstream — `StartOpt.py:61`/`DemoEnd.py:24` call it — so a script using
	 * it must not throw). */
	makeDefault(glob = false) {
		return this.setHotKey(GEM_KEY.RETURN, 0, glob);
	}

	/** MakeEscape (GUIClasses.py:349–350) — `SetHotKey(GEM_ESCAPE, 0, glob)`. */
	makeEscape(glob = false) {
		return this.setHotKey(GEM_KEY.ESCAPE, 0, glob);
	}

	/** WillDraw (Button.cpp:85–93): a finished sprite animation becomes a static Picture. */
	willDraw(video, drawFrame, clip) {
		if (this.animation && this.animation.hasEnded()) {
			const sprite = this.animation.current;
			this.setAnimation(null);
			this.setPicture(sprite);
			this.performAction(ControlAction.EndReached);
		}
	}

	/** DidDraw (Button.cpp:95–104): advance the time-based overlays each frame. */
	didDraw(video, drawFrame, clip) {
		const time = this.#clock();
		if (this.overlayAnim?.isPlaying()) {
			this.overlayAnim.next(time);
		}
		if (this.animation) {
			this.animation.next(time);
		}
	}

	/** DrawSelf (Button.cpp:107–240). DEVIATION: upstream's global core->HasFeature
	 * (GREY_DISABLED_CONTROLS, :113) and GlobalColorCycle are DI seams: hasFeature arrives
	 * via manager.services; globalColorCycle ports GUIAnimation.cpp:17's global, advanced by
	 * the engine's Interface.update step (Interface.js:4916 ≡ Interface.cpp:1062).
	 * BTN-CYCLE-1, closed r2098: the cycle is the engine’s, and the grey is :113's feature. */
	drawSelf(video, drawFrame, clip) {
		// Upstream mutates the pass-by-value rgn (PushOffset below); drawFrame is this
		// view's own local in View::Draw, so the same mutation is safe and faithful.
		let bf = this.disabledBlit();
		let sepiaPic = false;
		if (this.isDisabled()) {
			if (this.window?.manager?.services?.hasFeature?.(GFFlags.GREY_DISABLED_CONTROLS)) {
				bf |= BlitFlags.GREY;
			} else {
				sepiaPic = true;
			}
		}

		// Button image (Button.cpp:122–145).
		if (!(this.flags & ButtonFlags.NO_IMAGE)) {
			let image = null;
			switch (this.state) {
				case ButtonState.FAKEPRESSED:
				case ButtonState.PRESSED:
					image = this.buttonImages[ButtonImage.Pressed];
					break;
				case ButtonState.SELECTED:
					image = this.buttonImages[ButtonImage.Selected];
					break;
				case ButtonState.DISABLED:
				case ButtonState.FAKEDISABLED:
					image = this.buttonImages[ButtonImage.Disabled];
					break;
				default:
					image = this.buttonImages[ButtonImage.Unpressed];
					break;
			}
			const bf2 = this.flags & ButtonFlags.SHADE_BASE ? BlitFlags.HALFTRANS : BlitFlags.NONE;
			if (image) {
				video.blitSprite(image, new Point(drawFrame.x, drawFrame.y), null, bf | bf2);
			}
		}

		if (this.state === ButtonState.PRESSED) {
			// "shift the writing/border a bit" (Button.cpp:147–150)
			drawFrame.x += this.pushOffset.x;
			drawFrame.y += this.pushOffset.y;
		}

		// Button picture (Button.cpp:152–182). `picPos` stays declared for the (unused)
		// later reads upstream; only the PICTURE branch touches it.
		if (this.picture && this.flags & ButtonFlags.PICTURE) {
			const picture = this.picture;
			// Picture is drawn centered. C++ int division truncates toward zero.
			const picPos = new Point(
				Math.trunc(drawFrame.w / 2) - Math.trunc(picture.Frame.w / 2) + drawFrame.x,
				Math.trunc(drawFrame.h / 2) - Math.trunc(picture.Frame.h / 2) + drawFrame.y,
			);
			if (this.flags & ButtonFlags.HORIZONTAL) {
				picPos.x += picture.Frame.x;
				picPos.y += picture.Frame.y;

				// Clipping: 0 = overlay over full button, 1 = no overlay.
				let overlayHeight = Math.trunc(picture.Frame.h * (1.0 - this.clipping));
				if (overlayHeight < 0) overlayHeight = 0;
				if (overlayHeight >= picture.Frame.h) overlayHeight = picture.Frame.h;
				const buttonHeight = picture.Frame.h - overlayHeight;

				if (overlayHeight) {
					// TODO (upstream): "Add an option to add BlitFlags::GREY to the flags"
					const col = this.overlayAnim.current ?? new Color();
					video.blitGameSprite(picture, picPos, BlitFlags.COLOR_MOD, col);
				}

				const rb = new Region(picPos.x, picPos.y, picture.Frame.w, buttonHeight);
				video.blitSprite(picture, new Point(rb.x, rb.y), rb, bf);
			} else {
				const r = new Region(
					picPos.x,
					picPos.y,
					Math.trunc(picture.Frame.w * this.clipping),
					picture.Frame.h,
				);
				if (sepiaPic) bf |= BlitFlags.SEPIA;
				video.blitSprite(picture, new Point(picture.Frame.x + r.x, picture.Frame.y + r.y), r, bf);
			}
		}

		// Button animation (Button.cpp:184–196).
		if (this.animation) {
			const animPicture = this.animation.current;
			if (!animPicture) {
				// DEVIATION: upstream dereferences Current() unconditionally (null = crash);
				// logged and the animation blit skipped instead (rule 12: visible failure).
				Log(LogLevel.ERROR, "Button", "animation of {} has no current frame", this.controlId ?? "");
			} else {
				const xOffs = Math.trunc(this.frame.w / 2) - Math.trunc(animPicture.Frame.w / 2);
				const yOffs = Math.trunc(this.frame.h / 2) - Math.trunc(animPicture.Frame.h / 2);
				const r = new Region(
					drawFrame.x + xOffs,
					drawFrame.y + yOffs,
					Math.trunc(animPicture.Frame.w * this.clipping),
					animPicture.Frame.h,
				);
				const bf2 =
					this.animation.flags & AnimationFlags.BlendBlack
						? BlitFlags.ONE_MINUS_DST
						: BlitFlags.BLENDED;
				if (this.flags & ButtonFlags.CENTER_PICTURES) {
					video.blitSprite(
						animPicture,
						new Point(r.x + animPicture.Frame.x, r.y + animPicture.Frame.y),
						r,
						bf2,
					);
				} else {
					video.blitSprite(animPicture, new Point(r.x, r.y), r, bf2);
				}
			}
		}

		// Composite pictures (paperdolls/description icons) (Button.cpp:198–222).
		if (this.pictureList.length && this.flags & ButtonFlags.PICTURE) {
			let iter = 0;
			const first = this.pictureList[iter];
			const offset = new Point();
			if (this.flags & ButtonFlags.CENTER_PICTURES) {
				// Center the hotspots of all pictures.
				offset.x = Math.trunc(this.frame.w / 2);
				offset.y = Math.trunc(this.frame.h / 2);
			} else if (this.flags & ButtonFlags.BG1_PAPERDOLL) {
				// Display as-is.
			} else {
				// Center the first picture, and align the rest to that.
				offset.x = Math.trunc(this.frame.w / 2) - Math.trunc(first.Frame.w / 2) + first.Frame.x;
				offset.y = Math.trunc(this.frame.h / 2) - Math.trunc(first.Frame.h / 2) + first.Frame.y;
			}
			const blitFlags = this.flags & ButtonFlags.HORIZONTAL ? BlitFlags.HALFTRANS : BlitFlags.NONE;
			for (; iter < this.pictureList.length; ++iter) {
				video.blitSprite(
					this.pictureList[iter],
					new Point(drawFrame.x + offset.x, drawFrame.y + offset.y),
					null,
					blitFlags,
				);
			}
		}

		// Button label (Button.cpp:224).
		this.drawLabel(video, drawFrame);

		if (!(this.flags & ButtonFlags.NO_IMAGE)) {
			for (const border of this.borders) {
				if (!border?.enabled) continue;
				const frRect = border.rect;
				const r = new Region(
					new Point(drawFrame.x + frRect.x, drawFrame.y + frRect.y),
					frRect.size,
				);
				if (this.pulseBorder && !border.filled) {
					// GlobalColorCycle.Blend(ColorWhite, border.color) (Button.cpp:234).
					const mix = globalColorCycle.blend(ColorWhite, border.color);
					video.drawRect(r, mix, border.filled, BlitFlags.BLENDED);
				} else {
					video.drawRect(r, border.color, border.filled, BlitFlags.BLENDED);
				}
			}
		}
	}

	/** DrawLabel (Button.cpp:243–312), with the injected VideoDriver. */
	drawLabel(video, rgn) {
		if (!this.hasText) return;
		// DEVIATION: upstream assumes a non-null font (ctor guarantees GetButtonFont());
		// a missing font is a host wiring failure — logged, once per button.
		if (!this.font) {
			if (!this.#warnedNoFont) {
				this.#warnedNoFont = true;
				Log(
					LogLevel.ERROR,
					"Button",
					"button {} has text but no font: host did not inject services.getButtonFont",
					this.controlId ?? "",
				);
			}
			return;
		}

		// "luckily there's no button which sinks when selected AND has a text label"
		let align = 0;
		if (this.flags & ButtonFlags.ALIGN_LEFT) {
			align |= IE_FONT_ALIGN_LEFT;
		} else if (this.flags & ButtonFlags.ALIGN_RIGHT) {
			align |= IE_FONT_ALIGN_RIGHT;
		} else {
			align |= IE_FONT_ALIGN_CENTER;
		}

		if (this.flags & ButtonFlags.ALIGN_TOP) {
			align |= IE_FONT_ALIGN_TOP;
		} else if (this.flags & ButtonFlags.ALIGN_BOTTOM) {
			align |= IE_FONT_ALIGN_BOTTOM;
		} else {
			align |= IE_FONT_ALIGN_MIDDLE;
		}

		const r = new Region(new Point(rgn.x, rgn.y), new Size(rgn.w, rgn.h));
		if (
			(this.flags & (ButtonFlags.PICTURE | ButtonFlags.ANCHOR)) ===
			(ButtonFlags.PICTURE | ButtonFlags.ANCHOR)
		) {
			// Reuse mostly unused Anchor system to finetune label placement per-game via
			// python; relative anchors from the aligned-to side. "nobody sets the anchor
			// flags bit, so it doesn't come into play" (Button.cpp:273–275). NOTE the
			// upstream asymmetry kept verbatim: LEFT tests flags, RIGHT tests align.
			const anchor = this.anchor ?? { x: 0, y: 0 }; // Point default zero (Button.h:173)
			if (this.flags & ButtonFlags.ALIGN_LEFT) {
				r.x += anchor.x;
				r.w -= anchor.x;
			} else if (align & IE_FONT_ALIGN_RIGHT) {
				r.w -= anchor.x;
			}
			if (align & IE_FONT_ALIGN_TOP) {
				r.y += anchor.y;
				r.h -= anchor.y;
			} else if (align & IE_FONT_ALIGN_BOTTOM) {
				r.h -= anchor.y;
			}
		} else if (this.flags & ButtonFlags.ANCHOR) {
			const anchor = this.anchor ?? { x: 0, y: 0 };
			r.x += anchor.x;
			r.y += anchor.y;
			r.w -= anchor.x;
			r.h -= anchor.y;
		} else {
			const metrics = {
				size: new Size(r.w, r.h),
				numChars: 0,
				numLines: 0,
				forceBreak: false,
			};
			this.font.stringSize(this.text, metrics);
			if (metrics.numLines === 1 && ButtonAlignmentFlags & this.flags) {
				// FIXME (upstream): "I'm unsure when exactly this adjustment applies..."
				// "we do know that if a button is multiline it should not have margins"
				r.expandAllSides(-5);
			}
		}

		const c = new Color(this.textColor.r, this.textColor.g, this.textColor.b, this.textColor.a);
		if (this.state === ButtonState.DISABLED || this.isDisabled()) {
			// ieByte compound assignment truncates (Button.cpp:305–309).
			c.r = Math.trunc(c.r * 0.66);
			c.g = Math.trunc(c.g * 0.66);
			c.b = Math.trunc(c.b * 0.66);
		}

		const colors = new PrintColors(c, this.textBGColor);
		this.font.print(r, this.text, align, colors, video);
	}

	/** IsAnimated (Button.cpp:338–353): anything that needs per-frame redraws. */
	isAnimated() {
		if (this.animation?.isActive()) return true;
		if (this.overlayAnim?.isPlaying()) return true;
		return this.pulseBorder;
	}

	/** IsOpaque (Button.cpp:355–367). DEVIATION: null-safe on a missing animation frame
	 * (upstream dereferences Current() unconditionally). */
	isOpaque() {
		if (super.isOpaque()) return true;
		if (this.animation && this.animation.current?.hasTransparency?.() === false) return true;
		if (
			this.picture &&
			!(this.flags & ButtonFlags.NO_IMAGE) &&
			this.picture.hasTransparency() === false
		)
			return true;
		return false;
	}

	/** SetTextColor (Button.cpp:659–666). */
	setTextColor(color, bg = false) {
		if (bg) this.textBGColor = color;
		else this.textColor = color;
		this.markDirty();
	}

	/** EnablePulsating (Button.h:130). */
	enablePulsating(pulse) {
		this.pulseBorder = pulse;
	}

	/** SetAnimation (Button.cpp:616–627). DEVIATION: upstream stores a
	 * "{ControlID}_ANIM" key in the core dictionary (Button.cpp:621–625);
	 * the port has no dictionary seam, GUI scripts read button.animation directly. */
	setAnimation(anim) {
		this.animation = anim;
		this.markDirty();
	}

	/** SetPictureClipping (Button.h:143) — just moves `Clipping`; the draw path
	 * (Button.cpp:159–175) interprets it, so no dirty mark upstream. */
	setPictureClipping(clip) {
		this.clipping = clip;
	}

	/** SetHorizontalOverlay (Button.cpp:669–677). DEVIATION: injected clock for the
	 * ColorAnimation constructor (see GUIAnimation.js).
	 * Port deviation (rule 25; RAISEDGREY-1): upstream takes the new colours only when the clip
	 * falls. Death is grey at clip 0 and life is red above it, so a raised hero stayed grey. */
	setHorizontalOverlay(clip, src, dest) {
		const { begin, end } = this.overlayAnim;
		const same = (a, b) => a.r === b.r && a.g === b.g && a.b === b.b;
		const recoloured = !same(begin, src) || !same(end, dest);
		if (this.clipping > clip || recoloured || !(this.flags & ButtonFlags.HORIZONTAL)) {
			this.setFlags(ButtonFlags.HORIZONTAL, BitOp.OR);
			this.overlayAnim = new ColorAnimation(src, dest, false, this.#clock());
		}
		this.clipping = clip;
		this.markDirty();
	}

	/** OnMouseOver (Button.cpp:508–515): a LOCKED button swallows mouse-over. */
	onMouseOver(point, event) {
		if (this.state === ButtonState.LOCKED) return true;
		return super.onMouseOver?.(point, event) ?? false;
	}

	/** OnMouseEnter (Button.cpp:517–532): pressed-while-focused + border pulse.
	 * The mouse event is the **first** argument (View::MouseEnter fires
	 * `OnMouseEnter(me, dop)`), matching onMouseLeave below; reading `point` as the
	 * event made `ButtonState(GEM_MB_ACTION)` undefined, so the pressed-on-hover arm
	 * was dead (r1702 G1). */
	onMouseEnter(event, drag = null) {
		super.onMouseEnter?.(event, drag);
		if (this.isFocused() && event?.buttonStates & GEM_MB.ACTION) {
			this.setState(ButtonState.PRESSED);
		}
		for (const border of this.borders) {
			if (border?.enabled) {
				this.pulseBorder = !border.filled;
				this.markDirty();
				break;
			}
		}
	}

	/** OnMouseLeave (Button.cpp:534–548): release a hover press, stop the pulse.
	 * A press is only unwound when no drag is running or when **this** button is
	 * its source — while another control is being dragged the hovered button keeps
	 * its pressed state (Button.cpp:540). */
	onMouseLeave(event, drag = null) {
		super.onMouseLeave?.(event, drag);
		if (this.state === ButtonState.PRESSED && (!drag || drag.dragView === this)) {
			this.setState(ButtonState.UNPRESSED);
		}
		if (this.pulseBorder) {
			this.pulseBorder = false;
			this.markDirty();
		}
	}

	/** CompleteDragOperation (Button.cpp:440–447): the button that was dragged
	 * loses its selection border — dropping an icon does not leave it framed. */
	completeDragOperation(dop) {
		if (dop.dragView === this) {
			// this was the dragged view
			this.enableBorder(1, false);
		}
		super.completeDragOperation?.(dop);
	}

	/** DragCursor (Button.cpp:450–456): the button picture — the item icon — rides
	 * the cursor; otherwise the control's own (debug-only) drag cursor. */
	dragCursor() {
		if (this.picture) return this.picture;
		return super.dragCursor();
	}

	/** OnMouseDown (Button.cpp:460–479): with an item on the cursor only drop targets react. */
	onMouseDown(point, event) {
		if (
			this.window?.manager?.services?.getDraggedItem?.() &&
			!this.supportsAction(ControlAction.DragDropDest)
		)
			return true;
		if (event?.button === GEM_MB.ACTION) {
			if (this.state === ButtonState.LOCKED) {
				this.setState(ButtonState.LOCKED_PRESSED);
				return true; // Button.cpp:468–470
			}
			this.setState(ButtonState.PRESSED);
			if (this.flags & ButtonFlags.SOUND) {
				// PlayDefaultSound(DS_BUTTON_PRESSED, SFXChannel::GUI) (Button.cpp:473–475)
				this.window?.manager?.services?.playDefaultSound?.(DS.DS_BUTTON_PRESSED, SFXChannel.GUI);
			}
		}
		return super.onMouseDown(point, event);
	}

	/** OnMouseUp (Button.cpp:481–506): a release while the interface-level code
	 * holds a dragged item is a drop, and only the *first* press of a click
	 * sequence counts as one (`me.repeats == 1`). */
	onMouseUp(point, event) {
		if (this.window?.manager?.services?.getDraggedItem?.() && (event?.repeats ?? 1) === 1) {
			// if something was dropped, but it isn't handled here: it didn't happen
			if (!this.supportsAction(ControlAction.DragDropDest)) return false;
			return this.performAction(ControlAction.DragDropDest);
		}
		// Button.cpp:494–499: a locked press snaps back to locked; anything else is
		// released before the click is toggled. (The port-side onMouseCancel() that
		// used to run here did the same unwind; upstream's own block is now inlined
		// in upstream's order so a drop leaves the pressed state alone.)
		if (this.state === ButtonState.LOCKED_PRESSED) {
			this.setState(ButtonState.LOCKED);
		} else if (this.state !== ButtonState.LOCKED) {
			this.setState(ButtonState.UNPRESSED);
		}
		// the primary button always toggles; others only toggle non-check/radio
		// buttons (Button.cpp:501–505)
		if (
			event?.button === GEM_MB.ACTION ||
			!(this.flags & (ButtonFlags.CHECKBOX | ButtonFlags.RADIOBUTTON))
		) {
			this.doToggle();
		}
		return super.onMouseUp(point, event);
	}

	// No OnKeyPress override: Button.cpp has none, so RETURN falls through to
	// Control::OnKeyPress (Control.cpp:328–334 → PerformAction()).

	onMouseCancel() {
		// A lost host pointer capture unwinds the press without dispatching a click.
		if (this.state === ButtonState.LOCKED_PRESSED) this.state = ButtonState.LOCKED;
		else if (this.state === ButtonState.PRESSED) this.state = ButtonState.UNPRESSED;
		this.markDirty();
	}

	/** Authored BAM references exposed for inspection. */
	setImages(images) {
		this.images = images;
	}

	/** SetImage (Button.cpp:52–83). */
	setImage(type, image) {
		if (type === ButtonImage.None) {
			this.buttonImages.fill(null);
			this.setFlags(ButtonFlags.NO_IMAGE, BitOp.AND);
		} else {
			this.buttonImages[type] = image;
		}
		this.markDirty();
	}

	/** State image selection (Button.cpp:120–143). */
	getStateImage(state = this.state) {
		if (this.flags & ButtonFlags.NO_IMAGE) return null;
		switch (state) {
			case ButtonState.PRESSED:
			case ButtonState.FAKEPRESSED:
				return this.buttonImages[ButtonImage.Pressed];
			case ButtonState.SELECTED:
				return this.buttonImages[ButtonImage.Selected];
			case ButtonState.DISABLED:
			case ButtonState.FAKEDISABLED:
				return this.buttonImages[ButtonImage.Disabled];
			default:
				return this.buttonImages[ButtonImage.Unpressed];
		}
	}

	/** SetPicture (Button.cpp:598–614) fits an oversized picture to the button width.
	 * Port deviation (rule 25; ICONHALF-1): upstream divides by a whole number (:604–606); see
	 * Video.spriteFit. */
	setPicture(picture) {
		this.pictureList.length = 0;
		const tooWide = picture && this.frame.w > 0 && picture.Frame.w > this.frame.w;
		this.picture = tooWide ? (VideoDriver?.spriteFit(picture, this.frame.w) ?? picture) : picture;
		this.setFlags(ButtonFlags.PICTURE, this.picture ? BitOp.OR : BitOp.NAND);
		this.markDirty();
	}

	/** StackPicture / ClearPictureList (Button.cpp:631–645) — composite icons. */
	stackPicture(picture) {
		this.pictureList.push(picture);
		this.setFlags(ButtonFlags.PICTURE, BitOp.OR);
		this.markDirty();
	}
	clearPictureList() {
		this.pictureList.length = 0;
		this.markDirty();
	}

	/** @deprecated Thin delegate onto the ported drawSelf (View::Draw is the real entry;
	 * kept while the interim host mirror still paints buttons through drawImage). The region is
	 * copied — upstream DrawSelf mutates its pass-by-value rgn (PushOffset). */
	drawImage(video, { frame = this.frame } = {}) {
		this.drawSelf(video, new Region(frame.origin.x, frame.origin.y, frame.w, frame.h), null);
	}

	/** HitTest (Button.cpp:645–655) uses the unpressed image for every state. */
	hitTest(p) {
		if (!super.hitTest(p)) return false;
		const image = this.buttonImages[ButtonImage.Unpressed];
		return Boolean(
			this.picture || this.pictureList.length || !image || !image.isPixelTransparent(p),
		);
	}

	/** Existing label accessor. */
	buttonText() {
		return this.queryText();
	}

	setFlags(arg, opcode) {
		return super.setFlags(arg, opcode ?? BitOp.OR);
	}
}
