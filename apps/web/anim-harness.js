// Creature animation harness — renders every body-BAM cycle block ×
// orientation for creatures from the BG2 demo, background-free, so the
// stance/cycle law ported in sprites.js can be checked visually and by
// e2e/anim-harness.spec.js. This is a view-side dev tool (AGENTS.md rule 5):
// it decides nothing about the engine, it only draws BAM cycles the way
// sprites.js says they should be drawn.
// SPDX-License-Identifier: GPL-2.0-or-later

import {
	createGameSources,
	mainLogger,
	parseBam,
	setupPaperdollPalette,
	TYPE_BY_EXT,
} from "@grb/core";
import { webCompression } from "@grb/platform-web/compression";
import { HttpFilesystem } from "@grb/platform-web/http-filesystem";

import { avatarRows, bodyLayout, foldOrientation, palettes16 } from "./sprites.js";

const params = new URLSearchParams(location.search);
const GAME = params.get("game") ?? "/game";
const SCALE = Number(params.get("scale") ?? 1);

/**
 * Families found by probing every body-like BAM in the demo (see
 * docs/engine/specs/actor-animations.md): one representative per cycle-count
 * family, so the harness exercises each layout the engine must handle.
 */
const DEFAULT_CREATURES = [
	"MOGMG1", // 48 = 3×16 golem
	"MOGHG1", // 48 = 3×16
	"MAIRG1", // 16-cycle 9-orient family is probed via MAIRG1 layout below
	"MOTYG1", // 54 = 3×18 otyugh
	"MOTYG2", // 63 = 3×21
	"MRAVG1", // 45 = 3×15
	"MEYEG1", // 63 = 3×21
	"MEAEG1", // 48 air mephit
	"MFIEG1", // 48 fire mephit (sparse art)
	"MSIRG1", // 48 smoke mephit
	"MMSTG1", // 1 cycle × 40 frames, orientation-agnostic
	"MOGMG2", // 24 = 3×8
	"MIGOG2", // 45 = 3×15
	"MSLIG2", // 24 = 3×8
	"AM2000A1", // dryad EE-style resref
];

// Block roles from the one_file table (CharAnimations.cpp:1242) — labels only.
const BLOCK_ROLES = [
	"b0 CAST/CONJURE/HEAD_TURN/SHOOT + attack fallback",
	"b1 READY/WALK/AWAKE/HIDE (idle loop)",
	"b2 ATTACK/ATTACK_* /DAMAGE",
	"b3 DIE/EMERGE",
	"b4 TWITCH/SLEEP/GET_UP/PST_START",
	"b5",
];

const statusEl = document.getElementById("status");
const outEl = document.getElementById("out");
const bamType = TYPE_BY_EXT.bam;

/** @type {Record<string, any>} */
/** @type {Record<string, any>} */
const harness = {
	ready: false,
	creatures: {},
	stats: { total: 0, loaded: 0, failed: 0 },
};
window.__grbAnimHarness = harness;

function say(msg) {
	statusEl.textContent = msg;
	mainLogger.debug("Harness", "{}", msg);
}

/** Enumerate body-like BAMs from the KEY resource map (ALL mode). */
async function listCreatures(key) {
	const res = [];
	for (const [mapKey] of key.resources) {
		const [name, type] = mapKey.split(":");
		if (Number(type) !== bamType) continue;
		if (/^[A-Z]{4}G[0-9]$/.test(name) || /^AM[0-9A-F]{4}(A[0-9]|[AB][1-4])?$/.test(name))
			res.push(name);
	}
	res.sort();
	return res;
}

/** Decode one frame to an ImageBitmap; null for placeholder/corrupt slots. */
async function realFrame(bam, index, palette) {
	try {
		const f = await bam.decodeFrame(index, palette ?? undefined);
		if (f.w < 5 || f.h < 5) return null; // 1×1 placeholder slot
		const image = await createImageBitmap(new ImageData(new Uint8ClampedArray(f.rgba), f.w, f.h));
		return { image, w: f.w, h: f.h };
	} catch {
		return null;
	}
}

/** Count cycles in a block that contain at least one real frame. */
async function blockArt(bam, layout, block) {
	const art = [];
	for (let o = 0; o < layout.orientations; o++) {
		const c = bam.cycles[block * layout.orientations + o];
		let found = false;
		if (c && c.firstFrame + c.framesCount <= bam.logicalFrameCount) {
			for (let i = 0; i < c.framesCount; i++) {
				const f = bam.frames[bam.frameIndexOf(c.firstFrame + i)];
				if (f && f.w > 4 && f.h > 4) {
					found = true;
					break;
				}
			}
		}
		art.push(found);
	}
	return art;
}

/** Draw one creature's sheet: stance-block rows × 16 facing columns. */
async function drawCreature(scheduler, resRef) {
	const bytes = await scheduler.getBytes(resRef, bamType);
	if (!bytes) throw new Error("BAM not in install");
	const bam = await parseBam({ name: resRef, bytes }, { compression: webCompression });
	const layout = bodyLayout(bam.cycles.length);
	// Body-palette law (SetupColors, CharAnimations.cpp:496–553 — see the
	// comment above bodyPaletteFor in sprites.js): sheets of PALETTE "0"
	// avatars decode with the paperdoll palette. The harness has no actor,
	// so CRE colors default to 0 — GemRB's own default for tableless colors.
	let palette = null;
	const rows = await avatarRows(scheduler);
	const row = rows.find((r) => r.prefixes[0] === resRef.slice(0, 5));
	if (row && row.paletteType !== "1") {
		const p16 = await palettes16(scheduler);
		if (p16)
			palette = setupPaperdollPalette({
				colors: [0, 0, 0, 0, 0, 0, 0],
				palettes16: p16,
				type: 0,
			});
	}
	const cell = { w: 0, h: 0 };
	// Measure pass: decode the first frame each block×facing draws (same
	// block*orientations + fold(Orient) index sprites.js uses), find max size.
	const firstFrames = [];
	for (let b = 0; b < layout.blocks; b++) {
		for (let f = 0; f < 16; f++) {
			const c = bam.cycles[b * layout.orientations + foldOrientation(f, layout.orientations)];
			if (!c || c.firstFrame + c.framesCount > bam.logicalFrameCount) {
				firstFrames.push(null);
				continue;
			}
			const fr = await realFrame(bam, c.firstFrame, palette);
			firstFrames.push(fr);
			if (fr) {
				cell.w = Math.max(cell.w, fr.w);
				cell.h = Math.max(cell.h, fr.h);
			}
		}
	}
	const labelW = 260;
	const rowH = Math.max(48, cell.h + 6);
	const pad = 4;
	const canvas = document.createElement("canvas");
	canvas.width = (labelW + 16 * (cell.w + pad)) * SCALE;
	canvas.height = (layout.blocks * (rowH + pad) + 30) * SCALE;
	canvas.style.width = `${canvas.width}px`;
	const ctx = canvas.getContext("2d");
	ctx.scale(SCALE, SCALE);
	ctx.fillStyle = "#101014";
	ctx.fillRect(0, 0, canvas.width, canvas.height);
	ctx.font = "11px ui-monospace, monospace";
	ctx.textBaseline = "top";
	ctx.fillStyle = "#8fbcff";
	ctx.fillText(
		`${resRef} — ${bam.cycles.length} cycles, layout ${layout.blocks} blocks × ${layout.orientations} orient`,
		4,
		4,
	);
	const artByBlock = [];
	for (let b = 0; b < layout.blocks; b++) {
		const y = 24 + b * (rowH + pad);
		ctx.fillStyle = "#7a828e";
		ctx.fillText(BLOCK_ROLES[b] ?? `b${b}`, 4, y + 2);
		ctx.fillStyle = "#3b4048";
		for (let f = 0; f < 16; f++)
			ctx.fillText(String(f).padStart(2, " "), labelW + f * (cell.w + pad) + 2, y);
		const row = firstFrames.slice(b * 16, (b + 1) * 16);
		// firstFrames is indexed by facing; blocks beyond the file have nulls.
		for (let f = 0; f < 16; f++) {
			const fr = row[f];
			if (!fr) continue;
			const x = labelW + f * (cell.w + pad);
			ctx.fillStyle = "#1d2129";
			ctx.fillRect(x, y + 13, cell.w, cell.h);
			ctx.drawImage(fr.image, x, y + 13);
		}
		artByBlock.push(await blockArt(bam, layout, b));
	}
	const info = {
		resRef,
		cycles: bam.cycles.length,
		orientations: layout.orientations,
		blocks: layout.blocks,
		blockArt: artByBlock,
		realFrames: artByBlock.flat().filter(Boolean).length,
	};
	harness.creatures[resRef] = info;
	const sec = document.createElement("section");
	const h2 = document.createElement("h2");
	h2.textContent = `${resRef} — cycles ${info.cycles} = ${info.blocks} × ${info.orientations}, blocks with art: ${artByBlock.map((a) => a.filter(Boolean).length).join("/")}`;
	sec.append(h2, canvas);
	outEl.append(sec);
	return info;
}

async function main() {
	const { scheduler, key } = await createGameSources(
		new HttpFilesystem(GAME),
		{},
		{ compression: webCompression },
	);
	say("key parsed");
	const want = params.get("creatures") ?? DEFAULT_CREATURES.join(",");
	const list = want === "ALL" ? await listCreatures(key) : want.split(",");
	harness.stats.total = list.length;
	let n = 0;
	for (const resRef of list) {
		say(`[${++n}/${list.length}] ${resRef}`);
		try {
			await drawCreature(scheduler, resRef);
			harness.stats.loaded++;
		} catch (err) {
			harness.stats.failed++;
			const sec = document.createElement("section");
			sec.innerHTML = `<h2 class="err">${resRef} — failed</h2>`;
			const p = document.createElement("div");
			p.className = "err";
			p.textContent = String(err?.message ?? err);
			sec.append(p);
			outEl.append(sec);
			harness.creatures[resRef] = { resRef, error: String(err?.message ?? err) };
		}
	}
	harness.ready = true;
	say(
		`done: ${harness.stats.loaded} rendered, ${harness.stats.failed} failed (total ${harness.stats.total})`,
	);
}

main().catch((err) => {
	say(`boot failed: ${err?.message ?? err}`);
	harness.error = String(err?.message ?? err);
});
