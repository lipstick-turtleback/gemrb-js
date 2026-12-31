// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: BG2:EE's loading screen, authored from the game's own art (rules 11, 25;
// BG2EE-LOADBAR-1). Not vendored — GemRB's `unhardcoded/bg2ee/guils.chu` is the classic 640×480
// BG2 window, and the game this port targets ships different art under the names it asks for.
/**
 * BG2:EE's loading screen, authored from the game's own art.
 *
 * GemRB's vendored window (`unhardcoded/bg2ee/guils.chu`) draws a progress bar from BAM
 * `COADBAR` with 200 knob steps, and BG2:EE does not ship that name: measured 2026-12-30, its
 * `chitin.key` holds `COADBAR_`, a **single 70 × 61 frame**, not the 200-frame 327 × 35 bar
 * (which is BG1:EE's `COADBAR`). `Progressbar::DrawSelf`'s knob loop therefore had no animation
 * and painted nothing — the loading screen showed its backdrop, the two labels and **no bar** —
 * and every window load logged `Couldn't create animationfactory for knob: COADBAR`.
 *
 * What BG2:EE does ship is the same EE kit IWD:EE has: the `GPROGBAR` backdrop (640 × 480, the
 * skull screen with the black band at rows 369–459), `GTRBPBAR` (341 × 22, the filling bar),
 * `STONEBIG` (the BAM font) and an empty `GUICTRL` slot. This window is those: the vendored
 * backdrop, a **linear** bar of `GTRBPBAR` in the band (control 0 at 150,430 — (640 − 341) / 2
 * across, band bottom), the classic title label (control 1, strref 9888), the hint label
 * (control 2, the id the GUI script's default `loadScreenControls` names) and the empty picture
 * slot (control 3). BG2:EE ships no `GTRBPCAP` end cap either, so the bar is cap-less and
 * `Progressbar::DrawSelf` warns once per control (`Progressbar.cpp:49` dereferences the cap).
 *
 * The window keeps the classic 640 × 480 size, so the loading screen of BG2:EE looks exactly as
 * it did — with a bar that moves. Pinned by `packages/engine/test/bg2ee-load-screen.test.js`.
 */
export const BG2EE_LOAD_SCREEN = Object.freeze({
	b64: "Q0hVSVYxICABAAAAMAAAABQAAAAAAAAAAAAAAIAC4AEBAAQAR1BST0dCQVIAAAAAUAAAADIAAACCAAAAJAAAAKYAAAAkAAAAygAAACAAAAAAAAAAlgCuAVUBFgABAAAAAAAAAAAAR1RSQlBCQVIAAAAAAAAAAAAAAAAAAAAAAAAAAAEAAAAUAHQBWAIUAAYAoCYAAFNUT05FQklHAAAAAP///wAgAAIAAAAUAIwBRAIaAAYAAAAAAFNUT05FQklHAAAAAP///wAgAAMAAACMACIAaAFKAQAAR1VJQ1RSTAAAAAAAAAAAAAAA",
});
