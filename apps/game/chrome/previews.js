// The pictures of the games on the welcome screen: a strip that the browser scrolls and snaps by itself. This adds the
// two buttons, the count, the names of the games, and the mood: the picture in view, blurred behind the whole screen.
// Host chrome only (rule 5).
// SPDX-License-Identifier: GPL-2.0-or-later

import { mainLogger } from "@gemrb-js/engine";

const byId = (id) => document.getElementById(id);

/** Which picture of the strip is in view, counted from 0. A strip that is not shown has no width. */
export const pictureInView = ({ scrollLeft, clientWidth }) =>
	clientWidth > 0 ? Math.round(scrollLeft / clientWidth) : 0;

export function mountPreviews() {
	const strip = byId("previews-strip");
	const count = byId("previews-count");
	const pictures = () => strip.children.length;
	const row = byId("previews-games");
	const games = [...row.children];
	const layers = [...byId("mood").children];
	let mood = null;
	/** The two layers take turns, so that one picture fades into the next. */
	const setMood = (src) => {
		if (src === mood) return;
		mood = src;
		layers.reverse();
		layers[0].style.backgroundImage = `url("${src}")`;
		layers[0].dataset.shown = "true";
		layers[1].dataset.shown = "false";
	};
	const showPlace = () => {
		const at = pictureInView(strip);
		count.textContent = `${at + 1} / ${pictures()}`;
		const picture = strip.children[at];
		if (!picture) return;
		for (const button of games) {
			const inView = button.textContent === picture.dataset.game;
			button.ariaPressed = String(inView);
			// On a phone the names do not all fit; the page itself must not move.
			if (inView) row.scrollTo({ left: button.offsetLeft - 24, behavior: "smooth" });
		}
		setMood(picture.querySelector("img").src);
	};
	const show = (at) => strip.scrollTo({ left: at * strip.clientWidth });
	/** After the last comes the first again. */
	const step = (by) => show((pictureInView(strip) + by + pictures()) % pictures());
	for (const button of games)
		button.addEventListener("click", () => {
			const at = [...strip.children].findIndex(
				({ dataset }) => dataset.game === button.textContent,
			);
			if (at >= 0) show(at);
			else mainLogger.warning("Host", "no picture of {} to show", button.textContent);
		});
	byId("previews-back").addEventListener("click", () => step(-1));
	byId("previews-next").addEventListener("click", () => step(1));
	strip.addEventListener("scroll", showPlace, { passive: true });
	// `error` does not rise from a picture to the strip, but it can be caught on the way down.
	strip.addEventListener(
		"error",
		({ target }) => {
			mainLogger.warning("Host", "the welcome screen's picture {} did not load", target.src);
			target.closest("li").remove();
			byId("previews").hidden = pictures() === 0;
			showPlace();
		},
		true,
	);
	showPlace();
}
