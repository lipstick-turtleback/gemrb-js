// SPDX-License-Identifier: GPL-2.0-or-later

const toMagnification = (scale) => Math.round(10000 / scale);
/** GameControl::SetScalePercent (GameControl.cpp:2902–2908): the view covers 25 to 160 % of the screen, in steps of 5. */
const toScale = (magnification) =>
	20 + Math.floor((Math.min(Math.max(toMagnification(magnification), 25), 160) - 20) / 5) * 5;

/**
 * The list of zooms. The wheel zooms too, so the list always shows what the engine has.
 * @param {HTMLSelectElement} list its values are magnifications in percent
 * @param {{ getScalePercent(): number, setScalePercent(scale: number, center: boolean): void }} control GameControl
 * @param {() => void} chosen
 */
export function bindZoom(list, control, chosen) {
	const presets = [...list.options];
	for (const option of presets) {
		const actual = toMagnification(toScale(Number(option.value)));
		// the engine's limit moves 50 % to 62 %, for one
		if (Math.abs(actual - Number(option.value)) > 5)
			option.textContent = `${option.value}% (${actual}%)`;
	}
	let shown = 0;
	let between = null; // an entry for a zoom of the wheel
	list.disabled = false;
	list.onchange = () => {
		const magnification = Number(list.value);
		if (!Number.isFinite(magnification)) return;
		control.setScalePercent(toMagnification(magnification), true);
		shown = 0; // a choice past the limit has to show what came of it
		chosen();
	};
	/** Call it in every frame. */
	return function sync() {
		const scale = control.getScalePercent();
		if (scale === shown) return;
		shown = scale;
		const preset = presets.find((option) => toScale(Number(option.value)) === scale);
		if (preset) {
			between?.remove();
			between = null;
			list.value = preset.value;
			return;
		}
		if (!between) {
			between = document.createElement("option");
			list.prepend(between);
		}
		between.value = `custom-${toMagnification(scale)}`;
		between.textContent = `${toMagnification(scale)}%`;
		list.value = between.value;
	};
}
