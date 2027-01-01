// SPDX-License-Identifier: GPL-2.0-or-later
// What the scenes of every game are written with (scenes-bg2ee.js, scenes-bg1ee.js).
//
// A scene starts from a prepared save (packages/scenarios; `fight-<number>` is a random fight
// with that number) or, without one, from the main menu. A function in a `run` step works inside the page
// and gets the helpers `g` of stage.js; it sees nothing else of its file.

export const FRAME = [1366, 768];
export const scene = (set) => (id, title, save, steps, more) => ({
	set,
	id,
	title,
	save,
	steps,
	frame: FRAME,
	...more,
});

export const key = (name) => ({ key: name });
export const play = (ms) => ({ play: ms });
/** A control by its text, or by window and number. */
export const click = (win, id) => ({ click: id === undefined ? win : { win, id } });
export const clicks = (...texts) => texts.map((text) => click(text));
export const AWAY = { mouse: [1272, 745] };
/** Let what was asked for appear, with the pointer out of the way. */
export const settle = (ms = 800) => [AWAY, play(ms)];
export const explore = { run: (g) => g.explore() };
/** Look at a point this far from the first member. */
export const look = (x, y) => ({
	run: [(g, [x, y]) => g.center({ x: g.pcs[0].Pos.x + x, y: g.pcs[0].Pos.y + y }), [x, y]],
});
export const act = (member, text) => ({ run: [(g, [i, t]) => g.act(g.pcs[i], t), [member, text]] });
export const store = (name) => [act(0, `StartStore("${name}",Myself)`), play(2500)];
export const select = (member) => ({ run: [(g, i) => g.select(g.pcs[i]), member] });
/** Close together for casting, flight and impact, then what stays; the last one shows what has gone away again. */
// Close together around the impact: the flames of a fireball need only 300 of them to run out.
export const MOMENTS = [400, 900, 1400, 1700, 1850, 2000, 2200, 2500, 3000, 4000, 5500, 7500];

/**
 * The member casts at the nearest enemy, or at themself. One picture would miss the moment, so a cast is a strip, begun
 * halfway between caster and target.
 */
export const cast = (id, title, save, member, text, ...before) => ({
	...scene("gameplay")(id, title, save, [
		...before,
		{ run: [(g, i) => g.pcs[i].clearActions(0), member] }, // or it waits for the last order to end
		explore,
		AWAY,
		{
			run: [
				(g, [i, self]) => {
					const from = g.pcs[i].Pos;
					const to = self ? from : g.nearestFoe(g.pcs[i]).Pos;
					g.center({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 });
				},
				[member, text.includes("Myself")],
			],
		},
		act(member, text),
	]),
	moments: MOMENTS,
});

/** Nobody does anything of their own accord. */
export const STAND_STILL = {
	run: (g) => {
		for (const a of g.area.actors) {
			a.clearActions(0);
			for (let i = 0; i < 8; i++) a.setScript("", i, false);
		}
	},
};

/** A human of the best abilities, bound to no alignment, may take any second class: the page where it is chosen. */
export const DUAL_CLASS = [
	{
		run: (g) => {
			const nature = [
				[231, 1],
				[217, 0x22],
				[201, 1],
				[34, Math.max(3, g.pcs[0].getBase(34))],
			];
			const best = [36, 38, 39, 40, 41, 42].map((stat) => [stat, 18]);
			for (const [stat, value] of [...nature, ...best]) g.pcs[0].setBase(stat, value);
		},
	},
	key("r"),
	play(300),
	click("DUAL-CLASS"),
	play(300),
];
