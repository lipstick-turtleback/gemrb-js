// Installation belongs to the page. It never opens a folder or restarts the engine.
// SPDX-License-Identifier: GPL-2.0-or-later
import { LOG_LEVEL, mainLogger } from "@gemrb-js/engine";

function warning(message, error) {
	mainLogger.event(LOG_LEVEL.WARNING, "Host", { error: String(error) }, "{}", message);
}

/** In a window of its own, with the bar of the page in place of the title bar or under it. */
const INSTALLED = "(display-mode: standalone), (display-mode: window-controls-overlay)";

/** Chromium issues one single-use prompt. Only a click can spend it. */
export function offerInstall(page, button) {
	if (page.matchMedia(INSTALLED).matches || !page.showDirectoryPicker) return;
	let pending = null;
	// Without a native prompt, the button opens the browser-menu instructions.
	button.hidden = !button.popoverTargetElement;
	const clear = () => {
		pending = null;
		button.hidden = true;
	};
	page.addEventListener("beforeinstallprompt", (event) => {
		event.preventDefault();
		pending = event;
		button.hidden = false;
	});
	page.addEventListener("appinstalled", clear);
	button.addEventListener("click", async (event) => {
		if (!pending) return;
		event.preventDefault();
		const prompt = pending;
		pending = null;
		button.hidden = !button.popoverTargetElement;
		try {
			const choice = await prompt.prompt();
			if (choice?.outcome === "accepted") clear();
		} catch (error) {
			warning("Could not open the GemRB.js installation prompt", error);
		}
	});
}

/** Keep readiness separate from game status. Registering alone does not mean the files are saved. */
export async function prepareOffline(browser, status, update, reload) {
	const show = (text, title) => {
		status.textContent = text;
		status.title = title;
	};
	const fail = (error) => {
		warning("Could not save GemRB.js for offline use", error);
		show(
			"Offline setup failed",
			"Check your connection and available space, then reopen GemRB.js.",
		);
	};
	try {
		const workers = browser.serviceWorker;
		if (!workers) return;
		const registration = await workers.register("./sw.js", { updateViaCache: "none" });
		const refresh = () => {
			if (registration.waiting && registration.active) {
				show("Update ready", "A new version of GemRB.js is saved and waits to start.");
				update.hidden = false;
			} else if (registration.active?.state === "activated") {
				show(
					"Ready offline",
					"The engine is saved. You still need your game folder or a browser copy.",
				);
			}
		};
		// The worker takes over only where no other window could be in the middle of a game (service-worker.js).
		update.addEventListener("click", () => {
			if (!registration.waiting) return warning("No update is waiting", "already started");
			const { port1, port2 } = new MessageChannel();
			port1.onmessage = ({ data }) => {
				port1.close();
				if (data.others > 0 || data.error) workers.removeEventListener("controllerchange", reload);
				if (data.others > 0)
					show("Close the other GemRB.js windows first", "A game may be running in one of them.");
				else if (data.error) fail(data.error);
			};
			workers.addEventListener("controllerchange", reload, { once: true });
			registration.waiting.postMessage("update", [port2]);
		});
		let watching = null;
		const watch = () => {
			const worker = registration.installing ?? registration.active;
			if (!worker || worker === watching || worker.state === "activated") return;
			watching = worker;
			worker.addEventListener("statechange", () => {
				if (worker.state === "redundant" && !registration.active)
					fail("Worker installation stopped");
				else refresh();
			});
		};
		registration.addEventListener("updatefound", watch);
		watch();
		refresh();
	} catch (error) {
		fail(error);
	}
}
