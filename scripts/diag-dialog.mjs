// Diagnose the dialogue flow in a live host: console dialog events, continue button,
// message pane state, and screenshots over time.
//   node scripts/diag-dialog.mjs AR0604 [port=8080]
// SPDX-License-Identifier: GPL-2.0-or-later
import puppeteer from "puppeteer-core";

const AREA = process.argv[2] ?? "AR0604";
const PORT = Number(process.argv[3] ?? 8080);
const URL = `http://127.0.0.1:${PORT}/?game=/game&debug=1&area=${AREA}`;
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
	executablePath: CHROME,
	headless: "new",
	args: ["--no-sandbox", "--window-size=1280,900"],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 900 });
const lines = [];
page.on("console", (m) => {
	const t = m.text();
	if (/dialog|dlg|option|reply|continue|Sayen|MSG/i.test(t)) lines.push(t);
});
page.on("pageerror", (e) => lines.push(`PAGEERROR: ${String(e)}`));
await page.goto(URL, { waitUntil: "domcontentloaded" });
await page
	.waitForFunction("window.__grbBoot && window.__grbView", { timeout: 60000 })
	.catch(() => {});

for (const [i, ms] of [4000, 12000, 20000].entries()) {
	await sleep(ms);
	const state = await page
		.evaluate(() => {
			const eng = window.__grbBoot;
			const gc = eng?.control;
			const hud = window.__grbHud;
			const area = hud?.messageArea;
			const handler = eng?.dialogHandler;
			return {
				inDialog: Boolean(gc?.inDialog?.()),
				dialogFlags: gc?.getDialogueFlags?.(),
				dlg: handler?.dlg?.resRef ?? "-",
				state: handler?.ds?.index ?? "-",
				options: area?.selectOptions?.size ?? 0,
				msgLines: area?.lineCount?.() ?? 0,
				msgHead: (area?.queryText?.() ?? "").slice(0, 100),
				windows: (hud?.msgWin ? 1 : 0) + (window.__grbWindows ?? []).length,
				msgFrame: hud?.msgWin?.frame,
				msgVisible: hud?.msgWin?.isVisible?.(),
				stack: (hud?.manager?.windows ?? []).map(
					(w) => `${w.windowId}:${w.isVisible?.() ? "v" : "h"}`,
				),
				dlgWin: Boolean(hud?.dialogWin),
				dlgVisible: hud?.dialogWin?.isVisible?.(),
				dlgFrame: hud?.dialogWin?.frame,
				areaFrame: hud?.messageArea?.frame,
				spans: hud?.messageArea?.selectOptions?.spans?.length ?? 0,
				contentH: hud?.messageArea?.contentHeight?.(),
				scroll: hud?.messageArea?.scroll?.(),
				contBtn: hud?.dialogWin?.getControl?.(0)?.label ?? null,
				optFrame: hud?.messageArea?.selectOptions?.frame,
				optColors: hud?.messageArea?.colors,
				textColor: hud?.messageArea?.textColor,
				win9Stack: (hud?.manager?.windows ?? []).filter((w) => w.windowId === 9).length,
				actVisible: hud?.actWin?.isVisible?.(),
				screen: hud?.manager?.screen,
			};
		})
		.catch((e) => ({ evalError: String(e) }));
	console.log(`STATE t=${i * 2 + 2}s:`, JSON.stringify(state));
	await page.screenshot({ path: `diag-dialog-${AREA}-${i}.png` });
}

console.log(`CONSOLE (${lines.length} relevant):`);
for (const l of [...new Set(lines)].slice(0, 40)) console.log(`  ${l.slice(0, 180)}`);
await browser.close();
