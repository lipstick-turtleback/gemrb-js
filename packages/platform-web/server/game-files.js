// SPDX-License-Identifier: GPL-2.0-or-later
// The server's side of HttpFilesystem: gives a folder with a game to a page, read-only. It runs on Node.
//
//   GET <address>/<path>                 a file; a part of it with a Range header
//   GET <address>/-/ls?dir=<path>        the names in a folder; with &long=1 also what they are, their size and time
//
// The files of a game are written in any case, and the engine asks for capitals, so a path is matched without regard to case.

import { createReadStream } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";

const TYPES = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".mjs": "text/javascript; charset=utf-8",
	".map": "application/json; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".png": "image/png",
	".jpg": "image/jpeg",
	".gif": "image/gif",
	".svg": "image/svg+xml",
	".json": "application/json; charset=utf-8",
	".webmanifest": "application/manifest+json; charset=utf-8",
	".2da": "text/plain; charset=utf-8",
	".ids": "text/plain; charset=utf-8",
	".wbm": "video/webm",
	".wav": "audio/wav",
	".ogg": "audio/ogg",
	".mp3": "audio/mpeg",
};

/**
 * The file or folder at `path` inside `root`, whatever the case of its letters.
 * @returns {Promise<string | null>} null when there is none, or when the path leads out of `root`
 */
export async function findInside(root, path) {
	if (/[\\\0]/.test(path)) return null;
	const top = resolve(root);
	let here = top;
	for (const part of path.split("/")) {
		if (!part || part === ".") continue;
		if (part === "..") return null;
		const names = await readdir(here).catch(() => []); // a file has nothing inside
		const name = names.find((known) => known.toLowerCase() === part.toLowerCase());
		if (name === undefined) return null;
		here = join(here, name);
	}
	return here === top || here.startsWith(top + sep) ? here : null;
}

const refuse = (response, status, why = "") => void response.writeHead(status).end(why);

/** Send the whole file, or the part that a Range header asks for. */
export async function sendFile(response, path, { method = "GET", headers = {} } = {}) {
	const found = path && (await stat(path).catch(() => null)); // gone since it was found
	if (!found || found.isDirectory()) return refuse(response, 404);
	const { size } = found;
	const type = TYPES[extname(path).toLowerCase()] ?? "application/octet-stream";
	const about = { "Accept-Ranges": "bytes", "Content-Type": type };
	const part = method === "HEAD" ? null : /^bytes=(\d+)-(\d*)$/.exec(headers.range ?? "");
	if (part) {
		const start = Number(part[1]);
		const end = Math.min(part[2] === "" ? size - 1 : Number(part[2]), size - 1);
		if (start > end)
			return void response.writeHead(416, { "Content-Range": `bytes */${size}` }).end();
		response.writeHead(206, {
			...about,
			"Content-Length": end - start + 1,
			"Content-Range": `bytes ${start}-${end}/${size}`,
		});
		return void createReadStream(path, { start, end }).pipe(response);
	}
	response.writeHead(200, { ...about, "Content-Length": size, "Cache-Control": "no-cache" });
	if (method === "HEAD") return void response.end();
	createReadStream(path).pipe(response);
}

async function describe(folder, name) {
	const found = await stat(join(folder, name)).catch(() => null); // such as a link that leads nowhere
	return {
		name,
		dir: Boolean(found?.isDirectory()),
		size: found?.size ?? 0,
		mtimeMs: found?.mtimeMs ?? null,
	};
}

/**
 * Answers the requests of an HttpFilesystem whose address is `address`.
 * @param {string | null} root the folder with `chitin.key`; null: there is no game here
 * @param {string} [address] such as `/game`
 * @returns {(request: import("node:http").IncomingMessage, response: import("node:http").ServerResponse) => Promise<boolean>}
 *   false when the request is for something else
 */
export function serveGameFiles(root, address = "/game") {
	return async (request, response) => {
		const url = new URL(request.url, "http://localhost");
		if (!url.pathname.startsWith(`${address}/`)) return false;
		if (!root) {
			refuse(response, 404, "no game is served here");
			return true;
		}
		const path = url.pathname.slice(address.length + 1);
		if (path === "-/ls") {
			const folder = await findInside(root, url.searchParams.get("dir") ?? "");
			const names = folder ? await readdir(folder).catch(() => []) : []; // a file, not a folder
			const long = url.searchParams.get("long") === "1";
			const body = JSON.stringify(
				long ? await Promise.all(names.map((name) => describe(folder, name))) : names,
			);
			response.writeHead(200, {
				"Content-Type": "application/json; charset=utf-8",
				"Content-Length": Buffer.byteLength(body),
			});
			response.end(body);
			return true;
		}
		let name;
		try {
			name = decodeURIComponent(path);
		} catch {
			refuse(response, 400, "the address is not written right"); // the answer says it
			return true;
		}
		await sendFile(response, await findInside(root, name), request);
		return true;
	};
}
