// The worker that enlarges pictures (packages/finer-pictures/docs/how-it-works.md § A thread of its own).
// SPDX-License-Identifier: GPL-2.0-or-later
import { createShadowFinder } from "@gemrb-js/shadow-finder";
import { createUpscaler, realEsrgan } from "@gemrb-js/upscalers";
import { createFrameBudget } from "../drawing/frame-budget.js";
import { createScaleHost } from "./scale-host.js";
import { diskStats } from "./twin-store.js";
import { createWindowScale } from "./window-scale.js";

/** Bytes in the browser for each kind, packed. */
const WINDOWS_ON_DISK = 256_000_000;
const ICONS_ON_DISK = 192_000_000; // with what figures wear

/** One network for everything. The kind that asks first says so when it cannot run. */
let fast = null;
const shared = (log) => {
	fast ??= createUpscaler({
		clock: createFrameBudget(),
		log: (why) => log(`the network cannot run, so pictures stay as they are: ${why}`),
	});
	return fast;
};
/**
 * The numbers of a network come from the page's own place, not from anywhere else: from `networks/`, beside the folder of the built worker.
 */
const loadNumbers = async (name) => {
	const answer = await fetch(new URL(`../networks/${name}.bin`, import.meta.url));
	if (!answer.ok) throw new Error(`the numbers of the network: ${answer.status}`);
	return answer.arrayBuffer();
};
/** The better one for icons, only when the wizard asks for it. */
const better = (log) =>
	createUpscaler({
		network: realEsrgan({ load: () => loadNumbers("real-esrgan-general-x4v3") }),
		clock: createFrameBudget(),
		log: (why) => log(`the network for super quality cannot run: ${why}`),
	});
/** The game that this page plays. */
let game = "";
const playing = () => game;
const host = createScaleHost(
	{
		windows: (log) => createWindowScale("windows", log, shared(log), WINDOWS_ON_DISK, { playing }),
		icons: (log) =>
			createWindowScale("icons", log, shared(log), ICONS_ON_DISK, {
				better: better(log),
				smooth: true,
				playing,
			}),
		shadows: (log) => createShadowFinder({ load: () => loadNumbers("shadow-finder"), log }).start,
	},
	(message, give) => self.postMessage(message, give),
);
self.addEventListener("message", ({ data, ports }) => {
	if (data.game !== undefined) game = data.game;
	else if (data.stats) ports[0].postMessage(diskStats());
	else host(data);
});
