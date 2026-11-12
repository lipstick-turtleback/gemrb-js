// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * Host platform-services assembly — the browser implementation of the strict
 * portability layer (docs/engine/platform-interface.md). Bundles the
 * @grb/platform-web adapters into one PlatformServices object the engine receives
 * at boot. Swapping this module (e.g. for a Node/SDL host) is the only change
 * needed to run the same engine elsewhere.
 *
 * Migration status: the services are assembled here; main.js still calls some
 * browser APIs directly and is being moved onto these seams incrementally.
 */

import { createAudioService } from "@grb/platform-web/audio";
import { webCompression } from "@grb/platform-web/compression";
import { createInputService } from "@grb/platform-web/input";
import { createTimeService } from "@grb/platform-web/time";
import { createVideoService } from "@grb/platform-web/video";

/**
 * @param {{ canvas: HTMLCanvasElement, filesystem: import("@grb/core").GameFilesystem,
 *   keyTarget?: EventTarget }} opts
 * @returns {import("@grb/core").PlatformServices & { input: ReturnType<createInputService> }}
 */
export function createPlatformServices({ canvas, filesystem, keyTarget }) {
	return {
		filesystem,
		compression: webCompression,
		video: createVideoService(canvas),
		audio: createAudioService(),
		input: createInputService(canvas, keyTarget),
		time: createTimeService(),
	};
}
