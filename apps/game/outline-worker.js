// Dark lines have their own thread and disk allowance, independent of the network enlarging art.
// SPDX-License-Identifier: GPL-2.0-or-later
import { storedOutline } from "./outline.js";
import { createTwinStore, diskStats, openDisk } from "./twin-store.js";

const store = createTwinStore(
	() => openDisk("grb-twins-outlines"),
	32_000_000,
	(why) => self.postMessage({ log: `outlines cannot be kept between visits: ${why}` }),
);

// The page logs the failure and switches all pending requests to the local path.
const fail = (id, error) => self.postMessage({ error: `outline ${id} failed: ${error.message}` });

self.addEventListener("message", async ({ data, ports }) => {
	if (data.stats) return ports[0].postMessage(diskStats());
	try {
		const { pixels, dense } = await storedOutline(store, data);
		self.postMessage({ id: data.id, pixels, dense }, [pixels.buffer, dense.buffer]);
	} catch (error) {
		fail(data.id, error);
	}
});
