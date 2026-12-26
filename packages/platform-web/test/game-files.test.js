// SPDX-License-Identifier: GPL-2.0-or-later
// The two ends of a game over HTTP: the server's side, and the filesystem that asks it.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { serveGameFiles } from "../server/game-files.js";
import { HttpFilesystem } from "../src/http-filesystem.js";

/** A server with a small game, on a port of its own. */
async function serve(t, withGame = true) {
	const root = mkdtempSync(join(tmpdir(), "game-files-"));
	mkdirSync(join(root, "game/Override"), { recursive: true });
	writeFileSync(join(root, "game/chitin.key"), "0123456789");
	writeFileSync(join(root, "game/Override/Start.2da"), "2DA");
	writeFileSync(join(root, "secret.txt"), "not a part of the game");
	const answer = serveGameFiles(withGame ? join(root, "game") : null);
	const server = http.createServer(async (request, response) => {
		if (!(await answer(request, response))) response.writeHead(418).end();
	});
	await new Promise((done) => server.listen(0, "127.0.0.1", done));
	t.after(async () => {
		server.closeAllConnections();
		await new Promise((done) => server.close(done));
		rmSync(root, { recursive: true });
	});
	return `http://127.0.0.1:${server.address().port}`;
}

test("files are found in any case, whole or in part", async (t) => {
	const url = await serve(t);
	const whole = await fetch(`${url}/game/CHITIN.KEY`);
	assert.equal(whole.status, 200);
	assert.equal(await whole.text(), "0123456789");
	const part = await fetch(`${url}/game/chitin.key`, { headers: { Range: "bytes=2-4" } });
	assert.equal(part.status, 206);
	assert.equal(part.headers.get("content-range"), "bytes 2-4/10");
	assert.equal(await part.text(), "234");
	const rest = await fetch(`${url}/game/chitin.key`, { headers: { Range: "bytes=7-" } });
	assert.equal(await rest.text(), "789");
	const past = await fetch(`${url}/game/chitin.key`, { headers: { Range: "bytes=10-" } });
	assert.equal(past.status, 416);
	const head = await fetch(`${url}/game/override/START.2DA`, { method: "HEAD" });
	assert.equal(head.headers.get("content-length"), "3");
});

test("nothing outside the game's folder is given", async (t) => {
	const url = await serve(t);
	for (const path of ["%2e%2e%2fsecret.txt", "..%5csecret.txt", "a%00b", "override", "none"])
		assert.equal((await fetch(`${url}/game/${path}`)).status, 404, path);
	assert.equal((await fetch(`${url}/game/%E0%A4%A`)).status, 400);
	assert.equal((await fetch(`${url}/other`)).status, 418, "not a request for the game");
	const list = await fetch(`${url}/game/-/ls?dir=${encodeURIComponent("../")}`);
	assert.deepEqual(await list.json(), []);
});

test("without a game the address says so", async (t) => {
	const answer = await fetch(`${await serve(t, false)}/game/chitin.key`);
	assert.equal(answer.status, 404);
	assert.match(await answer.text(), /no game/);
});

test("HttpFilesystem reads what is served", async (t) => {
	const files = new HttpFilesystem(`${await serve(t)}/game`);
	assert.deepEqual((await files.list("")).sort(), ["Override", "chitin.key"].sort());
	const file = await files.open("OVERRIDE/start.2da");
	assert.equal(file.size, 3);
});
