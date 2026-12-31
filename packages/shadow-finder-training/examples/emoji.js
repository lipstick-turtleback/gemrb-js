// SPDX-License-Identifier: GPL-2.0-or-later
/** Inventory-like objects, rendered once by the training browser with its local color font. */
export const objects =
	"🗡️ ⚔️ 🛡️ 🏹 🪓 🔨 ⛏️ 🔑 🗝️ 🔒 🧲 ⚓ 🪝 🧭 🕯️ 🏺 🧪 💎 💍 👑 🥾 🧤 🎩 🎒 🪶 🐚 🍄 🌿 🦴 💀 🕸️ ✂️ 🔔 🪕 🎻 📜 📖 🏮 ⏳ ⚖️ 🛠️ 🔧 ⚙️ 🔩 🗜️ 🧱 🪤 🪬 📿 🔱 🪄 🔮 🧿 🧫 ⚗️ 🧴 🪔 🧯 🔦 💡 🪖 👒 👢 👞 👘 🥋 🧣 👛 👜 👓 🦋 🪲 🦂 🕷️ 🐍 🐉 🍂 🌹 🌾 🌰";

// These silhouettes are reserved for measurement and never sampled by training.
export const heldObjects =
	"🪚 🪛 🧰 🪜 🪣 🧹 🏆 🎺 🥁 🪃 🏒 🪁 🧩 🧵 🪡 🧷 🪞 🐌 🦀 🌵 🪈 🎷 🪗 🎸 🎯 🎣 🛷 🛼 🛎️ 🧺 🪙 📯 🖋️ 🖌️ 🧸 🦇 🐝 🪸 🌻 🍁";

// Long side without the shadow, at five percentiles of the 3,000 training items.
const sizes = [25, 29, 32, 49, 58];

/** Median cut to at most 192 colors. Reserve palette entries for one outline,
 * up to 61 shadow shades (cast-shadow.js), and transparency. */
export function pixelArt(rgba) {
	const pixels = [];
	for (let i = 0; i < rgba.length; i += 4) {
		if (rgba[i + 3] < 128) rgba.fill(0, i, i + 4);
		else {
			rgba[i + 3] = 255;
			pixels.push(i);
		}
	}
	let groups = pixels.length ? [pixels] : [];
	for (let pass = 0; pass < 8; pass++) {
		groups = groups.flatMap((group, n) => {
			if (group.length < 2 || (pass === 7 && n >= 64)) return [group];
			let widest = 0,
				channel = 0;
			for (let c = 0; c < 3; c++) {
				let low = 255,
					high = 0;
				for (const i of group) {
					low = Math.min(low, rgba[i + c]);
					high = Math.max(high, rgba[i + c]);
				}
				if (high - low > widest) {
					widest = high - low;
					channel = c;
				}
			}
			if (!widest) return [group];
			group.sort((a, b) => rgba[a + channel] - rgba[b + channel]);
			const middle = Math.floor(group.length / 2);
			return [group.slice(0, middle), group.slice(middle)];
		});
	}
	for (const group of groups)
		for (let c = 0; c < 3; c++) {
			const mean = Math.round(group.reduce((sum, i) => sum + rgba[i + c], 0) / group.length);
			for (const i of group) rgba[i + c] = mean;
		}
}

export function renderEmoji(symbols = objects) {
	const side = 160;
	const source = new OffscreenCanvas(side, side);
	const ctx = source.getContext("2d", { willReadFrequently: true });
	const small = new OffscreenCanvas(side, side).getContext("2d", { willReadFrequently: true });
	small.imageSmoothingQuality = "high";
	const icons = [];
	ctx.font = '112px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	for (const glyph of symbols.split(" ")) {
		ctx.clearRect(0, 0, side, side);
		ctx.fillText(glyph, side / 2, side / 2);
		const { data } = ctx.getImageData(0, 0, side, side);
		let [left, top, right, bottom] = [side, side, -1, -1];
		let color = false;
		for (let y = 0; y < side; y++)
			for (let x = 0; x < side; x++) {
				const i = (y * side + x) * 4;
				if (data[i + 3] < 128) continue;
				// Missing glyph boxes and monochrome fallback fonts have no colored pixels.
				if (data[i] !== data[i + 1] || data[i] !== data[i + 2]) color = true;
				left = Math.min(left, x);
				top = Math.min(top, y);
				right = Math.max(right, x);
				bottom = Math.max(bottom, y);
			}
		if (!color) continue;

		const width = right - left + 1,
			height = bottom - top + 1;
		for (const size of sizes) {
			const scale = size / Math.max(width, height);
			const w = Math.max(1, Math.round(width * scale)),
				h = Math.max(1, Math.round(height * scale));
			small.clearRect(0, 0, w, h);
			small.drawImage(source, left, top, width, height, 0, 0, w, h);
			const rgba = small.getImageData(0, 0, w, h).data;
			pixelArt(rgba);
			icons.push({ w, h, rgba });
		}
	}
	if (!icons.length)
		console.warn(
			"No local color emoji font found. Using procedural drawings for all generated examples.",
		);
	return icons;
}

/** Inverse nearest-neighbor sampling retains the palette and hard alpha edge.
 * Even a 58-pixel square at 15 degrees fits the 72-pixel training patch. */
export function tiltEmoji(icon, degrees, brightness) {
	const angle = (degrees * Math.PI) / 180;
	const c = Math.cos(angle),
		s = Math.sin(angle);
	const w = Math.ceil(icon.w * c + icon.h * Math.abs(s));
	const h = Math.ceil(icon.h * c + icon.w * Math.abs(s));
	const rgba = new Uint8ClampedArray(w * h * 4);
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const dx = x + 0.5 - w / 2,
				dy = y + 0.5 - h / 2;
			const u = Math.floor(dx * c + dy * s + icon.w / 2);
			const v = Math.floor(dy * c - dx * s + icon.h / 2);
			if (u < 0 || v < 0 || u >= icon.w || v >= icon.h) continue;
			const from = (v * icon.w + u) * 4,
				to = (y * w + x) * 4;
			for (let k = 0; k < 3; k++) rgba[to + k] = icon.rgba[from + k] * brightness;
			rgba[to + 3] = icon.rgba[from + 3];
		}
	return { w, h, rgba };
}
