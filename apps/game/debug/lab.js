// Lab: run any BCS script action on the selected actor from the Debug tools panel — visual effects,
// sounds, spells, creature spawns, screen shake, fades, stances/animations, dialog lines… — to
// exercise engine + host features without waiting for the right moment in a campaign.
// Resources named in the action are prefetched first (the engine's importers are synchronous and
// read from the resource cache), so effects/spells/creatures resolve even though nothing preloaded them.
// SPDX-License-Identifier: GPL-2.0-or-later

import { mainLogger } from "@gemrb-js/engine";

/** @type {Array<{ group: string, label: string, action: string }>} {x}/{y} = a point beside the actor. */
export const LAB_PRESETS = [
	{
		group: "Visual effects",
		label: "Fire pillar on me",
		action: 'CreateVisualEffectObject("SPFIREPI",Myself)',
	},
	{
		group: "Visual effects",
		label: "Entangle at point",
		action: 'CreateVisualEffect("SPENTANG",[{x}.{y}])',
	},
	{
		group: "Visual effects",
		label: "Pain (ICSPAIN) at point",
		action: 'CreateVisualEffect("ICSPAIN",[{x}.{y}])',
	},
	{
		group: "Visual effects",
		label: "Fire shield (ICFIRSDI) on me",
		action: 'CreateVisualEffectObject("ICFIRSDI",Myself)',
	},
	{ group: "Spells", label: "Magic Missile on me", action: 'ForceSpellRES("SPWI112",Myself)' },
	{
		group: "Spells",
		label: "Fireball at point",
		action: 'ForceSpellPointRES("SPWI304",[{x}.{y}])',
	},
	{ group: "Spells", label: "Dimension Door to point", action: "ForceSpellPoint([{x}.{y}],2402)" },
	{ group: "Spells", label: "Disintegrate (me)", action: 'ForceSpellRES("SPWI056",Myself)' },
	{ group: "Spells", label: "Cutscene spell SPIN726", action: "ForceSpell(Myself,3726)" },
	{ group: "Sound", label: "EFF_M20", action: 'PlaySound("EFF_M20")' },
	{ group: "Sound", label: "Scream (TUTHH04)", action: 'PlaySound("TUTHH04")' },
	{ group: "Camera / screen", label: "Screen shake", action: "ScreenShake([30.30],20)" },
	{ group: "Camera / screen", label: "Fade to black", action: "FadeToColor([30.0],0)" },
	{ group: "Camera / screen", label: "Fade from black", action: "FadeFromColor([30.0],0)" },
	{ group: "Animation", label: "Play dead 60", action: "PlayDead(60)" },
	{ group: "Animation", label: "Face north", action: "Face(8)" },
	{ group: "Animation", label: "Move to point", action: "MoveToPoint([{x}.{y}])" },
	{ group: "Text", label: "Overhead line (strref 2815)", action: "DisplayStringHead(Myself,2815)" },
	{ group: "Spawn", label: "Skeleton warrior", action: 'CreateCreature("SKELDED",[{x}.{y}],0)' },
	{ group: "Spawn", label: "Jailkeep golem", action: 'CreateCreature("CSGOLEM",[{x}.{y}],0)' },
	{
		group: "Spawn",
		label: "Assassin (ISHADDUD)",
		action: 'CreateCreature("ISHADDUD",[{x}.{y}],0)',
	},
];

/** Quoted resource names in an action ("SPFIREPI", "SKELDED"…), upper-cased. */
export function quotedRefs(text) {
	return [...text.matchAll(/"([^"]{1,8})"/g)].map((m) => m[1].toUpperCase());
}

/**
 * @param {{
 *   eng: any,
 *   getActor: () => any,
 *   setStatus: (msg: string) => void,
 *   root?: Document | HTMLElement,
 *   signal?: AbortSignal,
 * }} opts
 */
export function mountLab({ eng, getActor, setStatus, root = document, signal }) {
	const presetEl = root.querySelector("#lab-preset");
	const actionEl = root.querySelector("#lab-action");
	const runEl = root.querySelector("#lab-run");
	const stopEl = root.querySelector("#lab-stop");
	if (!presetEl || !actionEl || !runEl) return;

	const groups = new Map();
	for (const p of LAB_PRESETS) {
		if (!groups.has(p.group)) groups.set(p.group, []);
		groups.get(p.group).push(p);
	}
	presetEl.replaceChildren(new Option("Presets…", ""));
	for (const [name, items] of groups) {
		const og = document.createElement("optgroup");
		og.label = name;
		for (const p of items) og.append(new Option(p.label, p.action));
		presetEl.append(og);
	}
	presetEl.addEventListener(
		"change",
		() => {
			if (presetEl.value) actionEl.value = presetEl.value;
		},
		{ signal },
	);

	async function prefetch(text) {
		const cache = eng.cache;
		await Promise.all(
			quotedRefs(text).flatMap((ref) => [
				cache.prefetchVvc?.(ref).catch(() => null),
				cache.prefetchBamFactory?.(ref).catch(() => null),
				cache.prefetchSpell?.(ref).catch(() => null),
				cache.prefetchCreature?.(ref).catch(() => null),
			]),
		);
	}

	async function run() {
		const actor = getActor();
		if (!actor) {
			setStatus("Lab: no actor — select or create a character first");
			return;
		}
		const text = actionEl.value
			.replaceAll("{x}", String(Math.round(actor.Pos.x + 80)))
			.replaceAll("{y}", String(Math.round(actor.Pos.y)))
			.trim();
		if (!text) return;
		try {
			await prefetch(text);
			if (signal?.aborted) return;
			const action = eng.textCompiler?.generateAction(text);
			if (!action) {
				setStatus(`Lab: could not compile "${text}"`);
				return;
			}
			actor.addAction(action, eng.scriptRuntime);
			setStatus(`Lab: ${text} → ${actor.getName?.() || actor.getScriptName?.() || "actor"}`);
		} catch (err) {
			// rule 12: the status line is for the reader of the panel; the console keeps the
			// failure with its cause (an aborted run is a teardown, not a failure).
			if (signal?.aborted) return;
			mainLogger.error("Lab", "{} failed: {}", text, err?.message ?? err);
			setStatus(`Lab: ${err?.message ?? err}`);
		}
	}

	mountScenarios({ eng, getActor, setStatus, root, signal });

	runEl.addEventListener("click", run, { signal });
	actionEl.addEventListener(
		"keydown",
		(ev) => {
			if (ev.key === "Enter") run();
			ev.stopPropagation(); // keep game hotkeys out of the text box
		},
		{ signal },
	);
	stopEl?.addEventListener(
		"click",
		() => {
			const actor = getActor();
			actor?.clearActions?.();
			setStatus("Lab: cleared the actor's action queue");
		},
		{ signal },
	);
}

/** Well-known BG2 store resrefs offered in the store box (any other resref can be typed). */
export const LAB_STORES = [
	"SHOP01",
	"SHOP02",
	"SHOP03",
	"TEMPLE",
	"INN2616",
	"RIBALD",
	"BAG01",
	"SCROLLS",
];

/**
 * World scenarios: locks, traps, picking, disarming, stores and dialog — the cases that need a
 * placed object or NPC. They act on the doors/containers of the CURRENT area, so they work in any
 * area (debug party → pick an area → Lab).
 */
function mountScenarios({ eng, getActor, setStatus, root, signal }) {
	const $ = (id) => root.querySelector(id);
	const objEl = $("#lab-object");
	if (!objEl) return;
	const area = () => eng.game.getCurrentArea();

	const refreshObjects = () => {
		const map = area();
		const keep = objEl.value;
		objEl.replaceChildren();
		if (!map?.tileMap) return;
		const add = (kind, o) => {
			const name = o.getScriptName?.() || o.getName?.() || "";
			if (name) objEl.append(Object.assign(new Option(`${kind}: ${name}`, `${kind}:${name}`)));
		};
		for (const d of map.tileMap.getDoors?.() ?? []) add("door", d);
		for (const c of map.tileMap.getContainers?.() ?? [])
			if (c.containerType !== 5) add("container", c);
		if ([...objEl.options].some((o) => o.value === keep)) objEl.value = keep;
	};
	objEl.addEventListener("focus", refreshObjects, { signal });
	objEl.addEventListener("mousedown", refreshObjects, { signal });
	refreshObjects();

	/** @returns {{ kind: string, name: string, obj: any } | null} */
	const current = () => {
		refreshObjects();
		const [kind, ...rest] = (objEl.value || "").split(":");
		const name = rest.join(":");
		const map = area();
		if (!kind || !name || !map?.tileMap) return null;
		const list = kind === "door" ? map.tileMap.getDoors() : map.tileMap.getContainers();
		const obj = list.find((o) => (o.getScriptName?.() || o.getName?.()) === name);
		return obj ? { kind, name, obj } : null;
	};
	const withObj = (fn) => () => {
		const cur = current();
		if (!cur) return setStatus("Lab: pick a door or container first (area must have one)");
		fn(cur);
	};
	const queue = (text) => {
		const actor = getActor();
		const action = eng.textCompiler?.generateAction(text);
		if (!actor || !action) return setStatus(`Lab: could not queue ${text}`);
		actor.addAction(action, eng.scriptRuntime);
		setStatus(`Lab: ${text} → ${actor.getName?.() || "actor"}`);
	};

	$("#lab-lock")?.addEventListener(
		"click",
		withObj(({ kind, obj, name }) => {
			obj.LockDifficulty = 60;
			if (kind === "door") obj.setDoorLocked(true, false);
			else obj.setContainerLocked(true);
			setStatus(`Lab: ${name} locked (difficulty 60)`);
		}),
		{ signal },
	);
	$("#lab-unlock")?.addEventListener(
		"click",
		withObj(({ kind, obj, name }) => {
			if (kind === "door") obj.setDoorLocked(false, false);
			else obj.setContainerLocked(false);
			setStatus(`Lab: ${name} unlocked`);
		}),
		{ signal },
	);
	$("#lab-trap")?.addEventListener(
		"click",
		withObj(({ obj, name }) => {
			obj.Trapped = 1;
			obj.TrapDetected = 0;
			obj.TrapDetectionDiff = 30;
			obj.TrapRemovalDiff = 40;
			obj.TrapLaunch = { x: obj.Pos?.x ?? 0, y: obj.Pos?.y ?? 0 };
			setStatus(`Lab: ${name} trapped (detect 30 / remove 40)`);
		}),
		{ signal },
	);
	$("#lab-detect")?.addEventListener(
		"click",
		withObj(({ obj, name }) => {
			obj.TrapDetected = 1;
			setStatus(`Lab: trap on ${name} detected`);
		}),
		{ signal },
	);
	$("#lab-use")?.addEventListener(
		"click",
		withObj(({ kind, obj, name }) => {
			if (kind === "container") {
				eng.clickContainer?.(obj, getActor());
				setStatus(`Lab: using container ${name}`);
			} else queue(`OpenDoor("${name}")`);
		}),
		{ signal },
	);
	$("#lab-pick")?.addEventListener(
		"click",
		withObj(({ name }) => queue(`PickLock("${name}")`)),
		{ signal },
	);
	$("#lab-disarm")?.addEventListener(
		"click",
		withObj(({ name }) => queue(`RemoveTraps("${name}")`)),
		{ signal },
	);

	const stores = $("#lab-stores");
	stores?.replaceChildren(...LAB_STORES.map((ref) => new Option(ref)));
	$("#lab-open-store")?.addEventListener(
		"click",
		() => {
			const ref = ($("#lab-store")?.value || "").trim().toUpperCase();
			if (!ref) return setStatus("Lab: enter a store resref (e.g. SHOP01)");
			// `eng.onStoreOpen` is a write-only host hook; the StartStore script action reaches it the
			// same way a real store visit does (EF_OPENSTORE).
			queue(`StartStore("${ref}",Myself)`);
		},
		{ signal },
	);
	$("#lab-talk")?.addEventListener(
		"click",
		() => {
			const pc = getActor();
			const map = area();
			if (!pc || !map) return setStatus("Lab: no actor/area");
			let best = null;
			for (const a of map.actors) {
				if (a === pc || a.InParty || !a.getDialog?.()) continue;
				const d = Math.hypot(a.Pos.x - pc.Pos.x, a.Pos.y - pc.Pos.y);
				if (!best || d < best.d) best = { a, d };
			}
			if (!best) return setStatus("Lab: no NPC with a dialog in this area");
			eng.tryToTalk?.(pc, best.a);
			setStatus(`Lab: talking to ${best.a.getName?.() || best.a.getScriptName?.()}`);
		},
		{ signal },
	);
}
