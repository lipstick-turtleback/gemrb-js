// SPDX-License-Identifier: GPL-2.0-or-later
// What our tools need of a browser that takes pictures (Playwright's Chromium).

import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { rmSync } from "node:fs";
import { createServer } from "node:net";

export const LAUNCH_ARGS = [
	process.platform === "darwin" ? "--use-angle=metal" : "--enable-gpu",
	"--js-flags=--max-old-space-size=768", // the page's own share of the guard's 4 GB
	// Now and then a new window was taken for a hidden one and never drew a frame.
	"--disable-backgrounding-occluded-windows",
	"--disable-renderer-backgrounding",
	"--autoplay-policy=no-user-gesture-required", // a film needs the sound from its first second
];

/** The browser would keep every game file it reads in memory as well. */
export async function dropCache(page) {
	const devtools = await page.context().newCDPSession(page);
	await devtools.send("Network.setCacheDisabled", { cacheDisabled: true });
}

/** A new window now and then draws no frame at all until it changes size. */
export async function startDrawing(page, [width, height]) {
	const draws = () =>
		page.evaluate(
			() =>
				new Promise((done) => {
					requestAnimationFrame(() => requestAnimationFrame(() => done(true)));
					setTimeout(() => done(false), 2000);
				}),
		);
	for (let tries = 0; tries < 5; tries++) {
		if (await draws()) return;
		await page.setViewportSize({ width, height: height - 1 });
		await page.setViewportSize({ width, height });
	}
}

/** Fails after `ms`, to race with something that may never come. */
export const late = (ms, what) =>
	new Promise((_done, fail) => {
		setTimeout(() => fail(new Error(what)), ms).unref();
	});

/**
 * Where the page wants to go by itself next, once the address has this parameter. It does not get there: a game that builds
 * a save and then opens it would hold two games in memory at once, so the caller opens the address in a new browser.
 * @returns {Promise<string>}
 */
export const addressWith = (page, parameter) =>
	new Promise((done) => {
		page.route(
			(to) => to.searchParams.has(parameter),
			(route) => {
				if (!route.request().isNavigationRequest()) return route.continue();
				done(route.request().url());
				return route.abort();
			},
		);
	});

/** Turn a PNG file into a WebP one beside it. The same drawing always gives the same file. */
export function encodeWebp(png, size = [], quality = 86) {
	const how = `-quiet -q ${quality} -m 6 -sharp_yuv`.split(" ");
	execFileSync("cwebp", [...how, ...size, png, "-o", png.replace(/\.png$/, ".webp")]);
	rmSync(png);
}

/** A port nobody uses, so that two runs, or a developer's own server, do not meet. */
export async function freePort() {
	const probe = createServer().listen(0, "127.0.0.1");
	await once(probe, "listening");
	const { port } = probe.address();
	probe.close();
	await once(probe, "close");
	return port;
}
