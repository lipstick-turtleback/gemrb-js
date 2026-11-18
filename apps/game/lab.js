// Lab: run any BCS script action on the selected actor from the Debug tools panel — visual effects,
// sounds, spells, creature spawns, screen shake, fades, stances/animations, dialog lines… — to
// exercise engine + host features without waiting for the right moment in a campaign.
// Resources named in the action are prefetched first (the engine's importers are synchronous and
// read from the resource cache), so effects/spells/creatures resolve even though nothing preloaded them.
// SPDX-License-Identifier: GPL-2.0-or-later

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
 * }} opts
 */
export function mountLab({ eng, getActor, setStatus, root = document }) {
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
	presetEl.append(new Option("Presets…", ""));
	for (const [name, items] of groups) {
		const og = document.createElement("optgroup");
		og.label = name;
		for (const p of items) og.append(new Option(p.label, p.action));
		presetEl.append(og);
	}
	presetEl.addEventListener("change", () => {
		if (presetEl.value) actionEl.value = presetEl.value;
	});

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
			const action = eng.textCompiler?.generateAction(text);
			if (!action) {
				setStatus(`Lab: could not compile "${text}"`);
				return;
			}
			actor.addAction(action, eng.scriptRuntime);
			setStatus(`Lab: ${text} → ${actor.getName?.() || actor.getScriptName?.() || "actor"}`);
		} catch (err) {
			setStatus(`Lab: ${err?.message ?? err}`);
		}
	}

	runEl.addEventListener("click", run);
	actionEl.addEventListener("keydown", (ev) => {
		if (ev.key === "Enter") run();
		ev.stopPropagation(); // keep game hotkeys out of the text box
	});
	stopEl?.addEventListener("click", () => {
		const actor = getActor();
		actor?.clearActions?.();
		setStatus("Lab: cleared the actor's action queue");
	});
}
