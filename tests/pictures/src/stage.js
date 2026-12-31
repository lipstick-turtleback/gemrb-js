// SPDX-License-Identifier: GPL-2.0-or-later
// What the release check puts into the game's page before the game starts: a clock that moves only
// when a scene says so, dice that always fall the same, and short names for the scenes' own steps.
// `holdTheDice` and `holdTheClock` are sent to the page as text, so they use nothing from outside.

/**
 * While a game loads, creatures come in side by side and roll in another order each time. So every die
 * shows the same third of its faces until `rollFrom(seed)`, when the scene begins.
 */
export function holdTheDice() {
	window.__grbTakeDice = (seedInstance) => {
		seedInstance(0).engine.next = () => 0x5555555555555555n;
		window.__rollFrom = seedInstance;
	};
}

export function holdTheClock({ start, seed }) {
	const FRAME = 50 / 3; // a sixtieth of a second
	const RealDate = Date;
	const realNow = performance.now.bind(performance);
	const realFrame = window.requestAnimationFrame.bind(window);
	const realCancel = window.cancelAnimationFrame.bind(window);
	let now = start;
	let shown = 1_000_000; // performance.now() once the game runs: later than any loading takes
	let held = false;
	let nextId = 1_000_000_000;
	let waiting = new Map();

	// Sounds would play in real time, and some speech is waited for: the game runs as without speakers.
	window.AudioContext = undefined;
	window.webkitAudioContext = undefined;
	window.Date = class extends RealDate {
		constructor(...args) {
			if (args.length) super(...args);
			else super(Math.floor(now));
		}
		static now() {
			return Math.floor(now);
		}
	};
	performance.now = () => (held ? shown : realNow());
	window.requestAnimationFrame = (callback) => {
		if (!held) return realFrame(callback);
		waiting.set(++nextId, callback);
		return nextId;
	};
	window.cancelAnimationFrame = (id) => (waiting.delete(id) ? undefined : realCancel(id));

	// The silent sound card plays by an interval, and the game waits for some speech to end.
	const realInterval = window.setInterval.bind(window);
	const realClear = window.clearInterval.bind(window);
	const beats = new Map();
	window.setInterval = (callback, ms, ...args) => {
		const beat = { period: Math.max(1, ms), due: 0, call: () => callback(...args) };
		const id = realInterval(() => {
			if (!held) beat.call();
		}, ms);
		beats.set(id, beat);
		return id;
	};
	window.clearInterval = (id) => {
		beats.delete(id);
		realClear(id);
	};
	const beatOn = () => {
		for (const beat of [...beats.values()])
			for (beat.due += FRAME; beat.due >= beat.period; beat.due -= beat.period) beat.call();
	};

	// The page has no toolbar here, from its first layout on: a picture pixel is a game pixel.
	document.addEventListener("DOMContentLoaded", () => {
		const style = document.createElement("style");
		style.textContent = `#perf { display: none !important }
			#topbar { visibility: hidden; height: 0; min-height: 0; padding: 0; border: 0; overflow: hidden }`;
		document.head.append(style);
	});

	const channel = new MessageChannel();
	const turns = [];
	channel.port1.onmessage = () => turns.shift()?.();
	/** Let promises, input and messages through. */
	const turn = () =>
		new Promise((done) => {
			turns.push(done);
			channel.port2.postMessage(0);
		});
	const pause = (ms) => new Promise((done) => setTimeout(done, ms));
	const drawFrame = () => {
		const callbacks = waiting;
		waiting = new Map();
		for (const callback of callbacks.values()) callback(shown);
	};
	/** Real seconds the game may wait for its files inside one step. */
	const PATIENCE = 60;
	async function play(ms) {
		await pause(30); // the browser hands over the input of the step before
		const end = now + ms;
		let waits = 0;
		while (now < end - 0.001) {
			if (window.__grbBusy?.()) {
				if (++waits > PATIENCE * 100) throw new Error("the game waited too long for its files");
				await pause(10);
			} else {
				now += FRAME;
				beatOn();
			}
			shown += FRAME;
			drawFrame();
			await turn();
		}
		await pause(120); // files asked for in the last frames
		drawFrame();
	}

	// The game, or its menu before there is one, is ready and has not drawn a frame of its loop:
	// from here on time is the scene's.
	const ready = new Map();
	for (const handle of ["__grbControl", "__grbMenu"])
		Object.defineProperty(window, handle, {
			configurable: true,
			get: () => ready.get(handle),
			set: (value) => {
				ready.set(handle, value);
				held = true;
				window.__rollFrom(seed);
				window.__stage.measure = window.__grbCreateMeasure(window.__grbParts);
			},
		});
	const manager = () => window.__grbHud?.manager ?? window.__grbMenu;

	const words = (control) =>
		String(control.text ?? "")
			.replace(/\s+/g, " ")
			.trim();
	const windows = () => manager().windows.filter((win) => win.isVisible());
	const middle = (view) => {
		const box = document.getElementById("view").getBoundingClientRect();
		const { w, h } = manager().screen;
		const p = view.convertPointToScreen({
			x: Math.trunc(view.frame.w / 2),
			y: Math.trunc(view.frame.h / 2),
		});
		return [box.left + (p.x * box.width) / w, box.top + (p.y * box.height) / h];
	};
	/** Where a control is: its text, or `[window, control]` by number. The front window comes first. */
	function find(wanted) {
		if (wanted.actor) {
			const actor = g.area.actors.find((a) => !a.InParty && a.getName().startsWith(wanted.actor));
			if (!actor)
				throw new Error(
					`no actor ${wanted.actor} in ${g.game.currentArea}, saw ${g.area.actors.slice(0, 12).map((a) => a.getName())}`,
				);
			return [actor.Pos.x - g.gc.viewport.x, actor.Pos.y - g.gc.viewport.y];
		}
		if (wanted.action !== undefined) {
			const pc = g.game.selected[0];
			const row = pc.getActionButtonRow(new Array(12));
			const id = row.indexOf(wanted.action);
			const button = g.svc.getView("ACTWIN")?.getControl(id);
			if (id < 0 || !button?.isVisible())
				throw new Error(`missing action ${wanted.action} in ${row}`);
			return middle(button);
		}
		const modal = manager().modalWindow();
		const open = modal ? [modal] : windows();
		const byNumber = typeof wanted === "object";
		for (const win of open)
			for (const c of win.controls) {
				if (!c.isVisible()) continue;
				if (
					byNumber
						? c.controlId === wanted.id && (wanted.win ?? win.windowId) === win.windowId
						: words(c).toLowerCase() === wanted.toLowerCase()
				)
					return middle(c);
			}
		const there = open.flatMap((win) =>
			[...win.controls]
				.filter((c) => c.isVisible())
				.map((c) => `${win.windowId}:${c.controlId} ${words(c).slice(0, 24)}`),
		);
		throw new Error(`no visible control ${JSON.stringify(wanted)}; there are ${there.join(", ")}`);
	}

	/** What the scenes' own functions get. */
	const g = {
		get eng() {
			return window.__grbBoot;
		},
		get game() {
			return window.__grbBoot.game;
		},
		get pcs() {
			return window.__grbBoot.game.pcs;
		},
		get area() {
			return window.__grbBoot.game.getCurrentArea();
		},
		get gc() {
			return window.__grbControl;
		},
		get svc() {
			return window.__grbBoot.guiScriptSvc();
		},
		/** Give an actor an action of the game's script language; it is run when their turn comes. */
		act(actor, text) {
			const action = g.svc.gs.generateAction(text);
			if (!action) throw new Error(`the script action does not parse: ${text}`);
			actor.addAction(action);
		},
		select(...members) {
			g.game.selectActor(null, false, 0);
			for (const pc of members.length ? members : g.pcs) g.game.selectActor(pc, true, 0);
		},
		center({ x, y }) {
			g.spot = { x, y };
			window.__grbControl.moveViewportTo({ x, y }, true, 0);
		},
		/** Where the spot last centered is on the screen: near the edge of an area it is not the middle. */
		spotInView() {
			const { x, y } = window.__grbControl.viewport;
			return { x: g.spot.x - x, y: g.spot.y - y };
		},
		foes() {
			return g.area.actors.filter(
				(a) => !a.InParty && a.getStat(234 /* IE_EA */) >= 200 /* EA_EVILCUTOFF */,
			);
		},
		/** The living enemy closest to `actor`. */
		nearestFoe(actor) {
			const away = ({ Pos: { x, y } }) => Math.hypot(x - actor.Pos.x, y - actor.Pos.y);
			const [foe] = g
				.foes()
				.filter((a) => !(a.getStat(206 /* IE_STATE_ID */) & 0x800) /* STATE_DEAD */)
				.sort((a, b) => away(a) - away(b));
			if (!foe) throw new Error("the area has no enemy");
			return foe;
		},
		pause(on = true) {
			window.__grbBoot.setPause(on, { forced: true, quiet: true });
		},
		explore() {
			g.area.fillExplored(true);
		},
	};

	window.__stage = {
		g,
		play,
		find,
		measure: null,
		ready: () => held && Boolean(manager()),
		/**
		 * What is on the screen, and what it says.
		 *
		 * The picture shows what a player sees, but not which window drew a rectangle or which
		 * control holds an empty string — the two questions a useless picture raises. `tools/probe.mjs`
		 * asks this after every step of a scene, so the step that broke it is the step named.
		 */
		probe() {
			const pack = (win) => win.firstScriptingRef?.()?.scriptingGroup?.() ?? "";
			const listed = (win) => {
				// One control listed twice would be drawn twice: a doubled label shows as a bold
				// one and no picture says which window did it.
				const seen = new Set();
				return [...win.controls].map((control) => {
					const twice = seen.has(control);
					seen.add(control);
					return { control, twice };
				});
			};
			return {
				screen: { w: manager().screen?.w ?? 0, h: manager().screen?.h ?? 0 },
				modal: manager().modalWindow()?.windowId ?? null,
				windows: windows().map((win) => ({
					id: win.windowId,
					pack: pack(win),
					frame: [win.frame.x, win.frame.y, win.frame.w, win.frame.h],
					texts: listed(win)
						.filter(({ control }) => control.isVisible())
						.map(({ control, twice }) => ({
							id: control.controlId,
							kind: control.constructor?.name ?? "Control",
							text: words(control),
							frame: [control.frame.x, control.frame.y, control.frame.w, control.frame.h],
							...(twice ? { listedTwice: true } : {}),
						}))
						.filter((control) => control.text),
				})),
			};
		},
		/** What does not fit, in every window on the screen. */
		report(expected) {
			if (
				expected &&
				!windows().some(
					(win) => `${win.firstScriptingRef?.()?.scriptingGroup?.()} ${win.windowId}` === expected,
				)
			) {
				const open = windows().map(
					(win) => `${win.firstScriptingRef?.()?.scriptingGroup?.()} ${win.windowId}`,
				);
				throw new Error(`expected ${expected}, saw ${open.join(", ")}`);
			}
			const issues = [];
			for (const win of windows()) {
				const pack = win.firstScriptingRef?.()?.scriptingGroup?.() ?? "";
				const found = window.__stage.measure(win, () => {
					manager().markAllDirty();
					if (window.__grbDraw) window.__grbDraw();
					else drawFrame(); // the menu draws nothing else
				});
				for (const issue of found) issues.push({ window: `${pack} ${win.windowId}`, ...issue });
			}
			return {
				windows: windows().map((win) => win.windowId),
				issues,
			};
		},
	};
}
