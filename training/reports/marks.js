/** Counts how well shadows are found where the right answer is known. */
// SPDX-License-Identifier: GPL-2.0-or-later

const share = (part, all) => (all ? `${((100 * part) / all).toFixed(1)}%` : "-");

export function createMarks() {
	const all = { examples: 0, clean: 0, shadow: 0, left: 0, thing: 0, lost: 0 };
	return {
		/** @param {Uint8Array|null} mask what was found */
		add({ rgba, label }, mask) {
			let [wrong, there] = [0, 0];
			for (let i = 0; i < label.length; i++) {
				if (!rgba[i * 4 + 3]) continue;
				there++;
				const marked = mask?.[i] ? 1 : 0;
				if (marked !== label[i]) wrong++;
				all[label[i] ? "shadow" : "thing"]++;
				if (label[i] && !marked) all.left++;
				if (!label[i] && marked) all.lost++;
			}
			all.examples++;
			if (wrong <= there / 100) all.clean++;
		},
		/** The share of the shadow that is still there, of the thing taken away with it, and of pictures with hardly a wrong pixel. */
		row: () => ({
			examples: all.examples,
			"shadow left": share(all.left, all.shadow),
			"thing lost": share(all.lost, all.thing),
			"nearly perfect": share(all.clean, all.examples),
		}),
	};
}

/** How dark the thing is that casts the shadow. */
export function kindOf({ rgba, label }) {
	if (!label.includes(1)) return "without a shadow";
	let [sum, count] = [0, 0];
	for (let i = 0; i < label.length; i++)
		if (rgba[i * 4 + 3] && !label[i]) {
			sum += rgba[i * 4] + rgba[i * 4 + 1] + rgba[i * 4 + 2];
			count++;
		}
	const light = sum / count / 3;
	return light < 25 ? "nearly black" : light < 60 ? "dark" : "bright";
}
