// The worker that enlarges pictures (docs/engine/mechanics/presentation/rendering.md § A thread of its own).
// SPDX-License-Identifier: GPL-2.0-or-later
import { createCompact, REACH, TIMES } from "./compact-network.js";
import { createDoubler } from "./doubler.js";
import { createFrameBudget } from "./frame-budget.js";
import { createScaleHost } from "./scale-host.js";
import { diskStats } from "./twin-store.js";
import { createWindowScale } from "./window-scale.js";

/** Bytes in the browser for each kind, packed. */
const WINDOWS_ON_DISK = 256_000_000;
const ICONS_ON_DISK = 192_000_000; // with what figures wear

/** One network for everything. The kind that asks first says so when it cannot run. */
let doubler = null;
const shared = (log) => {
	doubler ??= createDoubler(
		(why) => log(`the network cannot run, so pictures stay as they are: ${why}`),
		createFrameBudget(),
	);
	return doubler;
};
/** The better one for icons, only when the wizard asks for it. Its numbers come from the page's own place, not from anywhere else. */
const loadNumbers = async () => {
	const answer = await fetch(new URL("../networks/real-esrgan-general-x4v3.bin", import.meta.url));
	if (!answer.ok) throw new Error(`the numbers of the network: ${answer.status}`);
	return answer.arrayBuffer();
};
const better = (log) =>
	createDoubler(
		(why) => log(`the network for super quality cannot run: ${why}`),
		createFrameBudget(),
		{
			create: () => createCompact(loadNumbers),
			reach: REACH,
			times: TIMES,
			pixels: 500_000, // no game runs meanwhile
		},
	);
const host = createScaleHost(
	{
		windows: (log) => createWindowScale("windows", log, shared(log), WINDOWS_ON_DISK),
		icons: (log) =>
			createWindowScale("icons", log, shared(log), ICONS_ON_DISK, {
				better: better(log),
				smooth: true,
			}),
	},
	(message, give) => self.postMessage(message, give),
);
self.addEventListener("message", ({ data, ports }) =>
	data.stats ? ports[0].postMessage(diskStats()) : host(data),
);
