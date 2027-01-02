// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { offerInstall, prepareOffline } from "./pwa.js";

const target = (props) => Object.assign(new EventTarget(), props);
const send = (target, type, fields) =>
	target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), fields));

test("Install uses a fresh browser prompt once, otherwise it opens the menu instructions", async () => {
	const page = target({ matchMedia: () => ({ matches: false }), showDirectoryPicker() {} });
	const button = target({ hidden: true, popoverTargetElement: {} });
	offerInstall(page, button);
	assert.equal(button.hidden, false);
	assert.equal(send(button, "click"), true);
	let calls = 0;
	for (const outcome of ["dismissed", "accepted"]) {
		assert.equal(
			send(page, "beforeinstallprompt", {
				prompt: async () => {
					calls++;
					return { outcome };
				},
			}),
			false,
		);
		assert.equal(send(button, "click"), false);
		await Promise.resolve();
		assert.equal(button.hidden, outcome === "accepted");
		assert.equal(send(button, "click"), true);
	}
	assert.equal(calls, 2);
	send(page, "beforeinstallprompt");
	send(page, "appinstalled");
	assert.equal(button.hidden, true);
});

test("the installed app and browsers without folder access do not offer installation", () => {
	for (const installed of [true, false]) {
		const page = target({
			matchMedia: () => ({ matches: installed }),
			showDirectoryPicker: installed,
		});
		const button = target({ hidden: true, popoverTargetElement: {} });
		offerInstall(page, button);
		assert.equal(send(page, "beforeinstallprompt"), true);
		assert.equal(button.hidden, true);
	}
});

test("offline readiness follows activation and a waiting update leaves the game alone", async () => {
	const status = { textContent: "" };
	const update = target({ hidden: true });
	const first = target({ state: "installing" });
	const registration = target({ installing: first });
	await prepareOffline(
		{
			serviceWorker: {
				register: async (url, opts) => {
					assert.equal(url, "./sw.js");
					assert.equal(opts.updateViaCache, "none");
					return registration;
				},
			},
		},
		status,
		update,
	);
	assert.equal(status.textContent, "");
	registration.installing = null;
	registration.active = first;
	first.state = "activated";
	send(first, "statechange");
	assert.equal(status.textContent, "Ready offline");
	const second = target({ state: "installing" });
	registration.installing = second;
	send(registration, "updatefound");
	registration.waiting = second;
	registration.installing = null;
	second.state = "installed";
	send(second, "statechange");
	assert.equal(status.textContent, "Update ready");
	assert.equal(update.hidden, false);
});

test("an update starts on request, and never under a game in another window", async () => {
	for (const others of [1, 0]) {
		const status = {};
		const update = target({ hidden: true });
		let reloads = 0;
		const waiting = {
			postMessage(message, [port]) {
				assert.equal(message, "update");
				port.postMessage({ others });
			},
		};
		const registration = target({ active: { state: "activated" }, waiting });
		const serviceWorker = target({ register: async () => registration });
		await prepareOffline({ serviceWorker }, status, update, () => reloads++);
		send(update, "click");
		await new Promise((resolve) => setTimeout(resolve, 20));
		assert.equal(/Close the other/.test(status.textContent), others > 0);
		send(serviceWorker, "controllerchange");
		assert.equal(reloads, others ? 0 : 1, "a page that was refused stays as it is");
	}
});

test("an unsuccessful first download never claims offline readiness", async () => {
	const status = {};
	const worker = target({ state: "installing" });
	await prepareOffline(
		{ serviceWorker: { register: async () => target({ installing: worker }) } },
		status,
		target(),
	);
	worker.state = "redundant";
	send(worker, "statechange");
	assert.equal(status.textContent, "Offline setup failed");
});

test("denied storage leaves the launcher usable", async () => {
	const status = {};
	await prepareOffline(
		{
			get serviceWorker() {
				throw new Error("storage blocked");
			},
		},
		status,
		target(),
	);
	assert.equal(status.textContent, "Offline setup failed");
});
