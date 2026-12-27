// The pictures of the games on the welcome screen: a strip that the browser scrolls and snaps by itself. This adds the
// two buttons and the count. Host chrome only (rule 5).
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
	const showCount = () => {
		count.textContent = `${pictureInView(strip) + 1} / ${pictures()}`;
	};
	/** After the last comes the first again. */
	const step = (by) => {
		const next = (pictureInView(strip) + by + pictures()) % pictures();
		strip.scrollTo({ left: next * strip.clientWidth });
	};
	byId("previews-back").addEventListener("click", () => step(-1));
	byId("previews-next").addEventListener("click", () => step(1));
	strip.addEventListener("scroll", showCount, { passive: true });
	// `error` does not rise from a picture to the strip, but it can be caught on the way down.
	strip.addEventListener(
		"error",
		({ target }) => {
			mainLogger.warning("Host", "the welcome screen's picture {} did not load", target.src);
			target.closest("li").remove();
			byId("previews").hidden = pictures() === 0;
			showCount();
		},
		true,
	);
	showCount();
}
