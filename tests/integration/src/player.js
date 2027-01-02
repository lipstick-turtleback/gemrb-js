// SPDX-License-Identifier: GPL-2.0-or-later
// Plays a real game as a player does, without a browser: the windows are open, the pointer and the keys go in where a
// page puts them, and a second of the game takes a few milliseconds.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { crc32, deflateSync } from "node:zlib";
import {
	bootEngine,
	getScriptingView,
	IE,
	Inventory,
	PATH_MAP_FLAGS,
	Point,
} from "@gemrb-js/engine";
import { readEngineName } from "@gemrb-js/engine/core/Interface.js";
import { getContainerWindowState } from "@gemrb-js/engine/GUIScripts/Container.js";
import { setSaveDir } from "@gemrb-js/engine/GUIScripts/GUICommon.js";
import { getWorldMapControl } from "@gemrb-js/engine/GUIScripts/GUIMACommon.js";
import { getSlotType, isDraggingItem } from "@gemrb-js/engine/plugins/GUIScript/GUIScript.js";
import { ArchiveFilesystem } from "@gemrb-js/formats/core/Resources/archive-fs.js";
import { WMP_ENTRY } from "@gemrb-js/formats/core/WorldMap.js";
import {
	createGameClock,
	createSDLVideo,
	enterGame,
	gameConfig,
	gameFrame,
	mountEngine,
	runMenus,
} from "@gemrb-js/host";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem, userProfilePathFromEnv } from "@gemrb-js/platform-node/filesystem";
import { createRandomHero, startArea, trainMember } from "@gemrb-js/scenarios";
import { linkInstall } from "@gemrb-js/scenarios/node";

/** Skills by their stat (weapprof.2da). */
const LONG_SWORD = 90;
const SWORD_AND_SHIELD = 112;
/** One step of the engine: 15 in a second (AI_UPDATE_TIME). */
const STEP_MS = 67;

/** The little of a browser that a canvas needs. The pictures come when the player asks for them. */
function fakeBrowser() {
	const waiting = new Map();
	let last = 0;
	const parts = {
		window: new EventTarget(),
		document: Object.assign(new EventTarget(), { hasFocus: () => true }),
		requestAnimationFrame: (callback) => waiting.set(++last, callback) && last,
		cancelAnimationFrame: (id) => waiting.delete(id),
	};
	const before = Object.keys(parts).map((name) => [
		name,
		Object.getOwnPropertyDescriptor(globalThis, name),
	]);
	for (const [name, value] of Object.entries(parts))
		Object.defineProperty(globalThis, name, { configurable: true, value });
	const canvas = Object.assign(new EventTarget(), {
		width: 1366,
		height: 768,
		style: {},
		getContext: () => null,
		getBoundingClientRect: () => ({ left: 0, top: 0, width: 1366, height: 768 }),
		setPointerCapture() {},
		focus() {},
	});
	return {
		canvas,
		draw(now) {
			const due = [...waiting.values()];
			waiting.clear();
			for (const callback of due) callback(now);
		},
		send(target, type, data) {
			const event = Object.assign(new Event(type, { cancelable: true }), data);
			Object.defineProperty(event, "target", { value: canvas });
			parts[target]?.dispatchEvent(event) ?? canvas.dispatchEvent(event);
		},
		close() {
			for (const [name, value] of before)
				if (value) Object.defineProperty(globalThis, name, value);
				else Reflect.deleteProperty(globalThis, name);
		},
	};
}

/** A picture file of RGBA bytes. */
function png(width, height, pixels) {
	const chunk = (name, data) => {
		const body = Buffer.concat([Buffer.from(name), data]);
		const [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
		length.writeUInt32BE(data.length);
		sum.writeUInt32BE(crc32(body));
		return Buffer.concat([length, body, sum]);
	};
	const head = Buffer.alloc(13);
	head.writeUInt32BE(width, 0);
	head.writeUInt32BE(height, 4);
	head.set([8, 6], 8);
	const rows = Buffer.alloc((width * 4 + 1) * height);
	for (let y = 0; y < height; y++)
		rows.set(pixels.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
	return Buffer.concat([
		Buffer.from("89504e470d0a1a0a", "hex"),
		chunk("IHDR", head),
		chunk("IDAT", deflateSync(rows)),
		chunk("IEND", Buffer.alloc(0)),
	]);
}

const fill = (format, values) => {
	let at = 0;
	return String(format).replace(/\{[^}]*\}/g, () => String(values[at++]));
};

/** Starts with the first party that the game has ready, through its own menus (Party.ini, only in Icewind Dale II). */
async function takeReadyParty(player) {
	const named = (text) => player.buttons().some((one) => one.text === text);
	const press = async (text) => {
		if (!(await player.until(() => named(text)))) throw new Error(`no button "${text}"`);
		await player.pressButton(text);
	};
	await press("New Game");
	await press("Lady's Lament");
	await press("Done");
	if (!(await player.until(() => named("Modify Characters")))) throw new Error("no party");
	await press("Done");
}

/**
 * @param {object} options
 * @param {string} options.root a folder for the links to the install and for the saves
 * @param {string} options.game the install
 * @param {string} [options.save] a save made here before, instead of a new game
 * @param {(player: object) => Promise<void>} [options.menus] presses the buttons of the game's own menus until the game
 * starts, instead of a random hero, or of the first ready party where the game has some
 * @param {string} [options.frame] the size of the picture, as in the page's address: "1920x1080"
 * @param {() => number} [options.rand] rolls the new hero
 * @param {(line: string) => void} [options.tell] hears what the game says, and what the engine warns of
 */
export async function startPlayer({
	root,
	game: install,
	save,
	menus: pressMenus,
	frame: size,
	rand = Math.random,
	tell = () => {},
}) {
	linkInstall(root, install);
	const ready = existsSync(join(root, "Party.ini")) ? takeReadyParty : null;
	const menus = save ? null : (pressMenus ?? ready);
	const { HOME } = process.env;
	process.env.HOME = root; // what the engine keeps beside the game, such as a character it exports
	const engineLua = join(root, "engine.lua");
	if (existsSync(engineLua)) {
		const profile = readEngineName(readFileSync(engineLua, "utf8"));
		mkdirSync(join(userProfilePathFromEnv({ HOME: root }), profile, "characters"), {
			recursive: true,
		});
	}
	const browser = fakeBrowser();
	const life = new AbortController();
	let now = 1000;
	let frames = 0;
	/** What the engine complained of: text → how often, and when first. */
	const complaints = new Map();
	const complain =
		(kind) =>
		(owner, format, ...values) => {
			const text = `${kind} [${owner}] ${fill(format, values)}`.slice(0, 400);
			const known = complaints.get(text);
			if (known) known.count++;
			else {
				complaints.set(text, { count: 1, at: frames, area: eng?.game?.currentArea });
				tell(text);
			}
		};
	const none = () => {};
	const logger = {
		warning: complain("warning"),
		error: complain("error"),
		fatal: complain("fatal"),
		once: none,
		debug: none,
		message: none,
		combat: none,
		event: none,
		getLevel: () => 0,
	};
	const frame = gameFrame(size);
	const clock = createGameClock(() => now);
	const video = await createSDLVideo(browser.canvas, {
		backend: "software",
		width: frame.w,
		height: frame.h,
	});
	let eng = null;
	eng = await bootEngine({
		filesystem: new ArchiveFilesystem(new NodeFilesystem(root)),
		compression: nodeCompression,
		config: { ...gameConfig({ frame }), gamePath: root },
		video,
		getMilliseconds: clock.now,
		logger,
	});
	// Pictures cost far more than all the rest, so nothing is painted until somebody wants to see one. The drawing code runs
	// all the same: it moves the animations on.
	const { backend } = video.renderer;
	const painting = { ...backend };
	const blind = (on) => {
		for (const name of ["fillRects", "copy", "geometry", "clear", "present"])
			backend[name] = on ? none : painting[name];
	};
	blind(true);
	const mounted = mountEngine(eng, video, {
		canvas: browser.canvas,
		frame,
		compression: nodeCompression,
		signal: life.signal,
		missing: (area, error) => complain("error")("Player", "area {}: {}", area, error?.stack),
	});

	const player = {
		eng,
		complaints,
		/** The dialogue at this moment: what is asked for, and the answers. */
		talk: null,
		ended: null,
		/** When the player gives up, on the clock of `performance`. */
		deadline: Number.POSITIVE_INFINITY,
		get frames() {
			return frames;
		},
		get game() {
			return eng.game;
		},
		get map() {
			return eng.game.getCurrentArea();
		},
	};
	const plain = (text) =>
		String(text ?? "")
			.replace(/\[[^\]]*\]/g, "")
			.trim();
	let game = null;
	/** The engine goes on by so many steps. What waits on files gets its time between them. */
	player.wait = async (steps = 1) => {
		if (performance.now() > player.deadline)
			throw new Error("the time given to the player is over");
		for (let i = 0; i < steps; i++) {
			now += STEP_MS;
			frames++;
			browser.draw(now);
			if (i % 8 === 0 || game?.waits()) await new Promise((next) => setImmediate(next));
		}
	};
	/** Waits for something to happen, at most so many seconds of the game. */
	player.until = async (seen, seconds = 60) => {
		for (let i = 0; i < seconds * 15; i++) {
			if (seen()) return true;
			await player.wait();
		}
		return Boolean(seen());
	};

	const pointer = ({ x, y }) => ({
		clientX: x,
		clientY: y,
		shiftKey: false,
		ctrlKey: false,
		altKey: false,
		metaKey: false,
	});
	/** Presses at a place of the screen. */
	player.press = async (spot, { button = 0, twice = false } = {}) => {
		const data = { ...pointer(spot), button };
		browser.send("window", "mousemove", data);
		await player.wait();
		for (let i = 0; i < (twice ? 2 : 1); i++) {
			browser.send("canvas", "mousedown", data);
			browser.send("window", "mouseup", data);
		}
		await player.wait();
	};
	/** Turns the wheel over a place: down with a positive number of steps. */
	player.wheel = async (spot, steps = 1) => {
		const turn = { ...pointer(spot), deltaX: 0, deltaY: 100 * Math.sign(steps), deltaMode: 0 };
		browser.send("window", "mousemove", { ...pointer(spot), button: 0 });
		await player.wait();
		for (let i = 0; i < Math.abs(steps); i++) browser.send("canvas", "wheel", turn);
		await player.wait();
	};
	/** Drags from one place of the screen to another, through a place between them. */
	player.drag = async (from, to) => {
		// An item is taken when the pointer has moved a little and is still over it (Window.cpp:376)
		const near = { x: from.x + 12, y: from.y };
		const between = { x: (from.x + to.x) >> 1, y: (from.y + to.y) >> 1 };
		const at = (spot) => ({ ...pointer(spot), button: 0, buttons: 1 });
		browser.send("window", "mousemove", { ...pointer(from), button: 0 });
		await player.wait();
		browser.send("canvas", "mousedown", at(from));
		for (const spot of [near, between, to]) {
			browser.send("window", "mousemove", at(spot));
			await player.wait();
		}
		browser.send("window", "mouseup", at(to));
		await player.wait();
	};
	player.key = async (code, key = code) => {
		const data = { ...pointer({ x: 0, y: 0 }), code, key };
		browser.send("window", "keydown", data);
		browser.send("window", "keyup", data);
		browser.send("document", "keydown", data);
		browser.send("document", "keyup", data);
		await player.wait();
	};
	const windows = () => mounted.windows.manager.windows;
	player.windows = windows;
	/** The control of an open window that shows such a text, for `pressButton`. */
	player.buttons = () => {
		const found = [];
		const walk = (view, window) => {
			for (const one of view.subViews ?? []) {
				if (one.isVisible?.() === false) continue;
				const text = plain(one.text ?? one.queryText?.() ?? "");
				found.push({ window, view: one, id: one.controlID ?? one.ControlID, text });
				walk(one, window);
			}
		};
		for (const window of windows()) if (window.isVisible()) walk(window, window);
		return found;
	};
	player.pressView = (view, how) => {
		const { x, y } = view.convertPointToScreen(new Point(view.frame.w >> 1, view.frame.h >> 1));
		return player.press({ x, y }, how);
	};
	player.pressButton = async (text) => {
		const found = player.buttons().find((one) => one.text.toLowerCase() === text.toLowerCase());
		if (!found) return false;
		await player.pressView(found.view);
		return true;
	};

	/** Saves the picture on the screen, for looking at a run. */
	player.picture = async (file) => {
		blind(false);
		for (const window of mounted.windows.manager.windows) window.markDirty?.();
		if (game) game.draw();
		await (game ? game.draw() : player.wait(2)); // the menus draw themselves
		const { w, h } = frame;
		const shot = video.getScreenshot({ x: 0, y: 0, w, h });
		const pixels = new Uint8Array(w * h * 4);
		for (let y = 0, i = 0; y < h; y++)
			for (let x = 0; x < w; x++, i += 4) {
				const { r, g, b } = shot.getPixel({ x, y });
				pixels.set([r, g, b, 255], i);
			}
		mkdirSync(join(file, ".."), { recursive: true });
		writeFileSync(file, png(w, h, pixels));
		blind(true);
	};
	let start;
	if (save) {
		setSaveDir(eng.guiScriptSvc()); // Icewind Dale II's are in `mpsave`
		const slot = eng.getSaveGames().find((one) => one.getName() === save);
		if (!slot) throw new Error(`no save "${save}" in ${root}`);
		const dir = join(root, slot.getPath());
		const read = (ending) => {
			const file = readdirSync(dir).find((name) => name.toLowerCase().endsWith(ending));
			return file && new Uint8Array(readFileSync(join(dir, file)));
		};
		eng.clearNextScript(); // the start menu
		await eng.loadSavedGame({ gam: read(".gam"), sav: read(".sav"), wmp: read(".wmp") });
		const leader = eng.game.getFirstSelectedPC(true) ?? eng.game.pcs[0];
		start = { area: leader.AreaName || eng.game.currentArea, leader, saved: true };
	} else if (menus) {
		const entered = runMenus(mounted, { signal: life.signal });
		await menus(player);
		let hero = null;
		entered.then((one) => {
			hero = one.pc;
		});
		if (!(await player.until(() => hero))) throw new Error("the menus did not start a game");
		const pc = hero;
		start = { area: pc.AreaName, leader: pc, saved: false };
	} else {
		eng.guiScriptSvc().setVar("oldgame", 1);
		await eng.loadCampaignTemplate();
		const { pc, choices } = await createRandomHero(eng, { rand });
		// The window for the skills, in one line: long sword, and sword and shield.
		const proficiencies = [...Array(2).fill(LONG_SWORD), ...Array(2).fill(SWORD_AND_SHIELD)];
		trainMember(eng, pc, { classId: pc.getBase(IE.IE_CLASS), proficiencies }, 1);
		tell(`hero ${JSON.stringify(choices)}`);
		start = { area: pc.AreaName || startArea(eng), leader: pc, saved: false };
	}

	// The menus do this on the way into a game: among other things, whose death ends it, and the windows around the map.
	if (!menus) eng.guiScriptEngine.runFunction("Game", "EnterGame");

	game = await enterGame(mounted, {
		clock,
		start,
		page: {
			failed: (error) => {
				throw error;
			},
			ended: (exit) => {
				player.ended = { exit };
			},
			arrived: async (area) => tell(`arrived in ${area}`),
		},
	});
	player.host = game;
	await game.openWindows({
		saves: null,
		saveOperation: none,
		onLoadGame: none,
		saveConfig: none,
	});

	const nameOf = (one) => one?.getName?.() || one?.getScriptName?.() || "";
	const show = eng.onDisplayString;
	eng.onDisplayString = (text, actor, how) => {
		tell(`${nameOf(actor)}: ${plain(text)}`);
		return show(text, actor, how);
	};
	const hear = eng.onDialogEvent;
	eng.onDialogEvent = (event) => {
		if (event.type === "line")
			tell(
				`${event.reply ? "  > " : ""}${nameOf(event.entity)}: ${plain(eng.getString(event.strRef))}`,
			);
		else if (event.type === "options" && !event.options.length)
			player.talk ??= { ask: "end", options: [] };
		else if (event.type === "options")
			player.talk = {
				ask: "options",
				options: event.options.map((one) => ({
					index: one.index,
					text: plain(one.text ?? eng.getString(one.strRef)),
				})),
			};
		else if (event.type === "continue" || event.type === "end")
			player.talk = { ask: event.type, options: [] };
		else if (event.type === "ended") player.talk = null;
		return hear(event);
	};

	/** Looks at a place of the world, and says where on the screen it is. */
	player.lookAt = async (place) => {
		eng.control.moveViewportTo(new Point(place.x, place.y), true);
		await player.wait();
		const { viewport } = eng.control;
		return { x: place.x - viewport.x, y: place.y - viewport.y };
	};
	/** Clicks a place of the world. */
	/** Points at a place of the picture without pressing. A pointer that stands still is not asked again who is under it. */
	player.hover = async (at) => {
		browser.send("window", "mousemove", { ...pointer({ x: at.x + 9, y: at.y }), button: 0 });
		browser.send("window", "mousemove", { ...pointer(at), button: 0 });
		await player.wait();
	};
	player.click = async (place, how) => player.press(await player.lookAt(place), how);

	/** Clicks somebody, who may be running: the view stands first, and the press goes where they are now. */
	player.clickActor = async (actor) => {
		const spot = () => ({
			x: actor.Pos.x - eng.control.viewport.x,
			y: actor.Pos.y - eng.control.viewport.y,
		});
		const { x, y } = spot();
		if (x < 120 || y < 60 || x > frame.w - 120 || y > frame.h - 220) await player.lookAt(actor.Pos);
		// A pointer that stands still is not asked again who is under it: come from beside.
		browser.send("window", "mousemove", {
			...pointer({ x: spot().x + 9, y: spot().y }),
			button: 0,
		});
		browser.send("window", "mousemove", { ...pointer(spot()), button: 0 });
		await player.wait();
		if (eng.control.getLastActor() !== actor || !player.alive(actor)) return false;
		// Somebody on the move before a way out: a miss would lead outside.
		if (actor.inMove() && eng.control.overMe?.Destination) return false;
		const data = { ...pointer(spot()), button: 0 };
		browser.send("canvas", "mousedown", data);
		browser.send("window", "mouseup", data);
		await player.wait();
		return true;
	};

	/** Saves the game; it waits where the engine refuses, as shortly after a fight. */
	player.save = async (name) => {
		for (let i = 0; i < 40; i++) {
			const old = eng.getSaveGames().find((one) => one.getName() === name) ?? null;
			if (eng.saveGame(name, old, null, { displaySuccess: false }) === 0) return true;
			await player.wait(15);
		}
		throw new Error(`"${name}" cannot be saved`);
	};
	player.close = () => {
		life.abort();
		game.close();
		eng.close?.();
		browser.close();
		process.env.HOME = HOME;
	};

	const { game: party } = eng;
	player.people = () => player.map.actors.filter((one) => player.alive(one));
	player.find = (name) => {
		const wanted = name.toLowerCase();
		const [hero] = party.pcs;
		const far = (one) => Math.hypot(one.Pos.x - hero.Pos.x, one.Pos.y - hero.Pos.y);
		return player
			.people()
			.filter((one) =>
				[one.getScriptName?.(), one.getName?.(), one.creResRef]
					.map((known) => String(known ?? "").toLowerCase())
					.includes(wanted),
			)
			.sort((a, b) => far(a) - far(b))[0];
	};
	player.enemies = () =>
		player
			.people()
			.filter(
				(one) =>
					!one.InParty &&
					(one.getStat(IE.IE_EA) >= IE.EA_EVILCUTOFF ||
						one.getStat(IE.IE_EA) === IE.EA_GOODBUTRED) &&
					player.alive(one) &&
					player.map.isVisible(one.Pos) &&
					!one.getStat(IE.IE_AVATARREMOVAL),
			);
	player.busy = () =>
		game.waits() || eng.gameControl.inCutscene?.() || eng.control.inDialog() || player.talk;

	/** How often each answer was given: a question that comes back gets another one. */
	const given = new Map();
	const fresh = ({ options }) => {
		const uses = options.map((one) => given.get(one.text) ?? 0);
		return uses.indexOf(Math.min(...uses));
	};
	/** Takes an answer: its place in the list from 0, words of it, or else the first that is new. */
	player.answer = async (which = fresh(player.talk)) => {
		const { talk } = player;
		if (!talk) return false;
		player.talk = null;
		if (talk.ask !== "options") {
			await player.key("Enter");
			if (eng.dialogHandler.dlg && !player.talk) {
				await player.wait(3);
				if (eng.dialogHandler.dlg && !player.talk) player.talk = talk;
			}
			return true;
		}
		const at =
			typeof which === "number"
				? Math.min(which, talk.options.length - 1)
				: talk.options.findIndex((one) => one.text.toLowerCase().includes(which.toLowerCase()));
		if (at < 0) throw new Error(`no answer "${which}" in ${JSON.stringify(talk.options)}`);
		const { text } = talk.options[at];
		given.set(text, (given.get(text) ?? 0) + 1);
		await player.key(`Digit${at + 1}`, String(at + 1));
		await player.wait(2);
		return true;
	};
	/** Listens until nobody speaks any more. `answers` are taken one after the other, then those that are new. */
	player.listen = async (answers = []) => {
		const next = [...answers];
		for (let quiet = 0, i = 0; quiet < 20 && i < 4000; i++) {
			if (player.talk) {
				await player.answer(player.talk.ask === "options" ? next.shift() : 0);
				quiet = 0;
			} else if (player.busy()) quiet = 0;
			else quiet++;
			await player.wait();
		}
	};
	player.talkTo = async (who, answers = [], seconds = 60) => {
		const one = typeof who === "string" ? player.find(who) : who;
		if (!one) throw new Error(`nobody is called ${who}`);
		for (let i = 0; i < seconds / 3 && !player.talk && !eng.control.inDialog(); i++) {
			await player.clickActor(one);
			await player.until(() => player.talk || eng.control.inDialog(), 3);
		}
		if (!player.talk && !eng.control.inDialog()) return false;
		await player.listen(answers);
		return true;
	};
	/** The way to a place, as the engine would walk it, also through what nobody has seen yet. */
	player.route = ({ x, y }, near = 0) => {
		const [hero] = party.pcs;
		const path = player.map.findPath(hero, new Point(x, y), near, 0, true);
		// The path names its corners; the places between them are needed too.
		const route = [];
		let from = hero.Pos;
		for (const node of path?.nodes ?? path ?? []) {
			const { x: nx, y: ny } = node.point ?? node;
			const parts = Math.ceil(Math.hypot(nx - from.x, ny - from.y) / 48) || 1;
			for (let i = 1; i <= parts; i++)
				route.push({
					x: Math.round(from.x + ((nx - from.x) * i) / parts),
					y: Math.round(from.y + ((ny - from.y) * i) / parts),
				});
			from = { x: nx, y: ny };
		}
		return route;
	};
	/**
	 * Walks the whole party to a place, as far as is known at each click. Stops when somebody speaks, an enemy comes or
	 * the party is elsewhere.
	 */
	/** A click here would send the party through a way out. */
	const leadsAway = ({ x, y }) =>
		player.map.tileMap.infoPoints.some(
			({ Destination, outline }) => Destination && outline?.pointIn?.(new Point(x, y)),
		);
	player.walk = async (to, { near = 120, clicks = 40 } = {}) => {
		const [hero] = party.pcs;
		const { area } = game;
		const far = (from) => Math.hypot(from.x - to.x, from.y - to.y);
		const stopped = () => player.talk || player.enemies().length || game.area !== area;
		let before = null;
		player.selectAll();
		for (let i = 0; i < clicks && far(hero.Pos) >= near && !stopped(); i++) {
			// Closer than a rock or a tree lets nobody: then a place farther off will do.
			let route = [];
			for (let off = near >> 1; !route.length && off <= 480; off *= 2)
				route = player.route(to, off);
			route.push(to);
			const seen = route.findLastIndex(
				(spot) => player.map.isExplored(new Point(spot.x, spot.y)) && !leadsAway(spot),
			);
			const spot = route[Math.max(seen, 0)];
			// The same place as before: something small is in the way, or the last steps are not seen.
			const aside =
				before?.x === spot.x && before.y === spot.y ? route[Math.max(seen, 0) >> 1] : spot;
			before = spot;
			await player.click(aside);
			let still = 0;
			let last = "";
			await player.until(() => {
				const now = `${hero.Pos.x},${hero.Pos.y}`;
				still = now === last ? still + 1 : 0;
				last = now;
				return stopped() || still > 8 || far(hero.Pos) < near;
			}, 60);
		}
		return far(hero.Pos) < near;
	};

	/** Places inside a door, a chest or a way out, the nearest first. */
	const spotsIn = (thing) => {
		const [hero] = party.pcs;
		const { outline, BBox } = thing;
		const { x, y, w, h } = outline?.BBox ?? BBox;
		const spots = [];
		for (let i = 0; i <= 12; i++)
			for (let j = 0; j <= 12; j++) {
				const spot = new Point(Math.trunc(x + (w * i) / 12), Math.trunc(y + (h * j) / 12));
				if (outline?.pointIn?.(spot) ?? true) spots.push(spot);
			}
		const far = (spot) => Math.hypot(spot.x - hero.Pos.x, spot.y - hero.Pos.y);
		return spots.sort((a, b) => far(a) - far(b));
	};
	/** Clicks a thing of the place, where the pointer finds it. */
	player.clickThing = async (thing) => {
		for (const spot of spotsIn(thing).slice(0, 40)) {
			const at = await player.lookAt(spot);
			await player.hover(at);
			if (eng.control.overMe !== thing || eng.control.getLastActor()) continue;
			await player.press(at);
			return true;
		}
		return false;
	};
	/** Opens a door. A locked one stays shut. */
	player.open = async (door) => {
		if (!(await player.clickThing(door))) return false;
		await player.until(() => door.isOpen(), 12);
		return door.isOpen();
	};
	/**
	 * Opens a chest, a heap or a shelf, and takes all that one hero can carry (the first, or `pc`).
	 * Returns what is left, null if it stays shut.
	 */
	player.loot = async (container, pc = null) => {
		await player.walk(container.Pos, { near: 150 });
		if (pc) player.game.selectActor(pc, true, 1);
		else player.selectAll();
		await player.until(containerWindow, 2);
		if (!containerWindow() && !(await player.clickThing(container))) {
			// Whoever stands on a heap hides it.
			await player.walk(
				{ x: container.Pos.x + 60, y: container.Pos.y + 40 },
				{ near: 30, clicks: 2 },
			);
			if (!(await player.clickThing(container))) return null;
		}
		const items = () => container.inventory.Slots.filter(Boolean);
		await player.until(containerWindow, 12);
		const window = containerWindow();
		if (!window) return null;
		await player.wait(8);
		for (let left = items().length, i = 0; left && i < 60; i++) {
			await player.pressView(window.getControl(0));
			await player.wait(3);
			if (items().length === left) break;
			left = items().length;
		}
		await player.pressView(window.getControl(51));
		await player.until(() => !containerWindow(), 3);
		return items();
	};
	const windowCalled = (alias) => getScriptingView(alias, 0) ?? null;
	/** Buys by the names the shop shows, once each; the shop has to be open on its buying page. Returns what was got. */
	player.buy = async (names) => {
		const got = [];
		for (const name of names) {
			const window = windowCalled("WINSHOP");
			if (!window) break;
			const row = () => {
				for (let i = 0; i < 6; i++) {
					const label = window.getControl(0x10000012 + i);
					if (label.isVisible() && String(label.text).startsWith(name)) return i;
				}
				return -1;
			};
			const bar = window.getControl(11);
			const end = (down) => {
				const spot = new Point(bar.frame.w >> 1, down ? bar.frame.h - 5 : 5);
				return player.press(bar.convertPointToScreen(spot));
			};
			for (let i = 0; i < 40; i++) await end(false);
			for (let i = 0; i < 60 && row() < 0; i++) await end(true);
			if (row() < 0) continue;
			const before = party.partyGold;
			await player.pressView(window.getControl(5 + row()));
			await player.pressView(window.getControl(2));
			await player.wait(5);
			if (party.partyGold !== before) got.push(name);
		}
		return got;
	};
	const slotButton = (window, slot) => {
		const { gs } = eng.guiScriptSvc();
		for (let i = getSlotType(gs, -1).Count; i > 0; i--) {
			const { ID, Slot } = getSlotType(gs, i);
			if (ID && Slot === slot) return window.getControl(ID);
		}
		return null;
	};
	/** Puts things of the hero's pack on, by dropping them on the figure. Returns those that are worn now. */
	player.wear = async (pc, items, picture = null, into = -1) => {
		party.selectActor(pc, true, 1);
		await player.key("KeyI", "i");
		await player.until(() => windowCalled("WIN_INV"), 5);
		const window = windowCalled("WIN_INV");
		if (!window) return null;
		const worn = [];
		// From the pack, where it has one: the quiver may hold some of the same arrows.
		const slotOf = (item) => {
			const { Slots } = pc.inventory;
			const pack = Slots.findIndex(
				(one, slot) => slot >= Inventory.getInventorySlot() && one?.ItemResRef === item,
			);
			return pack < 0 ? Slots.findIndex((one) => one?.ItemResRef === item) : pack;
		};
		for (const item of items) {
			const slot = slotOf(item);
			const from = slot < 0 ? null : slotButton(window, slot);
			if (!from) continue;
			await player.pressView(from);
			await player.wait(3);
			await player.pressView(into < 0 ? window.getControl(50) : slotButton(window, into));
			await player.wait(3);
			// What lay there hangs on the pointer now, and goes where the new one was.
			if (isDraggingItem(eng.guiScriptSvc().gs)) await player.pressView(from);
			await player.wait(3);
			if (pc.inventory.Slots[slot]?.ItemResRef !== item) worn.push(item);
		}
		if (picture) await player.picture(picture);
		await player.key("KeyI", "i");
		await player.wait(5);
		return worn;
	};
	/** Takes a weapon of the pack into the first weapon slot, in place of what is there. */
	player.wield = (pc, item) => player.wear(pc, [item], null, Inventory.getWeaponSlot());
	const containerWindow = () => getContainerWindowState()?.window ?? null;

	const regions = () => player.map.tileMap.infoPoints;
	/** Goes through the way out that leads to an area: a door of a house, or the edge of the map. */
	player.leave = async (to, name) => {
		const { area } = game;
		const ways = regions().filter(
			(one) =>
				one.Type === 3 &&
				one.Destination.toUpperCase() === to.toUpperCase() &&
				(!name || one.getScriptName().toLowerCase() === name.toLowerCase()),
		);
		if (!ways.length) throw new Error(`no way from ${area} to ${to}`);
		player.selectAll(); // a single member may go into a house and leave the others in the street
		for (const way of ways) {
			const spots = spotsIn(way);
			if (!spots.length) continue;
			const goal = way.TrapLaunch?.x > 0 ? way.TrapLaunch : spots[0];
			await player.walk(goal, { near: 160 });
			if (player.talk || player.enemies().length || game.area !== area) break;
			for (const door of player.map.tileMap.doors)
				if (!door.isOpen() && spotsIn(way).some((spot) => door.outline?.pointIn(spot)))
					await player.open(door);
			if (await player.clickThing(way))
				await player.until(
					() => game.area !== area || player.talk || player.enemies().length || travels(),
					12,
				);
			if (game.area !== area || travels()) break;
		}
		await player.wait(10);
		return game.area !== area || Boolean(travels());
	};
	const travels = () =>
		windowCalled("WIN_TOP") && getWorldMapControl()?.window && getWorldMapControl();
	/** Leaves over an edge of the place ("n", "e", "s" or "w"), and picks where to go on the map of the land. */
	player.journey = async (side, toArea) => {
		const { w, h } = player.map.getSize();
		const depth = { n: ({ y }) => y, s: ({ y }) => h - y, w: ({ x }) => x, e: ({ x }) => w - x }[
			side
		];
		const [hero] = party.pcs;
		const { area } = game;
		const ways = [];
		for (let x = 8; x < w; x += 32)
			for (let y = 6; y < h; y += 24) {
				const spot = new Point(x, y);
				// Not in a corner: there the way out may be that of the other edge.
				const along = side === "n" || side === "s" ? Math.min(x, w - x) : Math.min(y, h - y);
				if (depth(spot) < 200 && along > 400 && player.map.getBlocked(spot) & PATH_MAP_FLAGS.TRAVEL)
					ways.push(spot);
			}
		const far = ({ x, y }) => Math.hypot(x - hero.Pos.x, y - hero.Pos.y);
		for (let i = 0; i < 6 && ways.length && !travels() && game.area === area; i++) {
			ways.sort((a, b) => far(a) - far(b));
			const [way] = ways.splice(0, 12);
			if (!player.route(way, 100).length && far(way) > 100) continue;
			await player.walk(way, { near: 100 });
			if (player.talk || player.enemies().length) return false;
			if (!player.map.isExplored(way)) continue;
			player.selectAll();
			await player.click(way);
			await player.until(
				() => travels() || player.talk || player.enemies().length || game.area !== area,
				40,
			);
		}
		return travels() ? player.pickOnMap(toArea) : game.area === toArea;
	};
	/** The places the map of the land lets the party go to. */
	player.places = () => {
		const entries = travels().worldMap().area_entries;
		return entries.filter(
			(one) =>
				(one.getAreaStatus(false, travels().services) & WMP_ENTRY.WALKABLE) === WMP_ENTRY.WALKABLE,
		);
	};
	player.pickOnMap = async (toArea) => {
		const map = travels();
		const entry = player.places().find((one) => one.AreaName === toArea);
		if (!entry) return false;
		const { area } = game;
		// The middle of the icon: its place is the corner from which it is drawn.
		const icon = entry.getMapIcon(map.worldMap().bam)?.Frame ?? { x: 0, y: 0, w: 0, h: 0 };
		const spot = () =>
			new Point(
				entry.pos.x - icon.x + (icon.w >> 1) - map.Pos.x,
				entry.pos.y - icon.y + (icon.h >> 1) - map.Pos.y,
			);
		const { x, y } = spot();
		if (x < 20 || y < 20 || x > map.frame.w - 20 || y > map.frame.h - 20)
			map.scrollTo(new Point(entry.pos.x - (map.frame.w >> 1), entry.pos.y - (map.frame.h >> 1)));
		await player.wait(2);
		await player.press(map.convertPointToScreen(spot()));
		await player.until(() => game.area !== area, 60);
		await player.wait(10);
		return game.area === toArea;
	};
	/** Selects everybody, as the button for it does. */
	player.selectAll = () => {
		party.selectActor(null, false);
		for (const pc of party.pcs) if (player.alive(pc)) party.selectActor(pc, true);
	};
	/** Attacks whoever is near until no enemy is seen. Returns who is left. */
	player.fight = async ({ seconds = 120, each = () => {} } = {}) => {
		const [hero] = party.pcs;
		const far = (one) => Math.hypot(one.Pos.x - hero.Pos.x, one.Pos.y - hero.Pos.y);
		for (let i = 0; i < (seconds * 15) / 10; i++) {
			const foes = player.enemies().sort((a, b) => far(a) - far(b));
			if (!foes.length || player.talk || !player.alive(hero)) break;
			// A new order now and then: somebody else is near, or the blow has fallen.
			const idle = party.pcs.some((pc) => player.alive(pc) && !pc.CurrentAction);
			if (idle || i % 24 === 0) {
				player.selectAll();
				await player.clickActor(foes[0]);
			}
			await each();
			await player.wait(10);
		}
		return player.enemies();
	};
	player.alive = (actor) =>
		!(actor.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD) && (actor.getStat(IE.IE_HITPOINTS) | 0) > 0;
	game.run();
	await player.wait(5);
	return player;
}
