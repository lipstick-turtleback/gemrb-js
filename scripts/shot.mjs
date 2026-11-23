// Dev-only screenshot harness: boots the real browser host against the dev server
// (no engine pins; throwaway tool for visual iteration on CHU parity).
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
