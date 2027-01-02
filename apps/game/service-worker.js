// The site build supplies the exact files and digests for this release. The worker has
// no engine or host logger, so failures go to its own console.
// SPDX-License-Identifier: GPL-2.0-or-later

const scope = self.registration.scope;
const prefix = `gemrb.js:${scope}:`;
const name = prefix + self.shell.version;
const files = new Map(
	Object.entries(self.shell.assets).map(([file, integrity]) => [
		new URL(file, scope).href,
		integrity,
	]),
);
const index = new URL("index.html", scope).href;

self.addEventListener("install", (event) => {
	// addAll commits the entire set together. A partial rollout cannot replace a working game.
	const requests = Array.from(
		files,
		([url, integrity]) => new Request(url, { cache: "reload", integrity }),
	);
	event.waitUntil(
		caches
			.open(name)
			.then((cache) => cache.addAll(requests))
			.catch(async (error) => {
				console.error("GemRB.js offline installation failed", name, error);
				await caches.delete(name);
				throw error;
			}),
	);
});

// An update waits until all windows are closed, or until the player asks for it in the only one that is open.
// Never reload a player's session.
self.addEventListener("message", (event) => {
	if (event.data !== "update") return;
	event.waitUntil(
		(async () => {
			const [answer] = event.ports;
			try {
				const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
				const others = windows.length - 1;
				if (others <= 0) await self.skipWaiting();
				answer.postMessage({ others });
			} catch (error) {
				console.error("GemRB.js update failed", name, error);
				answer.postMessage({ error: String(error) });
			}
		})(),
	);
});

self.addEventListener("activate", (event) => {
	event.waitUntil(
		(async () => {
			const old = (await caches.keys()).filter((key) => key.startsWith(prefix) && key !== name);
			await Promise.all(old.map((key) => caches.delete(key)));
			await self.clients.claim();
		})(),
	);
});

self.addEventListener("fetch", (event) => {
	const { request } = event;
	if (request.method !== "GET" || request.headers.has("Range")) return;
	const url = new URL(request.url);
	// The engine reads restart parameters from location. Keep them out of the cache key.
	if (request.mode === "navigate") url.search = "";
	const key = url.href === scope ? index : url.href;
	if (!files.has(key)) return;
	event.respondWith(
		caches
			.match(key, { cacheName: name })
			.catch((error) => {
				console.error("GemRB.js offline read failed", key, error);
			})
			.then((response) => response ?? fetch(request)),
	);
});
