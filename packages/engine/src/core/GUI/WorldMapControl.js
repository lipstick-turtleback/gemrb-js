// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/WorldMapControl.cpp core/GUI/WorldMapControl.h
// Purpose: WorldMapControl implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// GemRB port: core/GUI/WorldMapControl.cpp + WorldMapControl.h — the traveling
// world-map control of GUIWMAP: the WMP map MOS panned by Pos, the area icons
// (visited/unvisited/hovered colors, EE flags), the current-area indicator, the
// caption labels, and the scroll/drag/wheel/key panning laws.
//
// Port seam (no global `core`): the class takes a `services` record (the 6th
// constructor argument, after the three upstream colors):
//   getGame()/game                 core->GetGame (WorldMapArea)
//   getWorldMap(area)/worldMap     core->GetWorldMap (current WMP)
//   getGameData()                  gamedata (GetAreaAlias for PST aliases)
//   cursorAt(index)                core->Cursors[…] (IE_CURSOR_GRAB/NORMAL)
//   getDictionary()                core->GetDictionary ("Keyboard Scroll Speed")
//   getString(ref)                 core->GetString (area captions, TravelTime)
//   displaymsg.getColor(index)     displaymsg->GetColor (MAPICNBG/MAPTXTBG)
//   hasFeature(flag)               core->HasFeature (AUTOMAP_INI/JOURNAL_HAS_SECTIONS)
//
// DEVIATION (event space, r1017 law): GemRB converts the raw screen mouse point
// with ConvertPointFromScreen; the port's View dispatch already hands the
// handler the view-local point, so OnMouseOver uses the point as-is.

import { squaredDistance } from "@gemrb-js/formats/core/Geometry.js";
import { PrintColors } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
// Interface::HasFeature (Interface.cpp:1398–1401) — the canonical store, the default for an unset seam (UE-UA-5)
import { hasFeature as coreHasFeature, GFFlags } from "@gemrb-js/formats/core/globals.js";
import { resRefEquals } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region, Size } from "@gemrb-js/formats/core/Region.js";
import { Color, ColorBlack } from "@gemrb-js/formats/core/RGBAColor.js";
import { RAND } from "@gemrb-js/formats/core/RNG.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { WMP_ENTRY, WMPDirection } from "@gemrb-js/formats/core/WorldMap.js";
import { corrects } from "../../games/index.js";
import { IE_CURSOR } from "../../includes/ie_cursors.js";
import { HCStrings } from "../../includes/strrefs.js";
import { GUIColors } from "../DisplayMessage.js";
import { ADIRF } from "../Map.js";
import { Control, ControlAction, ControlType, INVALID_VALUE } from "./Control.js";
import { GEM_KEY, GEM_MB } from "./EventMgr.js";
import { ColorAnimation } from "./GUIAnimation.js";
import { getGuiDictionary } from "./GUIScriptInterface.js";

/** The default GUIScript.cpp CreateView colors (WorldMapControl.cpp:54–59). */
const DEFAULT_NORMAL = new Color(0xf0, 0xf0, 0xf0, 0xff);
const DEFAULT_SELECTED = new Color(0xff, 0, 0, 0xff);
const DEFAULT_NOTVISITED = new Color(0x80, 0x80, 0xf0, 0xff);
/** unhardcoded/shared.js MAPICNBG / MAPTXTBG — the fallbacks when no displaymsg. */
const DEFAULT_MAPICNBG = new Color(0xff, 0xff, 0xff, 0xff);
const DEFAULT_MAPTXTBG = new Color(0, 0, 0, 0);

/** Where the dark edge of a name is drawn (WMAPEDGE-1): all around it, and a little more below. */
const EDGE = [
	[-1, -1],
	[0, -1],
	[1, -1],
	[-1, 0],
	[1, 0],
	[-1, 1],
	[0, 1],
	[1, 1],
	[0, 2],
	[1, 2],
];

export class WorldMapControl extends Control {
	/** WorldMapControl (WorldMapControl.cpp:21–59). `font` is Holder<Font>; the
	 * three colors default to the single-font constructor's values
	 * (WorldMapControl.cpp:54–59). */
	constructor(
		frame,
		font = null,
		normal = DEFAULT_NORMAL,
		selected = DEFAULT_SELECTED,
		notVisited = DEFAULT_NOTVISITED,
		services = {},
	) {
		super(frame);
		this.services = services;
		this.ftext = font; // WorldMapControl.h:68 — Holder<Font> ftext
		this.color_normal = new Color(normal.r, normal.g, normal.b, normal.a);
		this.color_selected = new Color(selected.r, selected.g, selected.b, selected.a);
		this.color_notvisited = new Color(notVisited.r, notVisited.g, notVisited.b, notVisited.a);

		this.Pos = new Point(); // WorldMapControl.h:45
		this.Area = null; // WorldMapControl.h:47 — last pointed WMPAreaEntry
		this.areaIndicator = null; // WorldMapControl.h:48 — set by CreateView
		this.currentArea = ""; // WorldMapControl.h:70
		this.hoverAnim = new ColorAnimation(
			this.displayColor(GUIColors.MAPICNBG, DEFAULT_MAPICNBG),
			this.color_selected,
			true,
			this.#clock(),
		); // WorldMapControl.cpp:28

		this.ControlType = ControlType.WORLDMAP;
		this.setCursor(this.services.cursorAt?.(IE_CURSOR.IE_CURSOR_GRAB) ?? null);

		const game = this.game;
		const worldmap = this.worldMap();
		// Port deviation (rule 25; WMAPHERE-1): a party in a place that is on the map is there. Upstream has only what
		// Map::MoveToNewArea noted (Map.cpp:270), and a script that carries the party away notes nothing: after the
		// ambush of Baldur's Gate the map still set out from Candlekeep, and no way led on.
		const here = game?.currentArea;
		this.currentArea = (here && worldmap?.getArea?.(here)?.AreaName) || (game?.worldMapArea ?? "");
		// WorldMapControl.cpp:35 — gamedata->GetAreaAlias. r1708: this read a `getGameData`
		// seam nothing supplies, so aliased areas never mapped to their world-map entry.
		const gameData = this.services.getGameData?.() ?? this.services.gameData ?? null;
		if (!gameData) this.warnOnce(`no GameData for the area alias of ${this.currentArea}`);
		const entry = gameData?.getAreaAlias(this.currentArea) ?? -1;
		if (entry >= 0) {
			const m = worldmap?.getEntry?.(entry) ?? null;
			if (m) {
				this.currentArea = m.AreaResRef;
			} else {
				this.warnOnce(`area alias ${entry} for ${this.currentArea} has no world-map entry`);
			}
		}

		// ensure the current area and variable-triggered additions are visible
		// immediately (WorldMapControl.cpp:41–43)
		if (worldmap) worldmap.calculateDistances(this.currentArea, WMPDirection.NONE);
		else this.warnOnce("construction without a world map (core->GetWorldMap)");

		this.setAction(ControlAction.ValueChange, () => {
			const map = this.worldMap();
			if (!map) {
				this.warnOnce("ValueChange without a world map");
				return;
			}
			// this also updates visible locations (WorldMapControl.cpp:45–51); the
			// direction is the control's value byte (EnumIndex<WMPDirection>)
			map.calculateDistances(this.currentArea, this.getValue() & 0xff);
		});
	}

	get game() {
		return this.services.getGame?.() ?? this.services.game ?? null;
	}

	/** Interface.cpp:1294–1297 — choose the WMP using the game's active area. */
	worldMap() {
		return this.services.getWorldMap?.(this.game?.currentArea) ?? this.services.worldMap ?? null;
	}

	/** displaymsg->GetColor (DisplayMessage.cpp:257–260), via the injected DisplayMessage. */
	displayColor(index, fallback) {
		return this.services.displaymsg?.getColor?.(index) ?? fallback;
	}

	/**
	 * GetDestinationArea (GUIScript.cpp:2850–2930) — the selected entry as the
	 * travel dictionary GUIMACommon.MoveToNewArea reads. A blocked route or the
	 * current area reports Distance -1 without an Entrance; with
	 * `evaluateEncounter` the WMP's random-encounter link may redirect the target.
	 * @returns {{Target: string, Distance: number, Destination?: string, Entrance?: string, Direction?: number}|null}
	 */
	getDestinationArea(evaluateEncounter = false) {
		const area = this.Area;
		if (!area) return null; // no area was pointed on
		const worldmap = this.worldMap();
		if (!worldmap) {
			this.warnOnce("GetDestinationArea without a world map");
			return null;
		}
		const game = this.game;
		const currentArea = game?.currentArea ?? "";
		const dict = { Target: area.AreaName, Destination: area.AreaName };
		if (resRefEquals(area.AreaName, currentArea)) {
			dict.Distance = -1;
			return dict;
		}

		const { link, encounter } = worldmap.getEncounterLink(area.AreaName) ?? {
			link: null,
			encounter: false,
		};
		if (!link) {
			dict.Distance = -1;
			return dict;
		}
		dict.Entrance = link.DestEntryPoint;
		dict.Direction = link.DirectionFlags;
		const distance = worldmap.getDistance(area.AreaName);
		if (!evaluateEncounter) {
			dict.Distance = distance;
			return dict;
		}

		worldmap.clearEncounterArea();
		if (!encounter) {
			dict.Distance = distance;
			return dict;
		}

		const ambush = () =>
			this.services.displaymsg?.displayConstantString?.(HCStrings.Ambush, GUIColors.XPCHANGE);
		if (link.EncounterChance >= 100) link.EncounterChance -= 100;

		// bounty encounter (GUIScript.cpp:2898–2906)
		const linkdest = worldmap.getEntry(link.AreaIndex);
		// GUIScript.cpp:2905,2921 — compute half the unsigned link cost and
		// convert the subtraction back to the signed distance field.
		const halfLinkDistance = Math.trunc(((link.DistanceScale * 4) >>> 0) / 2);
		const encounterDistance = () =>
			(worldmap.getDistance(linkdest.AreaResRef) - halfLinkDistance) | 0;
		const tmpresref = { value: linkdest.AreaResRef }; // ResRef& out-parameter
		if (game?.randomEncounter?.(tmpresref)) {
			ambush();
			dict.Destination = tmpresref.value;
			dict.Entrance = "";
			dict.Distance = encounterDistance();
			worldmap.setEncounterArea(tmpresref.value, link);
		} else {
			// regular random encounter: find a valid encounter area (GUIScript.cpp:2907–2926)
			const i = RAND(0, 4);
			for (let j = 0; j < 5; j++) {
				const areaRef = link.EncounterAreaResRef[(i + j) % 5];
				if (areaRef && !resRefEquals(areaRef, currentArea)) {
					ambush();
					dict.Destination = areaRef;
					dict.Entrance = "";
					dict.Direction = ADIRF.CENTER;
					dict.Distance = encounterDistance();
					worldmap.setEncounterArea(areaRef, link);
					break;
				}
			}
			if (dict.Distance === undefined) dict.Distance = distance;
		}
		return dict;
	}

	/** GetMilliseconds() seam — the host clock (decision r1018). */
	#clock() {
		return this.window?.manager?.services?.getMilliseconds?.() ?? 0;
	}

	/** Rule 12: every missing seam is logged (once per message, draw paths repeat). */
	warnOnce(message) {
		if (!this.warnings) this.warnings = new Set();
		if (this.warnings.has(message)) return;
		this.warnings.add(message);
		Log(LogLevel.ERROR, "WorldMapControl", message);
	}

	/** WillDraw (WorldMapControl.cpp:61–66) — advance the hover shimmer. */
	willDraw(_video, _drawFrame, _clip) {
		if (this.hoverAnim) this.hoverAnim.next(this.#clock());
	}

	/** DrawSelf (WorldMapControl.cpp:69–162) — MOS, icon pass, indicator, labels. */
	drawSelf(video, drawFrame, _clip) {
		// MapToScreen: rgn.origin - Pos + p (WorldMapControl.cpp:71–73)
		const mapToScreen = (p) => drawFrame.origin.sub(this.Pos).add(p);

		const worldmap = this.worldMap();
		if (!worldmap) {
			this.warnOnce("DrawSelf without a world map");
			return;
		}
		const mos = worldmap.getMapMOS();
		if (!mos) {
			this.warnOnce("DrawSelf without a world map MOS");
			return;
		}
		video.blitSprite(mos, mapToScreen(new Point()));

		const hasFeature = (flag) => (this.services.hasFeature ?? coreHasFeature)(flag);

		const potentialIndicators = [];
		const ec = worldmap.getEntryCount();
		let current = this.currentArea;
		const nearest = worldmap.findNearestEntry(this.currentArea);
		if (nearest) current = nearest.AreaName;

		for (let i = 0; i < ec; i++) {
			const m = worldmap.getEntry(i);
			const status = m.getAreaStatus(false, this.services);
			if (!(status & WMP_ENTRY.VISIBLE)) continue;

			const offset = mapToScreen(m.pos);
			const icon = m.getMapIcon(worldmap.bam);
			if (!icon) continue;

			let flags = BlitFlags.BLENDED;
			if (worldmap.Flags === 0) {
				flags |= hasFeature(GFFlags.AUTOMAP_INI) ? BlitFlags.NONE : BlitFlags.COLOR_MOD;
			} else {
				// only present in EE (SoD): bit 0 colored icons, 1 ignores their
				// palette — both set; currently a guess (WorldMapControl.cpp:97–100)
				if (!(worldmap.Flags & 1)) flags ^= BlitFlags.COLOR_MOD;
				if (worldmap.Flags === 2) flags |= BlitFlags.GREY;
			}

			if (m === this.Area && m.highlightSelected()) {
				video.blitGameSprite(icon, offset, flags, this.hoverAnim.current);
			} else if (!(status & WMP_ENTRY.VISITED)) {
				video.blitGameSprite(icon, offset, flags, this.color_notvisited);
			} else {
				video.blitGameSprite(
					icon,
					offset,
					flags,
					this.displayColor(GUIColors.MAPICNBG, DEFAULT_MAPICNBG),
				);
			}

			// intro and late-chapter candlekeep share the same entry, so both names
			// are checked; bg2 ar1700 has bad data (ar1800) causing two indicators,
			// so the placement below defers (WorldMapControl.cpp:110–120)
			if (
				this.areaIndicator &&
				(resRefEquals(m.AreaResRef, current) || resRefEquals(m.AreaName, current))
			) {
				const ai = this.areaIndicator;
				const indicatorPos = offset.sub(icon.Frame.origin);
				indicatorPos.x += ai.Frame.x + Math.trunc(icon.Frame.w / 2) - Math.trunc(ai.Frame.w / 2);
				// bg2 centered also vertically, while the rest didn't
				if (hasFeature(GFFlags.JOURNAL_HAS_SECTIONS)) {
					indicatorPos.y += ai.Frame.y + Math.trunc(icon.Frame.h / 2) - Math.trunc(ai.Frame.h / 2);
				}
				potentialIndicators.push(indicatorPos);
			}
		}

		// so far only one bad example is known, hence the simple logic
		const indicatorCount = potentialIndicators.length;
		if (indicatorCount === 1) {
			video.blitSprite(this.areaIndicator, potentialIndicators[0]);
		} else if (indicatorCount > 1) {
			video.blitSprite(this.areaIndicator, potentialIndicators[1]);
		}

		// labels in a separate pass, so icons don't overlap them
		for (let i = 0; i < ec; i++) {
			const m = worldmap.getEntry(i);
			if (!(m.getAreaStatus(false, this.services) & WMP_ENTRY.VISIBLE)) continue;
			const caption = m.getCaption(this.services);
			if (!this.ftext || !caption) continue;

			const icon = m.getMapIcon(worldmap.bam);
			if (!icon) continue;
			const iconFrame = icon.Frame;
			const p = m.pos.sub(iconFrame.origin);
			const r2 = new Region(mapToScreen(p), iconFrame.size);

			let fg;
			if (this.Area === m) {
				fg = this.hoverAnim.current;
			} else if (!(m.getAreaStatus(false, this.services) & WMP_ENTRY.VISITED)) {
				fg = this.color_notvisited;
			} else {
				fg = this.color_normal;
			}
			const colors = new PrintColors(fg, this.displayColor(GUIColors.MAPTXTBG, DEFAULT_MAPTXTBG));

			const ts = this.ftext.stringSize(caption);
			ts.w += 10;
			const r = new Region(new Point(r2.x + Math.trunc((r2.w - ts.w) / 2), r2.y + r2.h), ts);
			// Port deviation (owner request, rule 25; WMAPEDGE-1): the names were hard to read on the painted map. Each
			// has a dark edge around its letters now.
			if (corrects(this.services, "WMAPEDGE-1")) {
				const edge = new PrintColors(ColorBlack, ColorBlack);
				for (const [dx, dy] of EDGE)
					this.ftext.print(new Region(r.x + dx, r.y + dy, r.w, r.h), caption, 0, edge, video);
			}
			this.ftext.print(r, caption, 0, colors, video);
		}
	}

	/** ScrollDelta (WorldMapControl.cpp:164–167). */
	scrollDelta(delta) {
		this.scrollTo(this.Pos.add(delta));
	}

	/** ScrollTo (WorldMapControl.cpp:169–190) — a zero pos centers on the current
	 * area; the result is clamped to the MOS extent. */
	scrollTo(pos) {
		this.Pos = new Point(pos.x, pos.y);
		const worldmap = this.worldMap();
		const mos = worldmap?.getMapMOS?.() ?? null;
		if (!mos) {
			this.warnOnce("ScrollTo without a world map MOS");
			return;
		}

		if (pos.isZero()) {
			// center worldmap on current area
			const areaEntry = worldmap.getArea(this.currentArea);
			if (areaEntry) {
				this.Pos.x = areaEntry.pos.x - Math.trunc(this.frame.w / 2);
				this.Pos.y = areaEntry.pos.y - Math.trunc(this.frame.h / 2);
			}
		}

		const maxx = mos.Frame.w - this.frame.w;
		const maxy = mos.Frame.h - this.frame.h;
		// Clamp<int> (globals.h:262–266): max(lower, min(value, upper))
		this.Pos.x = Math.max(0, Math.min(this.Pos.x, maxx));
		this.Pos.y = Math.max(0, Math.min(this.Pos.y, maxy));

		this.markDirty();
	}

	/** OnMouseOver (WorldMapControl.cpp:193–260) — the walkable-entry hit test
	 * (icon frame widened by the caption band), the travel-time tooltip, cursors. */
	onMouseOver(point, _event) {
		if (this.getValue() === INVALID_VALUE) {
			return true;
		}

		this.setCursor(this.services.cursorAt?.(IE_CURSOR.IE_CURSOR_GRAB) ?? null);
		const worldmap = this.worldMap();
		if (!worldmap) {
			this.warnOnce("OnMouseOver without a world map");
			return true;
		}
		// ConvertPointFromScreen(me.Pos()) + Pos — the dispatch already gave us
		// the view-local point (event-space deviation above)
		const mapOff = point.add(this.Pos);

		const oldArea = this.Area;
		this.Area = null;

		const ec = worldmap.getEntryCount();
		let closest = null;
		let closestDist = 0;
		for (let i = 0; i < ec; i++) {
			const ae = worldmap.getEntry(i);

			if ((ae.getAreaStatus(false, this.services) & WMP_ENTRY.WALKABLE) !== WMP_ENTRY.WALKABLE) {
				continue; // invisible or inaccessible
			}

			const icon = ae.getMapIcon(worldmap.bam);
			const rgn = new Region(ae.pos, new Size());
			if (icon) {
				rgn.x -= icon.Frame.x;
				rgn.y -= icon.Frame.y;
				rgn.w = icon.Frame.w;
				rgn.h = icon.Frame.h;
			}
			if (this.ftext) {
				const ts = this.ftext.stringSize(ae.getCaption(this.services));
				ts.w += 10;
				if (ts.w > rgn.w) {
					rgn.x -= Math.trunc((ts.w - rgn.w) / 2);
					rgn.w = ts.w;
				}
				rgn.h += ts.h + this.ftext.LineHeight;
			}
			if (!rgn.pointInside(mapOff)) continue;

			const dist = squaredDistance(mapOff, ae.pos);
			if (!closest || dist < closestDist) {
				closest = ae;
				closestDist = dist;
			}
		}

		if (closest) {
			this.setCursor(this.services.cursorAt?.(IE_CURSOR.IE_CURSOR_NORMAL) ?? null);
			this.Area = closest;
			if (oldArea !== closest) {
				// `core->GetString(HCStrings::TravelTime)` (`WorldMapControl.cpp:247`) resolves through
				// `DisplayMessage::GetStringReference` → the `strings.2da` table, i.e. the enum ordinal
				// is a *row index*, not a TLK strref (`DisplayMessage.cpp:112–125`). Handing 184 to the
				// raw TLK getter printed a Nalia dialog line where the row resolves to "Traveling
				// Hours" (round-52 WMT52-1); `GUIMA.js:362` already used the resolved ref.
				const str = this.services.getHCString?.(HCStrings.TravelTime) ?? "";
				const hours = worldmap.getDistance(this.Area.AreaName);
				if (str && hours >= 0) {
					this.setTooltip(`${str}: ${hours}`);
				}
			}
		}
		if (this.Area === null) {
			this.setTooltip("");
		}

		return true;
	}

	/** OnMouseDrag (WorldMapControl.cpp:261–267) — the action button pans. */
	onMouseDrag(point, event = null) {
		const me = event ?? point;
		if ((me?.buttonStates ?? 0) & GEM_MB.ACTION) {
			this.scrollDelta(new Point(me.deltaX ?? 0, me.deltaY ?? 0));
		}
		return true;
	}

	/** OnMouseLeave (WorldMapControl.cpp:270–275). */
	onMouseLeave(_event) {
		this.Area = null;
		Control.prototype.onMouseLeave.call(this);
	}

	/** OnMouseDown (WorldMapControl.cpp:277–284) — the pressed grab cursor. */
	onMouseDown(point, event) {
		if (event?.button === GEM_MB.ACTION) {
			this.setCursor(this.services.cursorAt?.(IE_CURSOR.IE_CURSOR_GRAB + 1) ?? null);
		}
		return true;
	}

	/** OnMouseUp (WorldMapControl.cpp:286–294). */
	onMouseUp(point, event) {
		if (event?.button === GEM_MB.ACTION) {
			this.setCursor(this.services.cursorAt?.(IE_CURSOR.IE_CURSOR_GRAB) ?? null);
			Control.prototype.onMouseUp.call(this, point, event);
		}
		return true;
	}

	/** OnMouseWheelScroll (WorldMapControl.cpp:296–305) — game y grows downward,
	 * so the wheel's y is inverted. */
	onMouseWheelScroll(delta) {
		this.scrollDelta(new Point(delta.x, -delta.y));
		return true;
	}

	/** OnKeyPress (WorldMapControl.cpp:306–327) — arrows pan by the dictionary's
	 * "Keyboard Scroll Speed" (default 64). */
	onKeyPress(key, _mod) {
		const dict = this.services.getDictionary?.() ?? getGuiDictionary();
		const keyScrollSpd = dict?.get?.("Keyboard Scroll Speed") ?? 64;

		switch (key?.keycode) {
			case GEM_KEY.LEFT:
				this.onMouseWheelScroll(new Point(keyScrollSpd * -1, 0));
				break;
			case GEM_KEY.UP:
				this.onMouseWheelScroll(new Point(0, keyScrollSpd * -1));
				break;
			case GEM_KEY.RIGHT:
				this.onMouseWheelScroll(new Point(keyScrollSpd, 0));
				break;
			case GEM_KEY.DOWN:
				this.onMouseWheelScroll(new Point(0, keyScrollSpd));
				break;
			default:
				return false;
		}
		return true;
	}
}
