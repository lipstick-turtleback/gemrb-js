// Pins for the WorldMapControl port (core/GUI/WorldMapControl.cpp:21–329,
// WorldMapControl.h): the WMP MOS panning, icon/label/indicator drawing laws,
// the scrolling clamps and the walkable-entry hover hit test.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	BlitFlags,
	Color,
	ControlAction,
	ControlType,
	GEM_KEY,
	GEM_MB,
	GFFlags,
	GUIColors,
	INVALID_VALUE,
	Point,
	Region,
	Size,
	WMP_ENTRY,
	WMPAreaEntry,
	WorldMapArray,
	WorldMapControl,
} from "../src/index.js";

const GREEN_BLEND = new Color(0x00, 0xff, 0x00, 0xff);

const makeEntry = ({
	name = "AR0600",
	resref = "AR0600",
	status = WMP_ENTRY.VISIBLE,
	seq = 0,
	pos = new Point(50, 40),
	caption = 0xffffffff,
} = {}) => {
	const entry = new WMPAreaEntry();
	entry.AreaName = name;
	entry.AreaResRef = resref;
	entry.AreaStatus = status;
	entry.IconSeq = seq;
	entry.pos = new Point(pos.x, pos.y);
	entry.LocCaptionName = caption;
	return entry;
};

const makeBam = ({ frames = 5, w = 20, h = 10, x = 2, y = 1 } = {}) => ({
	getCycleSize: () => frames,
	getFrame: (frame, seq) => ({ Frame: new Region(x, y, w, h), frame, seq }),
});

const makeMos = (w = 200, h = 120) => ({ Frame: new Region(0, 0, w, h) });

const makeWorldMap = ({ mos = makeMos(), entries = [], flags = 0, bam = makeBam() } = {}) => {
	const calls = { distances: [], nearest: 0, distance: 5, area: null, nearestEntry: null };
	return {
		Flags: flags,
		bam,
		calls,
		getMapMOS: () => mos,
		getEntryCount: () => entries.length,
		getEntry: (i) => entries[i],
		findNearestEntry: () => {
			calls.nearest++;
			return calls.nearestEntry;
		},
		calculateDistances: (name, dir) => {
			calls.distances.push({ name, dir });
			return 0;
		},
		getDistance: () => calls.distance,
		getArea: () => calls.area,
	};
};

const makeVideo = () => {
	const calls = [];
	return {
		calls,
		blitSprite(spr, p) {
			calls.push({ op: "blit", spr, p });
		},
		blitGameSprite(spr, p, flags, tint) {
			calls.push({ op: "gameblit", spr, p, flags, tint });
		},
	};
};

const makeFont = () => {
	const prints = [];
	return {
		LineHeight: 10,
		prints,
		stringSize(s) {
			return new Size(String(s).length * 6, 12);
		},
		print(r, s, align, colors, video) {
			prints.push({ r, s, align, colors, video });
		},
	};
};

const MAPICN_COLOR = new Color(0xaa, 0xbb, 0xcc, 0xff);
const MAPTXT_COLOR = new Color(0x11, 0x22, 0x33, 0x44);

const setup = ({
	frame = new Region(0, 0, 100, 80),
	worldmap = makeWorldMap(),
	font = makeFont(),
	game = { worldMapArea: "AR0600" },
	dict = new Map(),
	hasFeature = () => false,
	alias = () => -1,
	getWorldMap = () => worldmap,
} = {}) => {
	const cursors = [];
	const services = {
		getGame: () => game,
		getWorldMap,
		getGameData: () => ({ getAreaAlias: alias }),
		cursorAt: (i) => {
			cursors.push(i);
			return `cursor:${i}`;
		},
		getDictionary: () => dict,
		getString: (ref) =>
			ref === 184 ? "Travel" : ref === 100 ? "Beregost" : ref === 0xffffffff ? "" : "",
		// `core->GetString(HCStrings::TravelTime)` resolves the enum ordinal through
		// `strings.2da` (`WorldMapControl.cpp:247`, `DisplayMessage.cpp:112–125`): the raw getter
		// above answers TLK 184, which on a real install is a dialogue line, so a tooltip that
		// says "Travel" came from the wrong seam (round-52 WMT52-1).
		getHCString: (idx) => (idx === 184 ? "Traveling Hours" : ""),
		displaymsg: {
			getColor: (i) => (i === GUIColors.MAPICNBG ? MAPICN_COLOR : MAPTXT_COLOR),
		},
		hasFeature,
	};
	const control = new WorldMapControl(frame, font, undefined, undefined, undefined, services);
	return { control, services, worldmap, font, cursors, dict };
};

test("WorldMapControl ctor: default colors, WORLDMAP type, grab cursor, area + distances", () => {
	const worldmap = makeWorldMap();
	const { control, cursors } = setup({ worldmap });

	assert.equal(control.ControlType, ControlType.WORLDMAP);
	assert.equal(control.color_normal.r, 0xf0);
	assert.equal(control.color_normal.g, 0xf0);
	assert.equal(control.color_normal.b, 0xf0);
	assert.equal(control.color_selected.r, 0xff);
	assert.equal(control.color_selected.g, 0x00);
	assert.equal(control.color_notvisited.r, 0x80);
	assert.equal(control.color_notvisited.b, 0xf0);

	// SetCursor(core->Cursors[IE_CURSOR_GRAB]) (WorldMapControl.cpp:31)
	assert.deepEqual(cursors, [44]);
	assert.equal(control.getValue(), INVALID_VALUE);

	// hoverAnim = ColorAnimation(MAPICNBG, color_selected, true) (WorldMapControl.cpp:28)
	assert.equal(control.hoverAnim.repeat, true);
	assert.ok(control.hoverAnim.begin.equals(MAPICN_COLOR));
	assert.ok(control.hoverAnim.end.equals(control.color_selected));

	// currentArea = game->WorldMapArea; GetAreaAlias -1 keeps it; NONE run
	assert.equal(control.currentArea, "AR0600");
	assert.deepEqual(worldmap.calls.distances, [{ name: "AR0600", dir: 0xff }]);
});

test("the map sets out from where the party is, not from where it last left on foot (WMAPHERE-1)", () => {
	// After the ambush of Baldur's Gate a script has carried the party on; worldMapArea still names Candlekeep.
	const from = (currentArea) => {
		const worldmap = makeWorldMap();
		worldmap.getArea = (name) => (name === "AR2700" ? { AreaName: "AR2700" } : null);
		return setup({ worldmap, game: { currentArea, worldMapArea: "AR2600" } }).control.currentArea;
	};
	assert.equal(from("AR2700"), "AR2700");
	assert.equal(from("AR2602"), "AR2600", "a house is not on the map: upstream's note stands");
});

test("WorldMapControl ctor: a PST area alias replaces currentArea with the entry ResRef", () => {
	const entry = makeEntry({ resref: "AR0601" });
	const worldmap = makeWorldMap({ entries: [entry] });
	const { control } = setup({ worldmap, alias: () => 0 });

	assert.equal(control.currentArea, "AR0601");
	assert.deepEqual(worldmap.calls.distances, [{ name: "AR0601", dir: 0xff }]);
});

test("WorldMapControl selects the map from the live area and routes from the party's place on it (WMAPHERE-1)", () => {
	const maps = new WorldMapArray(2);
	const first = maps.getWorldMap(0);
	const second = maps.getWorldMap(1);
	const firstStart = makeEntry({ name: "AR6000", resref: "AR6000" });
	const secondStart = makeEntry({ name: "AR6000", resref: "AR6000" });
	const here = makeEntry({ name: "AR6001", resref: "AR6001" });
	first.addAreaEntry(firstStart);
	second.addAreaEntry(secondStart);
	second.addAreaEntry(here);
	const game = { currentArea: "AR6001", worldMapArea: "AR6000" };
	const { control } = setup({
		game,
		getWorldMap: (area) => maps.getWorldMap(maps.findAndSetCurrentMap(area)),
	});

	assert.equal(control.currentArea, "AR6001");
	assert.equal(control.worldMap() === second, true);
	assert.equal(firstStart.AreaStatus & WMP_ENTRY.VISITED, 0);
	assert.equal(secondStart.AreaStatus & WMP_ENTRY.VISITED, 0);
	assert.equal(here.AreaStatus & WMP_ENTRY.VISITED, WMP_ENTRY.VISITED);
	game.currentArea = "AR6000";
	assert.equal(control.worldMap() === first, true, "selects from the current area again");
});

test("WorldMapControl ValueChange action recalculates distances with the value byte", () => {
	const worldmap = makeWorldMap();
	const { control } = setup({ worldmap });

	control.setValue(2);
	assert.deepEqual(worldmap.calls.distances.at(-1), { name: "AR0600", dir: 2 });

	// the unset value casts to 0xff = WMPDirection::NONE
	control.value = INVALID_VALUE;
	control.performAction(ControlAction.ValueChange);
	assert.deepEqual(worldmap.calls.distances.at(-1), { name: "AR0600", dir: 0xff });
});

test("WorldMapControl WillDraw advances the hover ColorAnimation", () => {
	const { control } = setup();
	control.window = { manager: { services: { getMilliseconds: () => 500 } } };
	control.hoverAnim.current = null;
	control.willDraw(null, null, null);
	assert.ok(control.hoverAnim.current instanceof Color);
});

test("WorldMapControl DrawSelf: MOS at origin-Pos, icon flags/tints, then captions", () => {
	const visited = makeEntry({
		status: WMP_ENTRY.VISIBLE | WMP_ENTRY.ACCESSIBLE | WMP_ENTRY.VISITED,
		caption: 100,
	});
	const unvisited = makeEntry({ pos: new Point(80, 60), status: WMP_ENTRY.VISIBLE });
	const hidden = makeEntry({ pos: new Point(10, 10), status: 0 });
	const worldmap = makeWorldMap({ entries: [visited, unvisited, hidden] });
	const { control, font } = setup({ frame: new Region(5, 3, 100, 80), worldmap });

	control.Pos = new Point(10, 20);
	control.Area = visited;
	visited.SingleFrame = true; // hover color only for single-frame icons
	control.hoverAnim.current = GREEN_BLEND;

	const video = makeVideo();
	control.drawSelf(video, new Region(5, 3, 100, 80), new Region(5, 3, 100, 80));

	// BlitSprite(GetMapMOS(), MapToScreen(Point())) = origin - Pos
	assert.equal(video.calls[0].op, "blit");
	assert.deepEqual(video.calls[0].p, new Point(-5, -17));

	// visited + hovered single-frame icon: the shimmer tint
	assert.equal(video.calls[1].op, "gameblit");
	assert.deepEqual(video.calls[1].p, new Point(45, 23));
	assert.equal(video.calls[1].flags, BlitFlags.BLENDED | BlitFlags.COLOR_MOD);
	assert.equal(video.calls[1].tint, GREEN_BLEND);

	// unvisited icon: color_notvisited (GFFlags.AUTOMAP_INI off → COLOR_MOD)
	assert.deepEqual(video.calls[2].p, new Point(75, 43));
	assert.ok(video.calls[2].tint.equals(control.color_notvisited));
	assert.equal(video.calls[2].flags, BlitFlags.BLENDED | BlitFlags.COLOR_MOD);

	// the hidden entry never draws
	assert.equal(video.calls.length, 3); // MOS, two icons (captions go to the font)
	assert.equal(font.prints.length, 1);

	// caption pass: icon_frame origin subtracted, label centered below the icon
	const print = font.prints[0];
	assert.equal(print.s, "Beregost");
	assert.equal(print.align, 0);
	const ts = new Size("Beregost".length * 6 + 10, 12); // 58 × 12
	const r2x = 5 - 10 + (50 - 2); // 43
	const r2y = 3 - 20 + (40 - 1); // 22
	assert.deepEqual(print.r.origin, new Point(r2x + Math.trunc((20 - ts.w) / 2), r2y + 10));
	assert.deepEqual(print.r.size, ts);
	// PrintColors copies its colours (Font.h:83–89), so the tint is equal, not the same object
	assert.ok(print.colors.fg.equals(control.hoverAnim.current));
	assert.ok(print.colors.bg.equals(MAPTXT_COLOR));
});

test("WorldMapControl DrawSelf: EE WMP flags pick COLOR_MOD/GREY", () => {
	const e = makeEntry({ status: WMP_ENTRY.VISIBLE | WMP_ENTRY.VISITED });
	const run = (flags, hasFeature) => {
		const worldmap = makeWorldMap({ entries: [e], flags });
		const { control } = setup({ worldmap, hasFeature });
		const video = makeVideo();
		control.drawSelf(video, new Region(0, 0, 100, 80), new Region(0, 0, 100, 80));
		return video.calls[1];
	};
	const fresh = () => {
		e.MapIcon = null; // let each run re-evaluate the icon
	};

	fresh();
	assert.equal(run(0, () => true).flags, BlitFlags.BLENDED); // AUTOMAP_INI: no COLOR_MOD
	fresh();
	assert.equal(run(1, () => false).flags, BlitFlags.BLENDED); // bit 0: COLOR_MOD toggled off
	fresh();
	assert.equal(run(2, () => false).flags, BlitFlags.BLENDED | BlitFlags.COLOR_MOD | BlitFlags.GREY);
});

test("WorldMapControl DrawSelf: area indicator is centered on BG2 (JOURNAL_HAS_SECTIONS)", () => {
	const e = makeEntry({ status: WMP_ENTRY.VISIBLE | WMP_ENTRY.VISITED }); // resref matches AR0600
	const worldmap = makeWorldMap({ entries: [e] });
	const { control } = setup({ frame: new Region(5, 3, 100, 80), worldmap });
	control.Pos = new Point(10, 20);
	control.areaIndicator = { Frame: new Region(2, 3, 8, 6) };

	const make = (hasSections) => {
		e.MapIcon = null;
		const wm = makeWorldMap({ entries: [e] });
		const { control: c } = setup({
			frame: new Region(5, 3, 100, 80),
			worldmap: wm,
			hasFeature: (f) => f === GFFlags.JOURNAL_HAS_SECTIONS && hasSections,
		});
		c.Pos = new Point(10, 20);
		c.areaIndicator = { Frame: new Region(2, 3, 8, 6) };
		const video = makeVideo();
		c.drawSelf(video, new Region(5, 3, 100, 80), new Region(5, 3, 100, 80));
		return video.calls.find((call) => call.op === "blit" && call.spr === c.areaIndicator);
	};

	// offset (45,23); indicatorPos = offset - icon origin = (43,22);
	// x += 2 + 20/2 - 8/2 = +8 → 51
	const bg2 = make(true);
	assert.deepEqual(bg2.p, new Point(51, 22 + 3 + 5 - 3)); // y += 3 + 5 - 3 → 27
	const other = make(false);
	assert.deepEqual(other.p, new Point(51, 22));
});

test("WorldMapControl DrawSelf: two matching indicators pick the second (bad WMP data)", () => {
	const a = makeEntry({ status: WMP_ENTRY.VISIBLE | WMP_ENTRY.VISITED, resref: "AR0600" });
	const b = makeEntry({
		status: WMP_ENTRY.VISIBLE | WMP_ENTRY.VISITED,
		resref: "AR1800",
		name: "AR0600",
		pos: new Point(10, 10),
	});
	const worldmap = makeWorldMap({ entries: [a, b] });
	const { control } = setup({ frame: new Region(0, 0, 100, 80), worldmap });
	control.areaIndicator = { Frame: new Region(0, 0, 0, 0) };
	const video = makeVideo();
	control.drawSelf(video, new Region(0, 0, 100, 80), new Region(0, 0, 100, 80));

	// second: offset (10,10) - icon origin (2,1) = (8,9), then +20/2 - 0/2
	const indicator = video.calls.find(
		(call) => call.op === "blit" && call.spr === control.areaIndicator,
	);
	assert.deepEqual(indicator.p, new Point(18, 9));
});

test("WorldMapControl DrawSelf: FindNearestEntry AreaName substitutes the indicator match", () => {
	const e = makeEntry({
		status: WMP_ENTRY.VISIBLE | WMP_ENTRY.VISITED,
		resref: "AR0700",
		name: "AR0200",
	});
	const worldmap = makeWorldMap({ entries: [e] });
	worldmap.calls.nearestEntry = { AreaName: "AR0700" };
	const { control } = setup({ frame: new Region(0, 0, 100, 80), worldmap });
	control.areaIndicator = { Frame: new Region(0, 0, 0, 0) };
	const video = makeVideo();
	control.drawSelf(video, new Region(0, 0, 100, 80), new Region(0, 0, 100, 80));

	const indicator = video.calls.find(
		(call) => call.op === "blit" && call.spr === control.areaIndicator,
	);
	// offset (50,40) - icon origin (2,1) = (48,39), then +20/2 - 0/2 → x 58
	assert.deepEqual(indicator.p, new Point(58, 39));
	assert.equal(worldmap.calls.nearest, 1);
});

test("WorldMapControl DrawSelf: missing MOS or world map logs instead of crashing", () => {
	const noMos = makeWorldMap({ mos: null });
	const { control } = setup({ worldmap: noMos });
	const video = makeVideo();
	control.drawSelf(video, new Region(0, 0, 100, 80), new Region(0, 0, 100, 80));
	assert.equal(video.calls.length, 0);

	const services = {
		getGame: () => ({ worldMapArea: "" }),
		getWorldMap: () => null,
	};
	const bare = new WorldMapControl(
		new Region(0, 0, 100, 80),
		null,
		undefined,
		undefined,
		undefined,
		services,
	);
	bare.drawSelf(video, new Region(0, 0, 100, 80), new Region(0, 0, 100, 80));
	assert.equal(video.calls.length, 0);
});

test("WorldMapControl ScrollTo: zero pos centers on the current area, then clamps", () => {
	const worldmap = makeWorldMap({ mos: makeMos(200, 120) });
	worldmap.calls.area = { pos: new Point(500, 300) };
	const { control } = setup({ frame: new Region(0, 0, 100, 80), worldmap });

	control.scrollTo(new Point(0, 0));
	assert.equal(control.Pos.x, 100); // 500 - 50 = 450 → clamp to 200-100
	assert.equal(control.Pos.y, 40); // 300 - 40 = 260 → clamp to 120-80
	assert.equal(control.dirty, true);

	control.scrollTo(new Point(20, 5));
	assert.equal(control.Pos.x, 20);
	assert.equal(control.Pos.y, 5);
});

test("WorldMapControl ScrollTo: zero pos without a known area starts at 0,0", () => {
	const worldmap = makeWorldMap();
	const { control } = setup({ worldmap });
	control.Pos = new Point(50, 30);
	control.scrollTo(new Point(0, 0));
	assert.equal(control.Pos.x, 0);
	assert.equal(control.Pos.y, 0);
});

test("WorldMapControl ScrollDelta adds then clamps", () => {
	const { control } = setup();
	control.Pos = new Point(10, 30);
	control.scrollDelta(new Point(5, -30));
	assert.equal(control.Pos.x, 15);
	assert.equal(control.Pos.y, 0);
	control.scrollDelta(new Point(1000, 1000));
	assert.equal(control.Pos.x, 100); // 200 - 100
	assert.equal(control.Pos.y, 40); // 120 - 80
});

test("WorldMapControl OnMouseOver: walkable hit, normal cursor, TravelTime tooltip", () => {
	const e = makeEntry({ status: WMP_ENTRY.VISIBLE | WMP_ENTRY.ACCESSIBLE });
	const worldmap = makeWorldMap({ entries: [e] });
	const { control, cursors } = setup({ worldmap });
	control.setValue(1);
	cursors.length = 0;

	assert.equal(control.onMouseOver(new Point(50, 40), {}), true);
	assert.deepEqual(cursors, [44, 0]); // GRAB then NORMAL
	assert.equal(control.Area, e);
	assert.equal(control.tooltip, "Traveling Hours: 5");

	// empty spot clears the tooltip and the pointed area
	assert.equal(control.onMouseOver(new Point(5, 5), {}), true);
	assert.equal(control.Area, null);
	assert.equal(control.tooltip, "");
});

test("WorldMapControl OnMouseOver: the caption band extends the hit rect", () => {
	const e = makeEntry({ caption: 100, status: WMP_ENTRY.VISIBLE | WMP_ENTRY.ACCESSIBLE });
	const worldmap = makeWorldMap({ entries: [e] });
	const { control } = setup({ worldmap });
	control.setValue(1);

	// icon frame 20×10 at (48,39); the 58-px caption band centers out to x 29..87,
	// and the caption height extends the bottom to 39+10+12+10
	assert.equal(control.onMouseOver(new Point(80, 60), {}), true);
	assert.equal(control.Area, e);
});

test("WorldMapControl OnMouseOver: non-walkable entries are skipped", () => {
	const e = makeEntry({ status: WMP_ENTRY.VISIBLE }); // not ACCESSIBLE
	const worldmap = makeWorldMap({ entries: [e] });
	const { control } = setup({ worldmap });
	control.setValue(1);
	control.onMouseOver(new Point(50, 40), {});
	assert.equal(control.Area, null);
});

test("WorldMapControl OnMouseOver: unset value returns before any cursor/tooltip work", () => {
	const e = makeEntry({ status: WMP_ENTRY.WALKABLE });
	const worldmap = makeWorldMap({ entries: [e] });
	const { control, cursors } = setup({ worldmap });
	cursors.length = 0;
	assert.equal(control.onMouseOver(new Point(50, 40), {}), true);
	assert.deepEqual(cursors, []);
	assert.equal(control.Area, null);
});

test("WorldMapControl OnMouseOver: negative distance leaves the tooltip untouched", () => {
	const e = makeEntry({ status: WMP_ENTRY.WALKABLE });
	const worldmap = makeWorldMap({ entries: [e] });
	worldmap.calls.distance = -1;
	const { control } = setup({ worldmap });
	control.setValue(1);
	control.setTooltip("keep");
	control.onMouseOver(new Point(50, 40), {});
	assert.equal(control.Area, e);
	assert.equal(control.tooltip, "keep");
});

test("WorldMapControl OnMouseDrag pans with the action button delta", () => {
	const { control } = setup();
	control.Pos = new Point(20, 20);
	assert.equal(
		control.onMouseDrag(new Point(), { buttonStates: GEM_MB.ACTION, deltaX: 5, deltaY: -3 }),
		true,
	);
	assert.deepEqual(control.Pos, new Point(25, 17));

	// no action button: no scroll
	control.onMouseDrag(new Point(), { buttonStates: GEM_MB.MENU, deltaX: 5, deltaY: 5 });
	assert.deepEqual(control.Pos, new Point(25, 17));
});

test("WorldMapControl OnMouseWheelScroll inverts the game y axis", () => {
	const { control } = setup();
	control.Pos = new Point(20, 20);
	assert.equal(control.onMouseWheelScroll(new Point(2, 3)), true);
	assert.deepEqual(control.Pos, new Point(22, 17));
});

test("WorldMapControl OnKeyPress pans by 'Keyboard Scroll Speed' (default 64)", () => {
	const run = (keycode, speed) => {
		const dict = speed === undefined ? new Map() : new Map([["Keyboard Scroll Speed", speed]]);
		const { control } = setup({ dict });
		control.Pos = new Point(50, 20);
		const handled = control.onKeyPress({ keycode }, 0);
		return { handled, pos: control.Pos };
	};

	assert.deepEqual(run(GEM_KEY.LEFT, 10), { handled: true, pos: new Point(40, 20) });
	assert.deepEqual(run(GEM_KEY.RIGHT, 10), { handled: true, pos: new Point(60, 20) });
	assert.deepEqual(run(GEM_KEY.UP, 10), { handled: true, pos: new Point(50, 30) });
	assert.deepEqual(run(GEM_KEY.DOWN, 10), { handled: true, pos: new Point(50, 10) });
	assert.deepEqual(run(GEM_KEY.LEFT), { handled: true, pos: new Point(0, 20) }); // 50-64 clamps
	assert.deepEqual(run(0x41, 10), { handled: false, pos: new Point(50, 20) });
});

test("WorldMapControl OnMouseDown/Up set the grab/pressed cursors", () => {
	const { control, cursors } = setup();
	control.setValue(1);
	cursors.length = 0;

	control.onMouseDown(new Point(1, 1), { button: GEM_MB.ACTION });
	assert.deepEqual(cursors, [45]); // IE_CURSOR_GRAB + 1

	let clicked = 0;
	control.setAction(ControlAction.Click, () => clicked++);
	control.onMouseUp(new Point(1, 1), { button: GEM_MB.ACTION, mod: 0, repeats: 1 });
	assert.deepEqual(cursors, [45, 44]);
	assert.equal(clicked, 1);

	// the menu button neither swaps cursors nor fires the click action
	control.onMouseDown(new Point(1, 1), { button: GEM_MB.MENU });
	control.onMouseUp(new Point(1, 1), { button: GEM_MB.MENU });
	assert.deepEqual(cursors, [45, 44]);
	assert.equal(clicked, 1);
});

test("WorldMapControl OnMouseLeave drops the pointed area and fires HoverEnd", () => {
	const e = makeEntry();
	const { control } = setup();
	control.Area = e;
	let hoverEnd = 0;
	control.setAction(ControlAction.HoverEnd, () => hoverEnd++);
	control.onMouseLeave({});
	assert.equal(control.Area, null);
	assert.equal(hoverEnd, 1);
});

test("the names on the map have a dark edge in the Enhanced Editions (WMAPEDGE-1)", () => {
	const entry = makeEntry({
		status: WMP_ENTRY.VISIBLE | WMP_ENTRY.ACCESSIBLE | WMP_ENTRY.VISITED,
		caption: 100,
	});
	const area = new Region(0, 0, 100, 80);
	for (const [gameType, edges] of [
		["bgee", 10],
		["bg2", 0],
	]) {
		const { control, services, font } = setup({ worldmap: makeWorldMap({ entries: [entry] }) });
		services.gameType = gameType;
		control.drawSelf(makeVideo(), area, area);
		const name = font.prints.at(-1); // over its edge
		const around = font.prints.slice(0, -1);
		assert.equal(around.length, edges, gameType);
		for (const { r, s, colors } of around) {
			assert.equal(s, name.s);
			assert.deepEqual([colors.fg.r, colors.fg.g, colors.fg.b], [0, 0, 0]);
			assert.ok(Math.abs(r.x - name.r.x) <= 1 && Math.abs(r.y - name.r.y) <= 2);
		}
	}
});
