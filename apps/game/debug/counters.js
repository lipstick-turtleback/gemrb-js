// SPDX-License-Identifier: GPL-2.0-or-later
import { mainLogger } from "@gemrb-js/engine";
import { frameTimings, renderSummary } from "@gemrb-js/finer-pictures";
import { bindSwitch } from "../chrome/page-chrome.js";

const LONGEST = 50; // ms; a stall while loading must not stay in the average for long

/**
 * The numbers in the corner of the picture: frames and engine steps per second, and what drawing costs. Two switches of
 * the page turn them on; `?perf=1` adds the parts of a frame to the first.
 * @param {HTMLElement} stage
 * @param {{ budget: number, parts: boolean, stats: (all: boolean) => Promise<object> }} options `budget` is a frame in ms
 */
export function createCounters(stage, { budget, parts, stats }) {
	const box = Object.assign(document.createElement("div"), { id: "perf" });
	box.setAttribute("aria-hidden", "true");
	const average = { engine: 0, world: 0, scale: 0 };
	let wanted = { rate: false, stats: false };
	let running = false;
	let timing = null; // only while the switch is on: it measures every frame
	let started = null;
	let frames = 0;
	let steps = 0;
	let since = 0;
	let rate = "";
	let summary = "";
	let previous = null;
	let reading = false;

	const paint = () => {
		box.textContent = [wanted.rate && rate, summary].filter(Boolean).join(" · ");
	};
	const note = (part, ms) => {
		average[part] += (Math.min(ms, LONGEST) - average[part]) * 0.1;
	};
	function change(what) {
		wanted = { ...wanted, ...what };
		if (running && wanted.stats !== Boolean(timing)) {
			timing = wanted.stats ? frameTimings(budget) : null;
			previous = null;
			summary = "";
			box.classList.remove("late");
		}
		paint();
	}
	async function readStats(now) {
		if (reading) return;
		const active = timing;
		const period = timing.take();
		reading = true;
		try {
			const current = await stats(false);
			if (active !== timing || !running) return;
			const seconds = previous ? (now - previous.now) / 1000 : 0;
			summary = renderSummary(current, previous?.stats, seconds, period);
			previous = { stats: current, now };
			box.classList.toggle("late", period.late > 0);
			paint();
		} catch (error) {
			mainLogger.warning("Host", "Rendering stats failed: {}", error.message);
		} finally {
			reading = false;
		}
	}
	bindSwitch("frame-rate", "grb.frameRate", (on) => change({ rate: on }));
	bindSwitch("render-stats", "grb.renderStats", (on) => change({ stats: on }));

	return {
		start() {
			running = true;
			stage.append(box);
			change({});
		},
		stop() {
			running = false;
			box.remove();
		},
		begins(now) {
			if (timing) {
				started = performance.now();
				timing.begin(started);
			}
			frames++;
			if (now - since < 1000) return;
			const seconds = (now - since) / 1000;
			if (since) {
				const each = Object.entries(average).map(([part, ms]) => `${part} ${ms.toFixed(1)}`);
				rate = `${(frames / seconds).toFixed(0)} fps · ${(steps / seconds).toFixed(0)} tps`;
				if (parts && !timing) rate += ` | ${each.join(" · ")} ms`;
				if (timing) void readStats(now);
				else paint();
			}
			since = now;
			frames = 0;
			steps = 0;
		},
		ticked(ms) {
			steps++;
			note("engine", ms);
		},
		/** @param {{ begun: number, painted: number, scaled: number }} times @param {number} finished before the filter */
		drawn({ begun, painted, scaled }, finished) {
			note("world", painted - begun);
			note("scale", scaled - painted);
			if (timing && started !== null)
				timing.finish(started, begun, scaled, finished, performance.now());
			started = null;
		},
	};
}
