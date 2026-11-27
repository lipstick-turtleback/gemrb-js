// scratch: dump TextArea scroll geometry (not committed)

import { TextArea, TextAreaFlags } from "./packages/engine/src/core/GUI/TextArea.js";
import { BitOp } from "./packages/engine/src/core/globals.js";
import { Point, Region } from "./packages/engine/src/core/Region.js";

const LH = 10;
const font = {
	LineHeight: LH,
	stringSize(text, metrics) {
		metrics.numChars = Math.min(text.length, Math.max(1, Math.floor(metrics.size.w / 5)));
		return { w: text.length * 5, h: LH };
	},
};

const ta = new TextArea(new Region(0, 0, 100, 40), font);
ta.setFlags(TextAreaFlags.AutoScroll, BitOp.OR);
for (let i = 1; i <= 12; i++) ta.appendText(`line ${i}\n`);

const cv = ta.scrollview.contentView;
console.log("container h:", ta.textContainer.frame.h);
console.log("content view:", cv.frame.x, cv.frame.y, cv.frame.w, cv.frame.h);
console.log("content origin:", cv.frame.origin.x, cv.frame.origin.y);
console.log("lines:", ta.textContainer.lines.map((l) => `${l.y}:${l.start}-${l.end}`).join(" "));
console.log("expected origin.y:", -(ta.textContainer.frame.h - ta.frame.h));
console.log("animated:", ta.scrollview.isAnimated());
// let the animation "finish" through the draw path
const now = ta.scrollview.milliseconds();
ta.scrollview.animation.next(now + 10_000);
console.log("anim current:", ta.scrollview.animation.current);
