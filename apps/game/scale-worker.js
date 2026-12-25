// The worker that enlarges pictures (docs/engine/mechanics/presentation/rendering.md § A thread of its own).
// SPDX-License-Identifier: GPL-2.0-or-later
import { createDoubler } from "./doubler.js";
import { createFrameBudget } from "./frame-budget.js";
import { createNeuralScale } from "./neural-frames.js";
import { createScaleHost } from "./scale-host.js";
import { diskStats } from "./twin-store.js";
import { createWindowScale } from "./window-scale.js";

/**
 * Bytes in the browser for each kind, packed; with the 128 MB of creatures (neural-frames.js) 512 MB in all. What
 * prepare-pictures.js makes of BG2:EE takes 214 MB and 116 MB.
 */
const WINDOWS_ON_DISK = 256_000_000;
const ICONS_ON_DISK = 128_000_000;

/** One network for everything. The kind that asks first says so when it cannot run. */
let doubler = null;
const shared = (log) => {
	doubler ??= createDoubler(
		(why) => log(`the network cannot run, so only creatures are enlarged, by plain rules: ${why}`),
		createFrameBudget(),
	);
	return doubler;
};
const host = createScaleHost(
	{
		creatures: (log) => createNeuralScale(log, shared(log)),
		windows: (log) => createWindowScale("windows", log, shared(log), WINDOWS_ON_DISK),
		icons: (log) => createWindowScale("icons", log, shared(log), ICONS_ON_DISK),
	},
	(message, give) => self.postMessage(message, give),
);
self.addEventListener("message", ({ data, ports }) =>
	data.stats ? ports[0].postMessage(diskStats()) : host(data),
);
