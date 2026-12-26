// The wizard "Prepare finer pictures": choose what to enlarge, watch it, and see the result (owner requests 2026-12-25;
// packages/finer-pictures/docs/how-it-works.md § Prepared before the game). Host chrome only (rule 5).
// SPDX-License-Identifier: GPL-2.0-or-later

import { asShown } from "@gemrb-js/finer-pictures";
import { render } from "preact";
import { useLayoutEffect, useRef } from "preact/hooks";
import { count, ENDS, megabytes, shareOf, summary, timeLeft } from "./prepare-dialog.js";

/** A picture in its own pixels, `{ rgba, w, h }`. */
export function Picture({ picture, label }) {
	const canvas = useRef(null);
	useLayoutEffect(() => {
		if (!picture) return;
		const { rgba, w, h } = picture;
		Object.assign(canvas.current, { width: w, height: h });
		canvas.current.getContext("2d").putImageData(new ImageData(rgba, w, h), 0, 0);
	}, [picture]);
	return <canvas ref={canvas} width="1" height="1" role="img" aria-label={label} />;
}

/** Windows have one network only: the better one for icons takes leather and stone for noise and smooths it away. */
const QUALITIES = [
	["fast", "Fast", "As while playing"],
	["super", "Super", "Clearer shapes and smoother metal. Takes about three minutes, once"],
];

function Quality({ quality, kinds, does }) {
	const off = !kinds.some(({ id, wanted }) => wanted && id !== "windows");
	return (
		<fieldset class="quality" disabled={off}>
			<legend>Quality of icons, weapons, shields and helmets</legend>
			{QUALITIES.map(([id, title, text]) => (
				<label key={id}>
					<input
						type="radio"
						name="quality"
						data-prepare={id}
						checked={quality === id}
						onChange={() => does.pick(id)}
					/>
					<strong>{title}</strong>
					<small>{text}</small>
				</label>
			))}
		</fieldset>
	);
}

function Choose({ kinds, quality, does }) {
	const none = !kinds.some(({ wanted }) => wanted);
	return (
		<>
			<h2 id="prepare-title">Prepare finer pictures</h2>
			<p>
				A neural network draws each picture twice as large, once, and this browser keeps it. The
				game then shows them all from its first moment. Without this it makes them while you play.
			</p>
			<ul class="kinds">
				{kinds.map(({ id, title, text, entries, wanted, ready }) => (
					<li key={id}>
						<label>
							<input type="checkbox" checked={wanted} onChange={() => does.toggle(id)} />
							<strong>{title}</strong>
							<span>{ready.pictures ? `${count(ready.pictures)} kept` : "Not made yet"}</span>
							<small>{text}</small>
							<small>
								{ready.pictures
									? megabytes(ready.bytes)
									: `From ${count(entries.length)} game files`}
							</small>
						</label>
					</li>
				))}
			</ul>
			<Quality quality={quality} kinds={kinds} does={does} />
			<p class="hint">
				You can stop at any time and go on later. What is kept in the chosen quality is not made
				again, and nothing leaves this computer.
			</p>
			<div class="choices">
				<button type="button" onClick={does.leave}>
					Back
				</button>
				<button
					type="button"
					data-prepare="start"
					class="main"
					disabled={none}
					onClick={does.start}
				>
					Start
				</button>
			</div>
		</>
	);
}

function Kinds({ kinds }) {
	return (
		<ul>
			{kinds.map((kind) => (
				<li key={kind.id}>
					<strong>{kind.title}</strong>
					<span>
						{count(kind.pictures)} pictures · {megabytes(kind.bytes)}
						{kind.failed ? `, ${count(kind.failed)} left out` : ""}
					</span>
					<progress max="1" value={shareOf(kind)} aria-label={kind.title} />
				</li>
			))}
		</ul>
	);
}

function Work({ work, took, stopping, does }) {
	const { text, part } = summary(work);
	return (
		<>
			<h2 id="prepare-title">Preparing your pictures</h2>
			<p>{timeLeft(took, part)}</p>
			<progress max="1" value={part} aria-label="All pictures" />
			<p class="total" data-prepare="total">
				{text}
			</p>
			<Kinds kinds={work.kinds} />
			<h3>Latest pictures</h3>
			<div class="recent">
				{work.recent.map((picture) => (
					<figure key={picture.id}>
						<div>
							<Shown picture={picture} />
						</div>
						<figcaption>{picture.title ?? picture.name}</figcaption>
					</figure>
				))}
			</div>
			<div class="choices">
				<button type="button" data-prepare="stop" disabled={stopping} onClick={does.stop}>
					{stopping ? "Finishing the last ones…" : "Stop"}
				</button>
			</div>
		</>
	);
}

/** Its shadow and line are laid under it once, not at every redraw of the dialog. */
function Shown({ picture }) {
	const made = useRef(null);
	made.current ??= asShown(picture);
	return <Picture picture={made.current} label={picture.name} />;
}

function End({ end, work, quality, does }) {
	const larger = quality === "super" && work?.kinds[work.at]?.id !== "windows";
	const [title, text] = ENDS[end === "unable" && larger ? "unableSuper" : end];
	const some = work?.kinds.some(({ pictures }) => pictures);
	return (
		<>
			<h2 id="prepare-title" data-prepare="title">
				{title}
			</h2>
			<p>{text}</p>
			{some && (
				<>
					<p class="total" data-prepare="total">
						{summary(work).text}
					</p>
					<Kinds kinds={work.kinds} />
				</>
			)}
			<div class="choices">
				{some && (
					<button type="button" onClick={does.look}>
						See the pictures
					</button>
				)}
				<button type="button" onClick={does.leave}>
					Back to the title page
				</button>
				{end !== "unable" && (
					<button type="button" data-prepare="play" class="main" onClick={does.play}>
						Play now
					</button>
				)}
			</div>
		</>
	);
}

export function Wizard({ state, does }) {
	const { step } = state;
	if (step === "choose") return <Choose {...state} does={does} />;
	if (step === "work" && state.work) return <Work {...state} does={does} />;
	if (step === "end") return <End {...state} does={does} />;
	return <h2 id="prepare-title">Looking for pictures…</h2>;
}

/**
 * @param {HTMLDialogElement} dialog of index.html
 * @param {object[]} kinds prepare-game.js, picturesOf, each with `ready`: what the browser keeps already
 * @param {{ close: (play: boolean) => void, look: () => void }} does
 * @param {{ quality?: "fast"|"super", show?: typeof render, frame?: (draw: () => void) => void }} [more] the quality chosen at first;
 *   the others are stand-ins for tests
 */
export function openPrepareWizard(
	dialog,
	kinds,
	{ close, look },
	{ quality = "fast", show = render, frame = requestAnimationFrame } = {},
) {
	const stopped = new AbortController();
	const state = {
		step: "choose",
		quality,
		kinds: kinds.map((kind) => ({ ...kind, wanted: true })),
		work: null,
		end: null,
		took: 0,
		stopping: false,
	};
	let from = 0;
	let asked = false;
	let choose;
	const chosen = new Promise((resolve) => {
		choose = resolve;
	});
	const draw = () => {
		asked = false;
		show(<Wizard state={{ ...state }} does={does} />, dialog);
	};
	/** Once for each picture of the screen, however often something changes. */
	const redraw = () => {
		if (!asked) frame(draw);
		asked = true;
	};
	const does = {
		toggle(id) {
			const kind = state.kinds.find((one) => one.id === id);
			kind.wanted = !kind.wanted;
			redraw();
		},
		pick(id) {
			state.quality = id;
			redraw();
		},
		start() {
			state.step = "work";
			from = performance.now();
			draw();
			choose(state.kinds.filter(({ wanted }) => wanted));
		},
		stop() {
			state.stopping = true; // the last few are still finished
			stopped.abort();
			redraw();
		},
		leave: () => close(false),
		play: () => close(true),
		look,
	};
	dialog.oncancel = (event) => {
		if (event.target !== dialog) return;
		event.preventDefault(); // Escape does what the button does
		if (state.step === "work") does.stop();
		else does.leave();
	};
	draw();
	dialog.showModal();
	return {
		/** Resolves with the kinds to prepare. */
		chosen,
		signal: stopped.signal,
		get quality() {
			return state.quality;
		},
		changed(work) {
			state.work = work;
			state.took = performance.now() - from;
			redraw();
		},
		/** @param {keyof typeof ENDS} end */
		end(end) {
			Object.assign(state, { step: "end", end });
			draw();
			dialog.querySelector(".main")?.focus();
		},
	};
}
