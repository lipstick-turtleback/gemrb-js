// The wizard "Prepare finer pictures": choose what to enlarge, watch it, and see the result (owner requests 2026-12-25 and
// 2026-12-26; packages/finer-pictures/docs/how-it-works.md § Prepared before the game). Host chrome only (rule 5).
// SPDX-License-Identifier: GPL-2.0-or-later

import { render } from "preact";
import { Compare, Head, Icon, Picture, Shown } from "./dialog-parts.jsx";
import { count, ENDS, megabytes, percent, shareOf, summary, timeLeft } from "./prepare-dialog.js";

const TITLE = "prepare-title";
/** Slots on the card of a kind: filled ones are pictures that are there already. */
export const SAMPLES = 4;
/** The latest pictures, below the large one. */
const LATEST = 6;
/** Long enough to look at both halves of a picture. */
const LOOK_MS = 3000;
/** Pixels of the game's own picture on each side: a speck shows nothing when it fills the square. */
const WORTH_A_LOOK = 24;
const worthALook = ({ before }) => before && Math.min(before.w, before.h) >= WORTH_A_LOOK;

/** Windows have one network only: the better one for icons takes leather and stone for noise and smooths it away. */
const QUALITIES = [
	["fast", "Fast", "As while playing"],
	["super", "Super", "Clearer shapes and smoother metal. Takes about three minutes, once"],
];

/** As many slots as asked for, the empty ones too. */
const Slots = ({ many, children }) => (
	<div class="slots" style={{ "--many": many }}>
		{Array.from({ length: many }, (_, i) => (
			<div key={i} class="slot">
				{children[i]}
			</div>
		))}
	</div>
);

function Kind({ kind, toggle }) {
	const { title, text, entries, wanted, ready, samples = [] } = kind;
	return (
		<label class="kind">
			<Slots many={SAMPLES}>
				{samples.map((picture, i) => (
					<Picture key={i} picture={picture} label="" />
				))}
			</Slots>
			<span class="kind-name">
				<input type="checkbox" checked={wanted} onChange={toggle} />
				<strong>{title}</strong>
			</span>
			<small>{text}</small>
			<small class="kept">
				{ready.pictures
					? `${count(ready.pictures)} kept, ${megabytes(ready.bytes)}`
					: `Not made yet. From ${count(entries.length)} game files`}
			</small>
		</label>
	);
}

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
			<Head id={TITLE} title="Prepare finer pictures">
				A neural network draws each picture twice as large, once, and this browser keeps it. The
				game then shows them all from its first moment, not only after it has made them.
			</Head>
			<div class="dialog-body">
				<div class="kinds">
					{kinds.map((kind) => (
						<Kind key={kind.id} kind={kind} toggle={() => does.toggle(kind.id)} />
					))}
				</div>
				<Quality quality={quality} kinds={kinds} does={does} />
			</div>
			<footer class="dialog-foot">
				<p>You can stop at any time and go on later. Nothing leaves this computer.</p>
				<button type="button" class="button large" onClick={does.leave}>
					Back
				</button>
				<button
					type="button"
					data-prepare="start"
					class="button large primary"
					disabled={none}
					onClick={does.start}
				>
					Start
				</button>
			</footer>
		</>
	);
}

function Kinds({ kinds }) {
	return (
		<ul class="progress">
			{kinds.map((kind) => (
				<li key={kind.id} data-done={shareOf(kind) >= 1}>
					<strong>{kind.title}</strong>
					<span>{percent(shareOf(kind))}</span>
					<progress max="1" value={shareOf(kind)} aria-label={kind.title} />
					<small>
						{kind.pictures || kind.failed
							? `${count(kind.pictures)} pictures · ${megabytes(kind.bytes)}`
							: "Not started"}
						{kind.failed ? `, ${count(kind.failed)} left out` : ""}
					</small>
				</li>
			))}
		</ul>
	);
}

function Latest({ work, shown }) {
	const others = work.recent.filter(({ id }) => id !== shown?.id).slice(0, LATEST);
	return (
		<Slots many={LATEST}>
			{others.map((picture) => (
				<Shown key={picture.id} picture={picture} />
			))}
		</Slots>
	);
}

function Work({ work, look, took, stopping, does }) {
	const { text, part } = summary(work);
	return (
		<>
			<Head id={TITLE} title="Preparing your pictures">
				{timeLeft(took, part)}
			</Head>
			<div class="dialog-body work">
				<div>
					{look ? (
						<Compare key={look.id} picture={look} />
					) : (
						<div class="compare">
							<div class="parchment" />
						</div>
					)}
					<Latest work={work} shown={look} />
				</div>
				<div>
					<p class="part">{percent(part)}</p>
					<progress max="1" value={part} aria-label="All pictures" />
					<p class="total" data-prepare="total">
						{text}
					</p>
					<Kinds kinds={work.kinds} />
				</div>
			</div>
			<footer class="dialog-foot">
				<p>What is ready stays, also when you stop.</p>
				<button
					type="button"
					class="button large"
					data-prepare="stop"
					disabled={stopping}
					onClick={does.stop}
				>
					{stopping ? "Finishing the last ones…" : "Stop"}
				</button>
			</footer>
		</>
	);
}

function End({ end, work, quality, does }) {
	const larger = quality === "super" && work?.kinds[work.at]?.id !== "windows";
	const [title, text] = ENDS[end === "unable" && larger ? "unableSuper" : end];
	const some = work?.kinds.some(({ pictures }) => pictures);
	return (
		<>
			<Head id={TITLE} title={title}>
				{text}
			</Head>
			{some && (
				<div class="dialog-body">
					<Latest work={work} />
					<p class="total" data-prepare="total">
						{summary(work).text}
					</p>
					<Kinds kinds={work.kinds} />
				</div>
			)}
			<footer class="dialog-foot">
				{some && (
					<button type="button" class="button large first" onClick={does.look}>
						<Icon name="pictures" />
						See the pictures
					</button>
				)}
				<button type="button" class="button large" onClick={does.leave}>
					Back to the title page
				</button>
				{end !== "unable" && (
					<button
						type="button"
						data-prepare="play"
						class="button large primary"
						onClick={does.play}
					>
						Play now
					</button>
				)}
			</footer>
		</>
	);
}

export function Wizard({ state, does }) {
	const { step } = state;
	if (step === "choose") return <Choose {...state} does={does} />;
	if (step === "work" && state.work) return <Work {...state} does={does} />;
	if (step === "end") return <End {...state} does={does} />;
	return <Head id={TITLE} title="Looking for pictures…" />;
}

/**
 * @param {HTMLDialogElement} dialog of index.html
 * @param {object[]} kinds prepare-game.js, picturesOf, each with `ready`: what the browser keeps already, and `samples` of it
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
		look: null, // the picture to compare with the game's own
		end: null,
		took: 0,
		stopping: false,
	};
	let from = 0;
	let looked = 0;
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
			const now = performance.now();
			if (!state.look || now - looked > LOOK_MS) {
				const next = work.recent.find(worthALook);
				if (next) looked = now;
				state.look = next ?? state.look;
			}
			state.work = work;
			state.took = now - from;
			redraw();
		},
		/** @param {keyof typeof ENDS} end */
		end(end) {
			Object.assign(state, { step: "end", end, look: null });
			draw();
			dialog.querySelector(".primary")?.focus();
		},
	};
}
