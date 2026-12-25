// The worker that enlarges pictures (docs/engine/mechanics/presentation/rendering.md § A thread of its own).
// SPDX-License-Identifier: GPL-2.0-or-later
import { createFrameBudget } from "./frame-budget.js";
import { createNeuralScale } from "./neural-frames.js";
import { createScaleHost } from "./scale-host.js";
import { LAYERS as LARGE_NETWORK } from "./shaders/cnn-x2-ul.js";
import { createWindowScale } from "./window-scale.js";

/** Bytes in the browser for each kind, packed; creatures have their own (neural-frames.js). */
const WINDOWS_ON_DISK = 96_000_000;
const ICONS_ON_DISK = 32_000_000;

const clock = createFrameBudget();
const host = createScaleHost(
	{
		creatures: (log) => createNeuralScale(log, clock),
		windows: (log) => createWindowScale("windows", log, clock, WINDOWS_ON_DISK),
		icons: (log) => createWindowScale("icons", log, clock, ICONS_ON_DISK, LARGE_NETWORK),
	},
	(message, give) => self.postMessage(message, give),
);
self.addEventListener("message", ({ data }) => host(data));
