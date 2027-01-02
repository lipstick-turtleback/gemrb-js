// The page for a web host: it carries every file the page asks for, and nothing else.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { runInNewContext } from "node:vm";
import {
	gameOptions,
	SITE_EXTRAS,
	SITE_FILES,
	SITE_SCRIPTS,
	siteOptions,
	siteWorker,
} from "./build-page.mjs";

const GAME = join(import.meta.dirname, "..");
const ROOT = join(GAME, "../..");
const read = (file) => readFileSync(join(GAME, file), "utf8");

test("the site holds what its page and styles refer to", () => {
	const refs = [
		...read("manifest.webmanifest").matchAll(/"src": "\.\/([^"]+)"/g),
		...read("index.html").matchAll(/(?:href|src)="\.\/([^"]+)"/g),
		// a shared link shows this picture, and its address has to be a full one
		...read("index.html").matchAll(/og:image" content="https:\/\/[^/"]+\/([^"]+)"/g),
		...SITE_FILES.filter((file) => file.endsWith(".css")).flatMap((file) => [
			...read(file).matchAll(/url\("\.\.\/([^"]+)"\)/g),
		]),
	].map((m) => m[1]);
	assert.ok(refs.length >= 4, "the references were found");
	assert.deepEqual(new Set(refs), new Set([...SITE_FILES.slice(1), "dist/main.js"]));
	for (const file of SITE_FILES) assert.ok(existsSync(join(GAME, file)), file);
	for (const file of SITE_EXTRAS.values()) assert.ok(existsSync(join(ROOT, file)), file);
	const worker = siteOptions("/out").entryPoints.find(({ out }) => out === "scale-worker").in;
	// the worker asks for exactly these networks, and only when it needs them
	const networks = [...SITE_EXTRAS.keys()].filter((file) => file.endsWith(".bin"));
	const asked = [...readFileSync(worker, "utf8").matchAll(/loadNumbers\("([^"]+)"\)/g)];
	assert.deepEqual(asked.map(([, name]) => `networks/${name}.bin`).sort(), networks.sort());
	for (const network of networks) assert.ok(!siteWorker(() => "").includes(network));
});

test("the site's script is the game page alone, without the development reload", () => {
	const options = siteOptions("/out");
	assert.deepEqual(
		options.entryPoints.map(({ out }) => out),
		["main", "scale-worker", "sound-thread", "path-worker"],
	);
	assert.equal(options.sourcemap, false);
	assert.equal(options.define.__GRB_DEV__, "false");
	assert.equal(options.define["import.meta.GRB_SITE"], "true");
	assert.equal(gameOptions({ dev: true }).define["import.meta.GRB_SITE"], "false");
});

test("the app launches within its site directory and ships real launcher icons", () => {
	const manifest = JSON.parse(read("manifest.webmanifest"));
	assert.equal(manifest.display, "standalone");
	for (const key of ["start_url", "id", "scope"]) assert.equal(manifest[key], "./");
	assert.match(read("index.html"), /rel="manifest" href="\.\/manifest.webmanifest"/);
	const sizes = new Set();
	for (const { src, sizes: size, purpose = "any" } of [
		...manifest.icons,
		{ src: "./apple-touch-icon.png", sizes: "180x180" },
	]) {
		const png = readFileSync(join(GAME, src));
		assert.equal(png.toString("ascii", 1, 4), "PNG");
		assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, size);
		sizes.add(`${purpose} ${size}`);
	}
	for (const key of ["any 192x192", "any 512x512", "maskable 512x512"]) assert.ok(sizes.has(key));
});

const scope = "https://example.org/play/";
function worker(readAsset, cache) {
	const listeners = {};
	const self = {
		registration: { scope },
		addEventListener: (type, listener) => {
			listeners[type] = listener;
		},
		clients: {
			claim: () => {
				self.claimed = true;
			},
		},
	};
	runInNewContext(siteWorker(readAsset), { self, caches: cache, URL, Request, console });
	const fire = (type, req = {}) => {
		let result;
		const capture = (promise) => {
			result = promise;
		};
		listeners[type]({ request: req, waitUntil: capture, respondWith: capture });
		return result;
	};
	return { self, fire };
}

test("the generated worker caches exactly one release and only serves its own files", async () => {
	let requests;
	let name;
	const deleted = [];
	const { self, fire } = worker((file) => file, {
		open: async (key) => {
			name = key;
			return {
				addAll: (list) => {
					requests = Array.from(list);
				},
			};
		},
		keys: async () => [
			name,
			`gemrb.js:${scope}:old`,
			"gemrb.js:https://example.org/other/:old",
			"unrelated",
		],
		delete: async (key) => deleted.push(key),
		match: async (url, opts) => opts.cacheName === name && url,
	});
	await fire("install");
	assert.equal(self.claimed, undefined);
	assert.deepEqual(
		requests.map((r) => r.url),
		[...SITE_FILES.filter((f) => f !== "social.jpg"), ...SITE_SCRIPTS].map((f) => scope + f),
	);
	assert.ok(requests.every((r) => r.cache === "reload" && r.integrity.startsWith("sha256-")));
	await fire("activate");
	assert.deepEqual(deleted, [`gemrb.js:${scope}:old`]);
	assert.equal(self.claimed, true);
	const get = (url, props) =>
		fire("fetch", { method: "GET", headers: new Headers(), url, ...props });
	for (const url of ["", "?imported=copy&save=slot", "index.html?debug=1"])
		assert.equal(await get(scope + url, { mode: "navigate" }), `${scope}index.html`);
	assert.equal(await get(`${scope}dist/main.js`), `${scope}dist/main.js`);
	for (const url of [
		"game/chitin.key",
		"game/-/ls",
		"esbuild",
		"save/1",
		"harness/chu.html",
		"social.jpg",
	])
		assert.equal(get(scope + url, { mode: "navigate" }), undefined);
	assert.equal(get("https://elsewhere.org/play/styles/base.css"), undefined);
	assert.equal(get(`${scope}styles/base.css`, { method: "POST" }), undefined);
	assert.equal(
		get(`${scope}dist/main.js`, { headers: new Headers({ Range: "bytes=0-8" }) }),
		undefined,
	);
});

test("a failed new bundle leaves the active cache intact", async () => {
	const deleted = [];
	const { self, fire } = worker((file) => (file === "dist/main.js" ? "changed" : file), {
		open: async () => ({
			addAll: async () => {
				throw new Error("offline");
			},
		}),
		delete: async (key) => deleted.push(key),
	});
	const old = worker((file) => file, {}).self.shell.version;
	assert.notEqual(old, self.shell.version);
	await assert.rejects(fire("install"), /offline/);
	assert.deepEqual(deleted, [`gemrb.js:${scope}:${self.shell.version}`]);
});
