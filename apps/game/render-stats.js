// On-demand console diagnostics for the host's enhanced pictures. No polling or frame history.
// SPDX-License-Identifier: GPL-2.0-or-later

/** Round trips include time in the queue, storage and delivery. A snapshot never starts a worker. */
export function workerMeter() {
	let peak = 0;
	let completed = 0;
	let total = 0;
	let reading = null;
	return {
		start(pending) {
			peak = Math.max(peak, pending);
			return performance.now();
		},
		finish(start) {
			total += performance.now() - start;
			completed++;
		},
		async stats(worker, stopped, submitted, pending) {
			const state = stopped ? "stopped" : worker ? "running" : "idle";
			const tasks = {
				state,
				submitted,
				pending,
				peak,
				completed,
				failed: submitted - completed - pending,
				meanRoundTripMs: completed ? Math.round((total * 10) / completed) / 10 : 0,
			};
			if (!worker || stopped) return { tasks, disk: {} };
			// Share a single request even if the console is asking faster than the worker can answer.
			reading ??= new Promise((resolve) => {
				const { port1, port2 } = new MessageChannel();
				const finish = (disk) => {
					clearTimeout(timer);
					port1.close();
					resolve(disk);
				};
				const timer = setTimeout(() => finish(null), 2000);
				port1.onmessage = ({ data }) => finish(data);
				try {
					worker.postMessage({ stats: true }, [port2]);
				} catch (error) {
					console.warn("Cannot request disk cache statistics", error);
					finish({});
				}
			}).finally(() => {
				reading = null;
			});
			return { tasks, disk: await reading };
		},
	};
}

const mb = (bytes) => Math.round(bytes / 1000) / 1000;
const table = (rows) =>
	Object.fromEntries(
		Object.entries(rows).map(([name, { bytes, limitBytes, ...rest }]) => [
			name,
			{ MB: mb(bytes), ...(limitBytes ? { limitMB: mb(limitBytes) } : {}), ...rest },
		]),
	);

/** Console entry point. Tables use decimal MB, the returned snapshot carries bytes. */
export function createRenderStats(video, caches, workers, pool) {
	return async (print = true) => {
		const ram = Object.fromEntries(Object.entries(caches).map(([name, read]) => [name, read()]));
		const memory = {
			...video.getStats(),
			pictureLimitMB: mb(pool.limit),
			pictureMB: mb(Object.values(ram).reduce((sum, item) => sum + item.bytes, 0)),
			estimatedHeapMB: performance.memory ? mb(performance.memory.usedJSHeapSize) : null,
		};
		const tasks = {};
		const disk = {};
		await Promise.all(
			Object.entries(workers).map(async ([name, read]) => {
				const snapshot = await read();
				tasks[name] = snapshot.tasks;
				if (snapshot.disk) Object.assign(disk, snapshot.disk);
				else console.warn(`Timed out reading ${name} disk cache statistics`);
			}),
		);
		if (print) {
			console.info(
				"Rendering • ready pictures, with their enlarged twins on the graphics card",
				memory,
			);
			console.table(table(ram));
			console.info("Workers • queue and round trips since launch");
			console.table(tasks);
			console.info("Disk • compressed pictures");
			console.table(table(disk));
		}
		return { memory, ram, tasks, disk };
	};
}

/** One completed callback and the longest start-to-start interval in the current reporting period.
 * Use actual callback times. The animation clock can be the same for callbacks that ran far apart. */
export function frameTimings(budget) {
	let last = null;
	let worst = null;
	let late = 0;
	return {
		begin(now) {
			if (!last) return;
			const gap = now - last.start;
			if (gap > 1.5 * budget) late++;
			if (!worst || gap > worst.gap) {
				const { start, draw, ui, post, end } = last;
				worst = {
					gap,
					update: draw - start,
					world: ui - draw,
					ui: post - ui,
					post: end - post,
					between: now - end,
				};
			}
			last = null;
		},
		finish(start, draw, ui, post, end) {
			last = { start, draw, ui, post, end };
		},
		take() {
			const sample = { worst, late };
			worst = null;
			late = 0;
			return sample;
		},
	};
}

const sumOf = (rows, key) => rows.reduce((sum, row) => sum + row[key], 0);
const amount = (bytes) => mb(bytes).toFixed(1);
const time = (ms) => ms.toFixed(1);

/** Only the last set of totals is needed to show rates for this second. */
export function renderSummary({ memory, ram, tasks, disk }, previous, seconds, { worst, late }) {
	const rows = [];
	if (worst) {
		const { gap, update, world, ui, post, between } = worst;
		rows.push(
			`${late} late · worst ${time(gap)} ms · ${time(gap - between)} in game · ${time(between)} between frames`,
		);
		rows.push(
			`Breakdown  update ${time(update)} · world ${time(world)} · UI ${time(ui)} · post ${time(post)} ms`,
		);
	}
	for (const [name, kind, keys] of [
		["Enlarger", "art", ["creatures", "windows", "icons"]],
		["Outlines", "outlines", ["outlines", "thickLines", "thinLines"]],
	]) {
		const worker = tasks[kind];
		const caches = keys.map((key) => ram[key]);
		const before = previous && keys.map((key) => previous.ram[key]);
		const delta = (key) => sumOf(caches, key) - (before ? sumOf(before, key) : 0);
		const calls = delta("hits") + delta("misses");
		const hits = calls ? `${((100 * delta("hits")) / calls).toFixed(1)}% hits` : "idle";
		const rate = previous
			? `${Math.round((worker.completed - previous.tasks[kind].completed) / seconds)} done/s`
			: "– done/s";
		const pending = worker.state === "stopped" ? "stopped" : `${worker.pending} pending`;
		const ready = `${sumOf(caches, "items")} cached (${amount(sumOf(caches, "bytes"))} MB)`;
		const evicted = previous ? `${Math.round(delta("evictions") / seconds)} evict/s` : "– evict/s";
		rows.push(`${name.padEnd(11)}${pending} · ${rate} · ${ready} · ${hits} · ${evicted}`);
	}
	const stores = Object.values(disk);
	const heap =
		memory.estimatedHeapMB === null ? "" : ` · heap ~${Math.round(memory.estimatedHeapMB)} MB`;
	const saved = stores.length
		? `${sumOf(stores, "items")} saved (${amount(sumOf(stores, "bytes"))} MB)`
		: "—";
	const pickup =
		ram.creatures.awaitingPickup + ram.windows.awaitingPickup + ram.icons.awaitingPickup;
	rows.push(
		`Memory     pictures ${memory.pictureMB.toFixed(1)}/${memory.pictureLimitMB} MB${heap} · disk ${saved}`,
	);
	if (pickup) rows.push(`Enlarger   ${pickup} finished, waiting for frame budget`);
	return rows.join("\n");
}
