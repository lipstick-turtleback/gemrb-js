// Small pictures drawn as one: for a small one alone the graphics card mostly gets ready.
// SPDX-License-Identifier: MIT

/** Pixels across a sheet of pictures, unless one is wider, and the pixels of a sheet that takes no more. */
const ACROSS = 512;
const SHEET = 100_000;

/** Lay pictures side by side, in rows. @returns {{w: number, h: number, add: Function}} `add` gives the place of one, or null: full */
export function createSheet(across = ACROSS, full = SHEET) {
	let [x, y, row, used] = [0, 0, 0, 0];
	return {
		w: 0,
		h: 0,
		add(w, h) {
			if (used && (used + w * h > full || w > Math.max(across, this.w))) return null;
			if (x && x + w > across) [x, y, row] = [0, y + row, 0];
			const place = { x, y, w, h };
			x += w;
			row = Math.max(row, h);
			used += w * h;
			this.w = Math.max(this.w, x);
			this.h = Math.max(this.h, y + row);
			return place;
		},
	};
}

/** Milliseconds that a sheet waits for more pictures. */
const GATHER = 8;

/** One picture out of an enlarged sheet. */
function cut(sheet, times, across, { x, y, w, h }) {
	const [W, row] = [w * times * 4, across * times * 4];
	const out = new Uint8Array(W * h * times);
	for (let line = 0; line < h * times; line++) {
		const from = (y * times + line) * row + x * times * 4;
		out.set(sheet.subarray(from, from + W), line * W);
	}
	return out;
}

/**
 * A runner for upscaler.js around one that enlarges sheets. Pictures are gathered on a sheet; one begins, and takes room on the
 * graphics card, when its first layer is drawn, and none while another is under way.
 * @param {() => Promise<{ begin: Function }>} open the runner for sheets, once its numbers are loaded
 * @param {number} times how much larger its pictures are
 */
export function gatherOnSheets(open, times, now = () => performance.now()) {
	let runner = null;
	let failure = null;
	open()
		.then((made) => {
			runner = made;
		})
		.catch((error) => {
			failure = error;
		});
	let filling = null; // the sheet that still takes pictures
	const under = new Set(); // sheets begun and not yet back
	/** Fetch what is drawn. Its owner may not ask yet: the opacity of a large picture lies on the next sheet, which waits for this one. */
	const busy = () => {
		for (const sheet of under) if (sheet.job.drawn) sheet.result();
		return under.size > 0;
	};
	const startSheet = () => {
		const sheet = { place: createSheet(), pictures: [], since: now(), job: null, out: null };
		sheet.step = () => {
			if (!sheet.job) {
				if (filling === sheet) filling = null;
				under.add(sheet);
				sheet.job = runner.begin(sheet.pictures, sheet.place.w, sheet.place.h);
			}
			sheet.job.step();
		};
		sheet.result = () => {
			sheet.out ??= sheet.job.result();
			if (sheet.out) under.delete(sheet);
			return sheet.out;
		};
		return sheet;
	};
	return {
		ready() {
			if (failure) throw failure;
			return runner !== null;
		},
		begin(rgba, w, h) {
			let place = filling?.place.add(w, h);
			if (!place) {
				filling = startSheet(); // the one before is full, and begins when it is asked for
				place = filling.place.add(w, h);
			}
			const sheet = filling;
			sheet.pictures.push({ rgba, ...place });
			return {
				/** Work is shared: a step is one layer of all pictures on the sheet. */
				get pixels() {
					return sheet.place.w * sheet.place.h;
				},
				get waiting() {
					if (sheet.job) return false;
					return busy() || (sheet === filling && now() - sheet.since < GATHER);
				},
				get drawn() {
					return sheet.job?.drawn ?? false;
				},
				step: sheet.step,
				result() {
					const all = sheet.result();
					return all && cut(all, times, sheet.place.w, place);
				},
			};
		},
	};
}
