/** The pictures of `measure`: the marks, the worst mistakes on made examples, and the real icons to look at. */
// SPDX-License-Identifier: GPL-2.0-or-later
import { iconCells, iconPage, STYLE, safe, VIEWS } from "./labeled-pictures.js";

const { asItIs, without, marked } = VIEWS;

/** The rows of the marks, as `measure` names them. */
const sources = {
	game: "Game artwork",
	local: process.platform === "darwin" ? "Apple Color Emoji" : "Local emoji",
	twitter: "Twitter Twemoji",
	fluent: "Microsoft Fluent",
	noto: "Google Noto Emoji",
	procedural: "Selected drawings",
};
const MARKS = {
	mix: ["Training mix", "held-out sources and fresh drawings"],
	...Object.fromEntries(Object.entries(sources).map(([key, title]) => [key, [title, ""]])),

	all: ["Ordinary items", "benchmark · includes the next four rows"],
	bright: ["– bright things", "easy: the shadow is much darker"],
	dark: ["– dark things", ""],
	"nearly black": ["– nearly black things", "hard: thing and shadow have one color"],
	"without a shadow": ["– without a shadow", "nothing may be taken away"],
};
const COLUMNS = {
	"shadow left": "shadow left",
	"thing lost": "thing lost",
	"nearly perfect": "nearly perfect",
};

/** What the finders are called over the columns. */
const HEADS = { "in the game": "Shipped network", new: "Candidate network" };

/**
 * @param {Map<string, {row: () => object}>} table the marks, by "<row>, <finder>"
 * @param {string[]} finders their names
 */
export function marksPage(table, finders) {
	const rowsOf = (group) => finders.map((finder) => table.get(`${group}, ${finder}`)?.row());
	const heads = finders
		.map((one) => `<th colspan="3" class="first top">${safe(HEADS[one] ?? one)}</th>`)
		.join("");
	const kinds = finders
		.map(() =>
			Object.values(COLUMNS)
				.map(
					(one, i) =>
						`<th class="${i ? "" : "first"}"><small>${one} ${i === 2 ? "↑" : "↓"}</small></th>`,
				)
				.join(""),
		)
		.join("");
	const body = Object.entries(MARKS).map(([group, [title, text]]) => {
		const rows = rowsOf(group);
		if (!rows[0]) return "";
		const cells = rows.flatMap((row) =>
			Object.keys(COLUMNS).map((column, i) => {
				const values = rows.map((one) => Number.parseFloat(one[column]));
				const best = column === "nearly perfect" ? Math.max(...values) : Math.min(...values);
				const isBest = Number.parseFloat(row[column]) === best;
				return `<td class="${i ? "" : "first"}">${isBest ? `<b class="good">${row[column]}</b>` : row[column]}</td>`;
			}),
		);
		return `<tr class="${group === "all" ? "benchmark" : ""}"><td>${title} <small>${rows[0].examples} examples${text && ` · ${text}`}</small></td>${cells.join("")}</tr>`;
	});
	const summary = rowsOf("mix").at(-1);
	const highlights = summary
		? Object.keys(COLUMNS)
				.map((key) => `<div><strong>${summary[key]}</strong> ${key}</div>`)
				.join("")
		: "";
	return `<h1>Shadow detection</h1>
 <p>${safe(HEADS[finders.at(-1)] ?? finders.at(-1))} on the training mix · ${summary?.examples ?? 0} examples</p>
 <div class="summary">${highlights}</div>
 <table><thead><tr><th>Test group</th>${heads}</tr><tr><th>Best values in green</th>${kinds}</tr></thead><tbody>${body.join("")}</tbody></table>
 <p><b>Shadow left ↓</b> measures missed shadow pixels. <b>Thing lost ↓</b> measures object pixels removed by mistake.<br>
 <b>Nearly perfect ↑</b> counts images with at most 1% of visible pixels misclassified. A dash means no pixels to measure.</p>`;
}

/** Which pixels are wrong: shadow that is left, and parts of the thing that are lost. */
export function mistakesOf({ rgba, label }, mask) {
	const [left, lost] = [new Uint8Array(label.length), new Uint8Array(label.length)];
	const count = { left: 0, lost: 0, shadow: 0, thing: 0 };
	for (let i = 0; i < label.length; i++) {
		if (!rgba[i * 4 + 3]) continue;
		count[label[i] ? "shadow" : "thing"]++;
		if (label[i] && !mask?.[i]) count.left += left[i] = 1;
		if (!label[i] && mask?.[i]) count.lost += lost[i] = 1;
	}
	return { left, lost, count };
}

const columns = ["Input", "Target", "Prediction", "Errors"];
const legend =
	"Red marks missed shadow pixels. Blue marks object pixels removed by mistake. Unaltered game items use estimated masks.";
function review(one, i) {
	const { left, lost, count } = mistakesOf(one, one.mask);
	const errors = count.left + count.lost;
	return {
		source: one.source,
		errors,
		icon: { ...one, name: `#${i + 1} · ${sources[one.source]}` },
		note: errors ? `${count.left} missed · ${count.lost} removed` : "Exact match",
		views: [asItIs(), without(one.label), without(one.mask), marked(left, lost)],
	};
}

/** One full block with the same source proportions as the aggregate. Keep correct answers visible. */
export function madePages(examples) {
	const rows = examples.slice(0, 100).map(review);
	const counts = Object.entries(sources)
		.map(([key, title]) => `${rows.filter((row) => row.source === key).length} ${title}`)
		.join(" · ");
	return {
		"1-made-mix": iconPage({
			title: "Training mix · sample of 100",
			text: `${counts}<br>${legend}<br><small>Adapted Twemoji by Twitter (CC BY 4.0) and Fluent Emoji by Microsoft (MIT) · see emoji-credits.txt</small>`,
			rows,
			columns,
		}),
	};
}

/** Local, self-contained gallery. Each filter operates on the full evaluation set. */
export function reviewPage(summary, examples) {
	const cards = examples.map((one, i) => {
		const { source, errors, icon, note, views } = review(one, i);
		return `<figure data-source="${source}" data-errors="${errors}"><figcaption>${safe(icon.name)}<span>${note}</span></figcaption>${iconCells(icon, views)}<div class="labels">${columns.map((c) => `<small>${c}</small>`).join("")}</div></figure>`;
	});
	return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
 <title>Shadow detection · quality report</title><style>${STYLE}
 body{background:#f2f5f8;font-size:16px}
 main{max-width:1450px;margin:auto}
 .benchmark td{border-top:3px solid #9aafbf}
 .scores{overflow:auto}
 nav{position:sticky;top:0;padding:14px 0;display:flex;align-items:center;gap:14px;flex-wrap:wrap;background:#f2f5f8;border-bottom:1px solid #c8d6df}
 select{font:inherit;border:1px solid #adc1cb;padding:7px;border-radius:6px;background:white;color:#15334a}
 output{margin-left:auto;font-weight:600}
 section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,440px),1fr));gap:14px;margin-top:18px}
 figure{min-width:0}
 figcaption{display:flex;justify-content:space-between;font-size:14px;font-weight:650;margin-bottom:8px}
 figcaption span{color:#486075;font-weight:400}
 .cells img{width:calc((100% - 9px)/4);height:auto}
 .labels{display:grid;grid-template-columns:repeat(4,1fr);margin-top:5px}
 .labels small{font-size:13px}
 h2{margin:28px 0 6px}
 @media(max-width:600px){main:has(.summary){padding:12px}.summary{flex-wrap:wrap}.summary div{min-width:110px}}
 </style><main><div class="scores">${summary}</div>
 <h2>Review individual predictions</h2><p>${legend} <a href="emoji-credits.txt">Artwork credits and licenses</a></p>
 <nav><select aria-label="Source" id="source"><option value="">All sources</option>${Object.entries(
		sources,
 )
		.map(([key, title]) => `<option value="${key}">${title}</option>`)
		.join("")}</select>
 <select aria-label="Order" id="order"><option value="sample">Sample order</option><option value="worst">Most wrong pixels first</option></select>
 <label><input id="errors" type="checkbox"> Only mistakes</label><output></output></nav>
 <section>${cards.join("")}</section></main>
 <script>
 const source=document.querySelector("#source"), order=document.querySelector("#order"), mistakes=document.querySelector("#errors");
 const cards=Array.from(document.querySelectorAll("figure"));
 function update(){
 let shown=0;
 for(const [index,card] of cards.entries()){
 const count=Number(card.dataset.errors);
 card.hidden=Boolean((source.value && source.value!==card.dataset.source)||(mistakes.checked && !count));
 card.style.order=order.value==="worst"?-count:index;
 if(!card.hidden) shown++;
 }
 document.querySelector("output").textContent=shown+" of "+cards.length+" examples";
 }
 document.querySelector("nav").addEventListener("change",update);update();
 </script></html>`;
}

/** @param {Record<string, {title: string, text: string, icons: object[]}>} groups as hard-icons.js chooses them */
export function realPages(groups) {
	const pages = Object.entries(groups).map(([file, { title, text, icons }]) => {
		if (!icons.length) return [file, null];
		const rows = icons.map(({ note, ...icon }) => ({
			icon,
			note,
			views: [asItIs(), without(icon.rules), without(icon.mask), marked(icon.mask)],
		}));
		const more = `Nobody marked these shadows, so one has to look. <b class="bad">Red</b> is what the network takes for shadow.`;
		return [
			file,
			iconPage({
				title,
				text: `${text} ${more}`,
				rows,
				columns: ["Input", "Rules", "Network", "Removed"],
			}),
		];
	});
	return Object.fromEntries(pages);
}
