import puppeteer from "puppeteer-core";

const browser = await puppeteer.launch({
	executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
	headless: "new",
	args: ["--no-sandbox", "--window-size=1280,900"],
});
const page = await browser.newPage();
const log = [];
page.on("console", (m) => {
	if (/dialog|choose|state|reply|no message/i.test(m.text())) log.push(m.text());
});
await page.setViewport({ width: 1280, height: 900 });
await page.goto("http://127.0.0.1:8091/?game=/game&debug=1&area=AR0604", {
	waitUntil: "domcontentloaded",
});
await new Promise((r) => setTimeout(r, 7000));
const before = await page.evaluate(() => ({
	so: window.__grbHud?.msgWin?.getControl?.(1)?.selectOptions?.spans?.length ?? 0,
	selected: window.__grbHud?.msgWin?.getControl?.(1)?.selectOptions?.selected ?? null,
	dialogFlags: window.__grbBoot?.gameControl?.getDialogueFlags?.() ?? null,
}));
const hit = await page.evaluate(() => {
	const ta = window.__grbHud?.msgWin?.getControl?.(1);
	const so = ta?.selectOptions;
	const span = so?.spans?.[2];
	if (!span) return null;
	const win = window.__grbHud?.msgWin;
	return {
		x: win.frame.x + ta.scrollview.frame.x + so.frame.x + span.frame.x + 20,
		y: win.frame.y + ta.scrollview.frame.y + so.frame.y + span.frame.y + 5,
	};
});
if (hit) {
	// Drive the engine queue directly: the host canvas sits inside a taller page
	// viewport, so page-space mouse coords may not map to engine display coords.
	const dispatch = await page.evaluate((p) => {
		const mgr = window.__grbHud?.manager;
		if (!mgr) return { mgr: false };
		const down = mgr.dispatchEvent({ type: 2, pos: { x: p.x, y: p.y } });
		const selNow = window.__grbHud?.msgWin?.getControl?.(1)?.selectOptions?.selected ?? null;
		const up = mgr.dispatchEvent({ type: 1, pos: { x: p.x, y: p.y } });
		const selAfter = window.__grbHud?.msgWin?.getControl?.(1)?.selectOptions?.selected ?? null;
		const ctl = window.__grbHud?.msgWin?.getControl?.(1);
		const supports = ctl?.supportsAction?.(9) ?? null; // ControlAction.CustomAction (Select)
		const keys = ctl?.actions ? [...ctl.actions.keys()] : null;
		const hta = window.__grbBoot?.dialogHandler?.getMessageTextArea?.() ?? null;
		const same = hta === ctl;
		return {
			mgr: true,
			down,
			selNow,
			up,
			selAfter,
			supports,
			keys,
			same,
			tracking: Boolean(mgr.trackingWin),
		};
	}, hit);
	console.log("dispatch:", JSON.stringify(dispatch));
	await new Promise((r) => setTimeout(r, 2500));
}
const after = await page.evaluate(() => ({
	selected: window.__grbHud?.msgWin?.getControl?.(1)?.selectOptions?.selected ?? null,
	dialogFlags: window.__grbBoot?.gameControl?.getDialogueFlags?.() ?? null,
	msgHead: window.__grbHud?.msgWin?.getControl?.(1)?.text?.slice(0, 40) ?? "",
	dlgScript: window.__grbBoot?.dialogHandler?.script ?? null,
	dlgStrRef:
		window.__grbBoot?.dialogHandler?.ds?.StrRef ??
		window.__grbBoot?.dialogHandler?.ds?.strRef ??
		null,
	dlgOptions: window.__grbBoot?.dialogHandler?.ds?.transitionsCount ?? null,
	paneOptions: window.__grbHud?.msgWin?.getControl?.(1)?.selectOptions?.numOpts?.() ?? null,
	scrollCount: window.__grbHud?.msgWin?.getControl?.(1)?.scrollview?.subViews?.length ?? null,
	paneDirty: window.__grbHud?.msgWin?.dirty ?? null,
	taDirty: window.__grbHud?.msgWin?.getControl?.(1)?.dirty ?? null,
	svOpaque: window.__grbHud?.msgWin?.getControl?.(1)?.scrollview?.isOpaque?.() ?? null,
	taRegions: window.__grbHud?.msgWin?.getControl?.(1)?.dirtySuperViewRegions?.()?.length ?? null,
	wins:
		window.__grbHud?.manager?.windows?.map(
			(w) =>
				`${w.scriptingId ?? w.id}:${w.isVisible?.()}@${w.frame.x},${w.frame.y},${w.frame.w},${w.frame.h}`,
		) ?? null,
	aiBtn: (() => {
		const b = window.__grbHud?.partyWin?.getControl?.(6) ?? null;
		if (!b) return null;
		const sz = (s) => (s ? `${s.Frame?.w ?? s.frame?.w}x${s.Frame?.h ?? s.frame?.h}` : "null");
		const af = window.__grbBoot?.gameData?.getFactoryResource?.(
			"GUIBTACT",
			0x3e8 /* IE_BAM_CLASS_ID */,
			true,
		);
		return {
			state: b.state ?? null,
			af: af
				? {
						cycles: af.cycles?.map((c) => `${c.FramesCount}@${c.FirstFrame}`).join(","),
						f46: sz(af.getFrame?.(46, 0)),
					}
				: null,
			unpressed: sz(b.buttonImages?.[0]),
			pressed: sz(b.buttonImages?.[1]),
			selected: sz(b.buttonImages?.[2]),
			disabled: sz(b.buttonImages?.[3]),
		};
	})(),
}));
console.log("before:", JSON.stringify(before));
console.log("hit:", JSON.stringify(hit));
console.log("after:", JSON.stringify(after));
console.log("dialog log tail:", JSON.stringify(log.slice(-8), null, 1));
await page.screenshot({ path: "diag-click-option.png" });
await page.evaluate(() => window.__grbHud?.manager?.markAllDirty?.());
await new Promise((r) => setTimeout(r, 400));
await page.screenshot({ path: "diag-click-option-redraw.png" });
await browser.close();
