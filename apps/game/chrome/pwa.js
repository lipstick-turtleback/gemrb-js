// Installation belongs to the page. It never opens a folder or restarts the engine.
// SPDX-License-Identifier: GPL-2.0-or-later
import { LOG_LEVEL, mainLogger } from "@gemrb-js/engine";

function warning(message, error) {
	mainLogger.event(LOG_LEVEL.WARNING, "Host", { error: String(error) }, "{}", message);
}

/** Chromium issues one single-use prompt. Only a click can spend it. */
export function offerInstall(page, button) {
	if (page.matchMedia("(display-mode: standalone)").matches || !page.showDirectoryPicker) return;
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
export async function prepareOffline(browser, status) {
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
				show("Update ready", "Close all GemRB.js windows and tabs to finish updating.");
			} else if (registration.active?.state === "activated") {
				show(
					"Ready offline",
					"The engine is saved. You still need your game folder or a browser copy.",
				);
			}
		};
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
