// What the dialogs of the finer pictures are made of: head, foot, and pictures on the parchment of the game's inventory
// (owner request 2026-12-26). Host chrome only (rule 5).
// SPDX-License-Identifier: GPL-2.0-or-later

import { asShown } from "@gemrb-js/finer-pictures";
import { useLayoutEffect, useRef } from "preact/hooks";

/** `id` is what `aria-labelledby` of the dialog in index.html asks for. */
export function Head({ id, title, children, close }) {
	return (
		<header class="dialog-head">
			<div>
				<h2 id={id}>{title}</h2>
				{children && <p>{children}</p>}
			</div>
			{close && (
				<button type="button" class="icon-button" aria-label="Close" title="Close" onClick={close}>
					<Icon name="close" />
				</button>
			)}
		</header>
	);
}

export const Icon = ({ name }) => (
	<svg class="ico" aria-hidden="true">
		<use href={`#i-${name}`} />
	</svg>
);

const imageOf = ({ rgba, w, h }) =>
	new ImageData(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, w * h * 4), w, h);

/** A picture in its own pixels, `{ rgba, w, h }`, `zoom` times as large where there is room. */
export function Picture({ picture, label, zoom = 1 }) {
	const canvas = useRef(null);
	useLayoutEffect(() => {
		if (!picture) return;
		Object.assign(canvas.current, { width: picture.w, height: picture.h });
		canvas.current.getContext("2d").putImageData(imageOf(picture), 0, 0);
	}, [picture]);
	const style = picture && zoom !== 1 ? { width: `${picture.w * zoom}px` } : undefined;
	return <canvas ref={canvas} width="1" height="1" role="img" aria-label={label} style={style} />;
}

/** Its shadow and line are laid under it once, not at every redraw of the dialog. */
export function Shown({ picture }) {
	const made = useRef(null);
	made.current ??= asShown(picture);
	return <Picture picture={made.current} label={picture.title ?? picture.name} />;
}

/** The game's own picture over the finer one, up to a line that the player can move. */
export function Compare({ picture }) {
	const stage = useRef(null);
	const [before, after] = [useRef(null), useRef(null)];
	useLayoutEffect(() => {
		const shown = asShown(picture);
		const size = { width: shown.w, height: shown.h };
		Object.assign(after.current, size).getContext("2d").putImageData(imageOf(shown), 0, 0);
		const { rgba, w, h } = picture.before;
		const own = Object.assign(document.createElement("canvas"), { width: w, height: h });
		own.getContext("2d").putImageData(imageOf({ rgba, w, h }), 0, 0);
		const context = Object.assign(before.current, size).getContext("2d");
		context.imageSmoothingEnabled = false;
		const rim = (shown.w - picture.w) / 2; // what the shadow and the line add on each side
		context.drawImage(own, rim, rim, picture.w, picture.h);
	}, [picture]);
	const move = ({ currentTarget }) =>
		stage.current.style.setProperty("--part", `${currentTarget.value}%`);
	return (
		<figure class="compare">
			<div class="parchment" ref={stage}>
				<canvas ref={after} role="img" aria-label="Finer" />
				<canvas ref={before} class="before" role="img" aria-label="Original" />
				<span class="tag">Original</span>
				<span class="tag finer">Finer</span>
				<input
					type="range"
					min="0"
					max="100"
					defaultValue="50"
					aria-label="How much of the original to show"
					onInput={move}
				/>
			</div>
			<figcaption>{picture.title ?? picture.name}</figcaption>
		</figure>
	);
}
