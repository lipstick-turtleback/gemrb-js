// SPDX-License-Identifier: GPL-2.0-or-later
// Soak test: load areas from a real game folder, drop a level-7 party in, run N game ticks and
// report every exception (unique by message + top stack frame) and logged ERROR; WARN=1 adds the warnings.
// node scripts/soak-area.mjs [AR0604,AR0300|all] [ticks=300] [gameRoot]

import { bootEngine, composeAreaView, IE, Point, parseChitinKey } from "@gemrb-js/engine";
import { ArchiveFilesystem } from "@gemrb-js/formats/core/Resources/archive-fs.js";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { NodeFilesystem } from "@gemrb-js/platform-node/filesystem";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

const arg = process.argv[2] ?? "AR0604";
const TICKS = Number(process.argv[3] ?? 300);
// KEY=dlc/sod-dlc.zip/mod.key: what an expansion adds, instead of the game's own
const KEY = process.env.KEY ?? "chitin.key";
const GAME = process.argv[4] ?? gameFolder("Baldur's Gate II Enhanced Edition/");
const found = new Map();
const note = (kind, area, msg) => {
	const k = `${kind} ${msg}`;
	const e = found.get(k) ?? { n: 0, areas: new Set() };
	e.n++;
	e.areas.add(area);
	found.set(k, e);
};
let cur = "";
// INVARIANTS=1: after every tick, every actor on the map must hold integer stats, a finite
// in-bounds position, current HP within its modified maximum (pcf_hitpoint's clamp,
// Actor.cpp:1149–1185, once the delayed checkHP pass of Actor.cpp:2827–2838 has run) and an
// APR in the stat's reachable range. A breach is a gameplay-logic bug (or a data shape to classify).
const firstSeen = new WeakMap(); // actor → first soak tick it was seen (weak: no retention)
const checkInvariants = (map, area, tick) => {
	const w = map.tileProps?.size?.w * 16 || Infinity;
	const h = map.tileProps?.size?.h * 12 || Infinity;
	for (const a of map.actors) {
		const who = a.scriptName || a.getName?.() || "?";
		for (const [label, arr] of [
			["base", a.BaseStats],
			["modified", a.Modified],
		]) {
			const i = arr.findIndex((v) => !Number.isInteger(v));
			if (i >= 0) note("INVARIANT", area, `${label} stat ${i} = ${arr[i]} (${who})`);
		}
		if (!Number.isFinite(a.Pos?.x) || !Number.isFinite(a.Pos?.y))
			note("INVARIANT", area, `position ${a.Pos?.x},${a.Pos?.y} (${who})`);
		else if (a.Pos.x < 0 || a.Pos.y < 0 || a.Pos.x > w || a.Pos.y > h)
			note("INVARIANT", area, `position ${a.Pos.x},${a.Pos.y} outside ${w}x${h} (${who})`);
		const dead = a.BaseStats[IE.IE_STATE_ID] & IE.STATE_DEAD;
		// The HP clamp after a max-HP change is delayed until game time moves on (checkHP,
		// Actor.cpp:2825–2841), so the grace period counts from when *this actor* first
		// appeared: script-created actors join mid-soak (r2300).
		if (!firstSeen.has(a)) firstSeen.set(a, tick);
		const age = tick - firstSeen.get(a);
		if (age > 10 && !dead && (a.BaseStats[IE.IE_HITPOINTS] | 0) > a.Modified[IE.IE_MAXHITPOINTS])
			note(
				"INVARIANT",
				area,
				`hp ${a.BaseStats[IE.IE_HITPOINTS]} > max ${a.Modified[IE.IE_MAXHITPOINTS]} (${who})`,
			);
		const apr = a.Modified[IE.IE_NUMBEROFATTACKS];
		// APR is stored doubled (Actor.cpp:6870) and upstream never caps it: opcode 1 tops out at
		// 10 (FXOpcodes.cpp:1051–1059), the warrior style bonus adds up to 4 on top
		// (Actor.cpp:3103–3106) and improved haste doubles the sum (:2842–2845), so 28 is
		// reachable (Senani01, AR6100). A value past 40 or below 0 is a runaway.
		if (apr < 0 || apr > 40) note("INVARIANT", area, `APR stat ${apr} (${who})`);
	}
};
const text = (f, a) => {
	let i = 0;
	return String(f).replace(/\{\}/g, () => String(a[i++]));
};
// WARN=1: report the warnings too. Names of actors and resources stay in, so read the counts per area.
const WARN = process.env.WARN === "1";
const logger = {
	warning: (o, f, ...a) => {
		if (WARN) note("WARN", cur, `[${o}] ${text(f, a)}`.slice(0, 200));
	},
	error: (o, f, ...a) => note("ERROR", cur, `[${o}] ${text(f, a)}`.slice(0, 200)),
	fatal: (o, f) => note("FATAL", cur, `[${o}] ${f}`),
	once: (o, f, ...a) => {
		if (WARN) note("ONCE", cur, `[${o}] ${text(f, a)}`.slice(0, 200));
	},
	debug() {},
	message() {},
	combat() {},
	getLevel: () => 0,
};
let clock = 0;
const files = new ArchiveFilesystem(new NodeFilesystem(GAME));
const eng = await bootEngine({
	filesystem: files,
	compression: nodeCompression,
	config: { gamePath: GAME },
	logger,
	getMilliseconds: () => clock,
});
// mechanics/runtime/boot-order.md §3: this probe builds its game by hand instead of running the start
// flow, so it drops the Start script Init armed (Interface.cpp:408) like the headless test
// harnesses; otherwise the first updateGameLoop runs Start.OnLoad over the soaked area.
eng.clearNextScript();
// LoadGame(None) (Interface.cpp:2544–2550) — a real new game has its GAM template and the
// WMP loaded before any area runs; without it every GetWorldMap call in an area script
// logs "no world map loaded" (SOAK-26, a probe artifact).
await eng.loadCampaignTemplate();

let names = arg.split(",");
if (arg === "all") {
	const key = await parseChitinKey(await files.open(KEY));
	names = [...key.resources.values()]
		.filter((e) => e.type === 0x3f2)
		.map((e) => e.resRef)
		.sort();
}
for (const name of names) {
	cur = name;
	// MEMLOG=1: heap after the previous area, to spot retention across areas (rule 21)
	if (process.env.MEMLOG) {
		globalThis.gc?.();
		const m = process.memoryUsage();
		console.log(
			`MEM before ${name}: heap ${(m.heapUsed / 2 ** 20).toFixed(0)}M rss ${(m.rss / 2 ** 20).toFixed(0)}M maps ${eng.game.maps.length}`,
		);
	}
	eng.setPause?.(false, { forced: true }); // an earlier area's script may have paused the game
	try {
		const view = await composeAreaView({
			scheduler: eng.scheduler,
			name,
			logger,
			compression: nodeCompression,
		});
		eng.cache.setSearchmap(name, view.searchmap);
		await eng.cache.prefetchArea(name);
		const map = eng.game.getMap(name, true);
		map.initActors?.();
		const ent = view.entities?.entrances?.[0] ?? { pos: { x: 400, y: 400 } };
		const party = [1, 2, 3].map((c, i) =>
			eng.createPartyMember({
				classId: c,
				level: 7,
				animId: 0x6000 + c,
				name: `P${i}`,
				abilities: { str: 16, con: 14 },
			}),
		);
		party.forEach((pc, i) => {
			pc.setPos(new Point((ent.pos?.x ?? 400) + i * 30, ent.pos?.y ?? 400), true);
			map.addActor(pc, true);
			eng.game.joinParty(pc);
		});
		// MOVE=1: send each pc to several random passable searchmap cells (pathfinding, walking, collisions);
		// reports pcs that never arrive/progress as STUCK (searchmap flag bit 0 = PASSABLE).
		if (process.env.MOVE) {
			// The flood fill reads the engine's live search map (TileProps.cpp QuerySearchMap), which
			// carries the closed doors' DOOR_IMPASSABLE painting; the raw `view.searchmap` has no
			// doors, so it sent the party at rooms behind shut doors and reported them STUCK (r2284).
			const tp = map.tileProps;
			const sm = tp
				? {
						width: tp.size.w,
						height: tp.size.h,
						flags: Uint8Array.from({ length: tp.size.w * tp.size.h }, (_, c) => {
							// PathMapFlags (TileProps.h:25–41): PASSABLE 1, DOOR_IMPASSABLE 32
							const f = tp.querySearchMap({ x: c % tp.size.w, y: Math.floor(c / tp.size.w) });
							return f & 1 && !(f & 32) ? 1 : 0;
						}),
					}
				: null;
			// only cells connected (8-neighbourhood flood fill) to the party's start are valid targets
			const cells = [];
			if (sm?.flags) {
				const start = Math.floor(party[0].Pos.y / 12) * sm.width + Math.floor(party[0].Pos.x / 16);
				const seen = new Uint8Array(sm.flags.length);
				const stack = [start];
				seen[start] = 1;
				while (stack.length) {
					const c = stack.pop();
					if (c % 5 === 0) cells.push(c);
					const cx = c % sm.width;
					for (const [dx, dy] of [
						[1, 0],
						[-1, 0],
						[0, 1],
						[0, -1],
						[1, 1],
						[-1, -1],
						[1, -1],
						[-1, 1],
					]) {
						const nx = cx + dx;
						const ny = Math.floor(c / sm.width) + dy;
						if (nx < 0 || ny < 0 || nx >= sm.width || ny >= sm.height) continue;
						const n = ny * sm.width + nx;
						if (!seen[n] && sm.flags[n] & 1) {
							seen[n] = 1;
							stack.push(n);
						}
					}
				}
			}
			let seed = 12345;
			const rnd = () => {
				seed = (seed * 1103515245 + 12345) & 0x7fffffff;
				return seed / 0x7fffffff;
			};
			let progressed = 0;
			for (let leg = 0; leg < 3 && cells.length; leg++) {
				party.forEach((pc) => {
					const c = cells[Math.floor(rnd() * cells.length)];
					const x = (c % sm.width) * 16 + 8;
					const y = Math.floor(c / sm.width) * 12 + 6;
					// direct WalkTo (pure pathfinding/walking); scripted area logic can legitimately veto MoveToPoint
					pc.clearActions?.();
					pc.walkTo(new Point(x, y), 0);
					if (process.env.VERBOSE)
						console.log(name, "target", x, y, "from", pc.Pos.x, pc.Pos.y, "m", pc.movementState);
				});
				const before = party.map((pc) => `${pc.Pos.x},${pc.Pos.y}`);
				for (let t = 0; t < TICKS; t++) {
					clock += 66;
					try {
						eng.updateGameLoop();
					} catch (err) {
						note(
							"THROW",
							name,
							`${err.message} @ ${(err.stack ?? "").split("\n")[1]?.trim().slice(0, 140)}`,
						);
						break;
					}
				}
				party.forEach((pc, i) => {
					if (`${pc.Pos.x},${pc.Pos.y}` !== before[i]) progressed++;
					if (process.env.VERBOSE)
						console.log(
							name,
							"leg",
							leg,
							i,
							before[i],
							"->",
							pc.Pos.x,
							pc.Pos.y,
							"state",
							pc.movementState,
							"cutscene",
							eng.game.gameControl?.inCutSceneMode?.(),
						);
				});
			}
			if (cells.length <= 1 && !view.entities?.entrances?.length) {
				// no ARE entrance: the party stands on the probe's own fallback point, which may be a wall
				note("SKIP", name, "no entrance in the ARE; the fallback start is not walkable");
			} else if (cells.length <= 1) {
				note("SKIP", name, "the entrance pocket has no other reachable cell (closed doors)");
			} else if (!progressed && eng.isPaused?.()) {
				// e.g. a TextScreen action: SetPause(On) until the GUICHAP window closes
				// (Actions.cpp:3701–3711) — a headless probe has no window to close
				note("SKIP", name, "a script paused the game (no window here to resume it)");
			} else if (cells.length && !progressed) {
				note("STUCK", name, "no party member moved in 3 legs");
				if (process.env.LISTSTUCK) console.log("STUCK", name);
			}
		}
		// FIGHT=1: pit the party against the nearest creatures (combat, spell, death, XP paths)
		if (process.env.FIGHT) {
			const foes = map.actors.filter((a) => !eng.game.pcs.includes(a) && !a.isDead?.());
			party.forEach((pc, i) => {
				const foe = foes[i % Math.max(foes.length, 1)];
				if (!foe) return;
				pc.setPos(new Point(foe.Pos.x + 40, foe.Pos.y), true);
				const a = eng.textCompiler.generateActionDirect("NIDSpecial3()", foe);
				if (a) pc.commandActor(a);
				foe.BaseStats[IE.IE_EA] = IE.EA_ENEMY;
				foe.Modified[IE.IE_EA] = IE.EA_ENEMY;
			});
		}
		for (let t = 0; t < TICKS; t++) {
			clock += 66;
			try {
				eng.updateGameLoop();
				// Map::DrawMap runs UpdateDrawingState for every drawn actor (Map.cpp:1033): it advances
				// the animation frames that fire the melee attack projectile (Actor.cpp:7955–7971) and
				// removes corpses. Headless, stand in for the draw pass on every actor (as the combat
				// tests do); before r2300 only REALLYDIED actors were stepped, so FIGHT=1 never landed
				// a melee hit.
				for (const a of map.actors) a.updateDrawingState?.();
				if (process.env.INVARIANTS) checkInvariants(map, name, t);
			} catch (err) {
				const frame = (err.stack ?? "")
					.split("\n")
					.slice(1, 3)
					.map((l) => l.trim().replace(/^at /, ""))
					.join(" <- ");
				note("THROW", name, `${err.message} @ ${frame}`.slice(0, 260));
				break;
			}
		}
		if (process.env.FIGHT && process.env.VERBOSE) {
			const hurt = map.actors.filter(
				(a) => a.Modified[IE.IE_HITPOINTS] < a.Modified[IE.IE_MAXHITPOINTS],
			).length;
			console.log(
				`${name}: ${map.actors.length} actors, ${hurt} below max HP, dead ${map.actors.filter((a) => a.isDead?.()).length}`,
			);
		}
		if (process.env.STATE)
			console.log(
				name,
				"end state: paused",
				eng.isPaused?.(),
				"currentArea",
				eng.game.currentArea,
				"pcs",
				eng.game.pcs.length,
				"cutscene",
				eng.game.gameControl?.inCutSceneMode?.(),
				"dlgflags",
				eng.game.gameControl?.getDialogueFlags?.(),
			);
		for (const pc of eng.game.pcs.slice()) {
			try {
				eng.game.leaveParty?.(pc);
			} catch {}
		}
	} catch (err) {
		note("SETUP", name, `${err.message}`.slice(0, 200));
	}
}
for (const [k, e] of [...found].sort((a, b) => b[1].n - a[1].n))
	console.log(`${e.n}x (${e.areas.size} areas, e.g. ${[...e.areas][0]}) ${k}`);
console.log(`${found.size} unique issues over ${names.length} area(s), ${TICKS} ticks each`);
