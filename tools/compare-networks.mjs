/**
 * Compares networks that enlarge pictures, on the game's own art: how they look, how close they come to art that was
 * halved first, and how long they take. The first one is always the network the game uses (apps/game/doubler.js).
 *
 *   npm run networks:compare -- --runtime DIR --models a.onnx,b.onnx [--pictures INVSTATS,ISW1H01#0,…] [--times 3] [--out DIR]
 *
 * DIR is the `dist` folder of the npm package onnxruntime-web; neither it nor any network is a part of this project. A network
 * takes [1, 3, h, w] with colors from 0 to 1. Writes networks-<picture>.png with a column for each network, at "times" the size (2 at first; today's
 * network runs twice for more), and prints the numbers. Closeness is always that of twice the size. The runs go through the graphics card (WebGPU).
 */
// SPDX-License-Identifier: GPL-2.0-or-later
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { parseBamSync, parseMosSync, SClassID } from "@grb/engine";
import { nodeCompression } from "@grb/platform-node/compression";
import { build } from "esbuild";
import { chromium } from "playwright";
import { toRGBA } from "../apps/game/fine-frames.js";
import { openHarness, parseArgs } from "./chu-harness.mjs";

/** Windows, buttons, small and large icons, drawings of items, a scroll and a figure's sword. */
const PICTURES =
	"INVSTATS,GUIWDMB9,GUIBTBUT#0,STONSLOT#0,ISW1H01#0,ISW2H06#0,IHELM05#0,IAMUL01#0,IPOTN08#0,IMISC47#0,SPWI304C#0,CSW1H04#0,OHDCS2HA#0,CPLAT01#0,WPSQSINV#0";

/** @returns {{ name: string, rgba: Uint8Array, w: number, h: number } | null} */
function readPicture({ scheduler }, name) {
	const [ref, frame] = name.split("#");
	const type = frame ? SClassID.IE_BAM_CLASS_ID : SClassID.IE_MOS_CLASS_ID;
	const bytes = scheduler.getBytesSync(ref, type);
	const from = { compression: nodeCompression, scheduler };
	const sprite =
		bytes &&
		(frame
			? parseBamSync({ name: ref, bytes }, from)
					.getAnimationFactory({ logger: console })
					.getFrameWithoutCycle(Number(frame))
			: parseMosSync({ name: ref, bytes }, from).getSprite2D());
	const rgba = sprite && toRGBA(sprite, sprite.getPalette?.());
	if (!rgba) {
		console.warn(`${name}: this game has no such picture`);
		return null;
	}
	return { name, rgba, w: sprite.Frame.w, h: sprite.Frame.h };
}

/** What runs in the page. */
const PAGE = `
import { createDoubler, isOpaque, join, opacity, spread } from "./doubler.js";
import { shrink } from "./window-scale.js";
import * as ort from "/runtime/ort.webgpu.min.mjs";
const [TILE, EDGE] = [256, 16];
const later = () => new Promise((done) => setTimeout(done));

window.tiles = 0;
window.today = async () => {
	const clock = { picture: 0 };
	const double = createDoubler((why) => { throw new Error(why); }, clock);
	const once = async (rgba, w, h) => {
		const finish = double(rgba, w, h);
		for (let i = 0; i < 1e5; i++) {
			clock.picture++;
			const out = finish();
			if (out) return out;
			if (out === undefined) break;
			await later();
		}
		throw new Error("no answer");
	};
	return async (rgba, w, h, times = 2) => {
		const twice = await once(rgba, w, h);
		return times === 2 ? twice : shrink(await once(twice, 2 * w, 2 * h), 4 * w, 4 * h, times * w, times * h);
	};
};
window.load = async (url) => {
	ort.env.wasm.wasmPaths = "/runtime/";
	ort.env.wasm.numThreads = 1;
	let session = null;
	const problems = [];
	// some networks have a step that the graphics card's part of the runtime cannot do, or cannot place
	for (const options of [{}, { graphOptimizationLevel: "disabled" }])
		for (const executionProviders of [["webgpu"], ["webgpu", "wasm"]])
			session ??= await ort.InferenceSession.create(url, { executionProviders, ...options }).catch((error) => {
				problems.push(error.message.slice(0, 200));
				return null;
			});
	if (!session) throw new Error(problems.join("; "));
	if (problems.length) console.log("loaded after " + problems.length + " refusals: " + problems[0]);
	const [input, output] = [session.inputNames[0], session.outputNames[0]];
	/** Three colors of an opaque picture, in tiles that overlap; beyond the edge its last pixels go on. */
	const run = async (rgba, w, h, times) => {
		let [out, scale] = [null, 0];
		const inner = TILE - 2 * EDGE;
		for (let top = 0; top < h; top += inner)
			for (let left = 0; left < w; left += inner) {
				const tile = new Float32Array(3 * TILE * TILE);
				for (let y = 0; y < TILE; y++)
					for (let x = 0; x < TILE; x++) {
						const [X, Y] = [left + x - EDGE, top + y - EDGE].map((v, i) => Math.min(Math.max(v, 0), [w, h][i] - 1));
						for (let c = 0; c < 3; c++) tile[(c * TILE + y) * TILE + x] = rgba[(Y * w + X) * 4 + c] / 255;
					}
					window.tiles++;
				const answer = (await session.run({ [input]: new ort.Tensor("float32", tile, [1, 3, TILE, TILE]) }))[output];
				const data = await answer.getData();
				scale ||= answer.dims[3] / TILE;
				const size = TILE * scale;
				out ??= new Uint8Array(w * scale * h * scale * 4).fill(255);
				for (let y = 0; y < Math.min(inner, h - top) * scale; y++)
					for (let x = 0; x < Math.min(inner, w - left) * scale; x++)
						for (let c = 0; c < 3; c++)
							out[((top * scale + y) * w * scale + left * scale + x) * 4 + c] = Math.round(255 * Math.min(1, Math.max(0, data[(c * size + y + EDGE * scale) * size + x + EDGE * scale])));
				answer.dispose();
			}
		return shrink(out, w * scale, h * scale, times * w, times * h);
	};
	return async (rgba, w, h, times = 2) =>
		isOpaque(rgba) ? run(rgba, w, h, times) : join(await run(spread(rgba, w, h), w, h, times), await run(opacity(rgba), w, h, times));
};
/** How far the enlarged half of a picture is from the picture, in decibels: more is closer. */
window.closeness = async (double, { rgba, w, h }) => {
	const [W, H] = [w & ~1, h & ~1];
	const even = new Uint8Array(W * H * 4);
	for (let y = 0; y < H; y++) even.set(rgba.subarray(y * w * 4, (y * w + W) * 4), y * W * 4);
	const out = await double(shrink(even, W, H, W / 2, H / 2), W / 2, H / 2);
	let [sum, count] = [0, 0];
	for (let i = 0; i < even.length; i += 4) {
		if (even[i + 3] < 250) continue;
		count += 3;
		for (let c = 0; c < 3; c++) sum += (even[i + c] - out[i + c]) ** 2;
	}
	return count ? 10 * Math.log10(255 ** 2 / Math.max(sum / count, 1e-9)) : null;
};
window.ready = true;
`;

const toBase64 = (bytes) => Buffer.from(bytes).toString("base64");

async function main() {
	const args = parseArgs(process.argv.slice(2));
	const models = String(args.models ?? "")
		.split(",")
		.filter(Boolean);
	if (!args.runtime || !models.length)
		throw new Error("usage: --runtime DIR --models a.onnx,b.onnx");
	const times = Number(args.times ?? 2);
	const out = resolve(
		args.out ?? `grb-tmp/${new Date().toISOString().slice(0, 10)}/networks-compared`,
	);
	await mkdir(out, { recursive: true });
	const { engine } = await openHarness(args.root ? { root: args.root } : {});
	const pictures = (args.pictures ?? PICTURES)
		.split(",")
		.flatMap((name) => readPicture(engine, name) ?? []);
	const { outputFiles } = await build({
		stdin: { contents: PAGE, resolveDir: resolve(import.meta.dirname, "../apps/game") },
		bundle: true,
		write: false,
		format: "esm",
		external: ["/runtime/*"],
	});
	const browser = await chromium.launch({
		channel: "chromium",
		args: ["--use-angle=metal", "--enable-unsafe-webgpu"],
	});
	try {
		const page = await browser.newPage();
		page.on("console", (message) => console.log(message.text()));
		page.on("pageerror", (error) => console.error(error.message));
		// localhost, because WebGPU is only there; nothing listens, every request is answered here
		await page.route("http://localhost/**", async (route) => {
			const { pathname } = new URL(route.request().url());
			const type = pathname.endsWith(".wasm") ? "application/wasm" : "text/javascript";
			if (pathname === "/") return route.fulfill({ contentType: "text/html", body: "<body>" });
			if (pathname === "/page.js")
				return route.fulfill({ contentType: type, body: outputFiles[0].text });
			if (pathname.startsWith("/runtime/"))
				return route.fulfill({
					contentType: type,
					body: await readFile(resolve(args.runtime, basename(pathname))),
				});
			const model = models[Number(pathname.slice("/model/".length))];
			return route.fulfill({
				contentType: "application/octet-stream",
				body: await readFile(model),
			});
		});
		await page.goto("http://localhost/");
		await page.addScriptTag({ type: "module", url: "/page.js" });
		await page.waitForFunction(() => window.ready);
		const names = ["today", ...models.map((path) => basename(path, ".onnx"))];
		const given = pictures.map(({ rgba, ...rest }) => ({ ...rest, data: toBase64(rgba) }));
		await page.evaluate((list) => {
			window.pictures = list.map(({ data, ...rest }) => ({
				...rest,
				rgba: Uint8Array.from(atob(data), (c) => c.charCodeAt(0)),
				made: [],
			}));
		}, given);
		const ran = [];
		for (const [i, name] of names.entries()) {
			const told = await page
				.evaluate(
					async ({ n, times }) => {
						const from = performance.now();
						const double = n < 0 ? await window.today() : await window.load(`/model/${n}`);
						const { rgba, w, h } = window.pictures[0];
						await double(rgba, w, h); // the first one also waits for the programs of the graphics card
						const begun = performance.now() - from;
						const [start, close] = [performance.now(), []];
						let pixels = 0;
						window.tiles = 0;
						for (const picture of window.pictures) {
							picture.made.push(await double(picture.rgba, picture.w, picture.h, times));
							pixels += picture.w * picture.h;
						}
						const time = performance.now() - start;
						const { tiles } = window;
						for (const picture of window.pictures)
							close.push(await window.closeness(double, picture));
						return { begun, time, pixels, tiles, close };
					},
					{ n: i - 1, times },
				)
				.catch((error) => {
					console.error(`${name}: left out, ${error.message.split("\n")[0]}`);
					return null;
				});
			if (!told) continue;
			ran.push(name);
			const close = told.close.filter((one) => one !== null);
			console.log(
				`${name}: ready in ${(told.begun / 1000).toFixed(1)} s, all pictures ${told.time.toFixed(0)} ms (${(told.time / (told.pixels / 1e6) / 1000).toFixed(2)} s for a million pixels${told.tiles ? `, ${(told.time / told.tiles).toFixed(0)} ms for each of ${told.tiles} tiles of 256x256` : ""}), closeness ${(close.reduce((a, b) => a + b, 0) / close.length).toFixed(2)} dB\n   ${told.close.map((one, n) => `${pictures[n].name} ${one?.toFixed(1) ?? "-"}`).join("  ")}`,
			);
		}
		for (const [i, { name }] of pictures.entries()) {
			const png = await page.evaluate(
				({ n, titles, times }) => {
					const { rgba, w, h, made } = window.pictures[n];
					const zoom = 2 * times;
					const most = 300; // of a large window only a part is shown
					const [cw, ch] = [Math.min(w, most / 2), Math.min(h, most / 2)];
					const [x0, y0] = [(w - cw) >> 1, (h - ch) >> 1];
					const canvas = document.createElement("canvas");
					canvas.width = (made.length + 1) * (zoom * cw + 8);
					canvas.height = zoom * ch + 20;
					const c = canvas.getContext("2d");
					c.fillStyle = "#6b7683";
					c.fillRect(0, 0, canvas.width, canvas.height);
					c.fillStyle = "#fff";
					c.font = "13px sans-serif";
					c.imageSmoothingEnabled = false;
					for (const [i, pixels] of [rgba, ...made].entries()) {
						const s = i ? times : 1;
						const one = document.createElement("canvas");
						[one.width, one.height] = [w * s, h * s];
						const data = new ImageData(new Uint8ClampedArray(pixels), w * s, h * s);
						one.getContext("2d").putImageData(data, 0, 0);
						const x = i * (zoom * cw + 8);
						c.drawImage(one, x0 * s, y0 * s, cw * s, ch * s, x, 20, zoom * cw, zoom * ch);
						c.fillText(titles[i].slice(0, 26), x + 2, 14);
					}
					return canvas.toDataURL().split(",")[1];
				},
				{ n: i, times, titles: ["original", ...ran] },
			);
			await writeFile(resolve(out, `networks-${name.replace("#", "-")}.png`), png, "base64");
		}
		console.log(`pictures in ${out}`);
	} finally {
		await browser.close();
	}
}

if (import.meta.main) {
	await main();
	process.exit(0); // the engine's harness keeps files open
}
