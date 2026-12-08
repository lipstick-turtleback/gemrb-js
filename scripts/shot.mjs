// SPDX-License-Identifier: GPL-2.0-or-later
// Permanent dev tooling (AGENTS.md rule 16): the screenshot harness for visual CHU/UI
// parity checks. Boots the real browser host (apps/game) against `npm run dev` and writes
// a PNG, capturing console/page errors so a broken boot is visible instead of silent.
// It asserts nothing — parity pins live in the unit suite (rule 8); this is the eye.
// usage: node scripts/shot.mjs <url> <out.png> [waitMs] [evalJs]
import { chromium } from "playwright";

const [url, out, waitMs = "4000", evalJs] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on("console", (m) => console.log(`[console:${m.type()}]`, m.text()));
page.on("pageerror", (e) => console.log("[pageerror]", e.message));
await page.goto(url, { waitUntil: "domcontentloaded" });
try {
	await page.waitForFunction(() => window.__grbBoot, { timeout: 120000 });
} catch {
	console.log("WARN: __grbBoot never appeared");
}
await page.waitForTimeout(Number(waitMs));
if (evalJs) {
	console.log("[eval]", JSON.stringify(await page.evaluate(evalJs)));
	await page.waitForTimeout(700);
}
await page.screenshot({ path: out });
await browser.close();
console.log("wrote", out);
