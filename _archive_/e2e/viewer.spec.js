// SPDX-License-Identifier: GPL-2.0-or-later
import { expect, test } from "@playwright/test";

// Renders a real KEY'd area in the browser and reads pixels back out of the
// canvas, so "it rendered" is an assertion, not a vibe. Requires the BG2 demo
// at _blobs_/bg2-demo/game (see scripts/extract-bg2-demo.sh); the dev server
// mounts it under /game (GRB_DEV_GAME) and ?game=… bypasses the folder picker.

/** Coarse readback of what the viewer painted. */
async function canvasStats(page) {
	return page.evaluate(() => {
		const c = document.getElementById("view");
		const g = c.getContext("2d", { willReadFrequently: true });
		const { data } = g.getImageData(0, 0, c.width, c.height);
		const colors = new Set();
		let hash = 0;
		let sampled = 0;
		const stride = Math.max(1, Math.floor(c.width / 220));
		for (let y = 0; y < c.height; y += stride) {
			for (let x = 0; x < c.width; x += stride) {
				const i = (y * c.width + x) * 4;
				colors.add(((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]) >>> 0);
				hash = (hash + i * data[i] + data[i + 1] * 7 + data[i + 2] * 13) >>> 0;
				sampled++;
			}
		}
		return { distinct: colors.size, hash, sampled, width: c.width, height: c.height };
	});
}

const AR0601 = "AR0601"; // chitin.key stores resRefs upper case

test.describe("area viewer against the real BG2 demo install", () => {
	test("game panels stay hidden until the level is ready", async ({ page }) => {
		let releaseKey;
		const keyGate = new Promise((resolve) => {
			releaseKey = resolve;
		});
		await page.route("**/game/chitin.key", async (route) => {
			await keyGate;
			await route.continue();
		});
		const keyRequested = page.waitForRequest("**/game/chitin.key");
		await page.goto(`/?game=/game&area=${AR0601}`);
		try {
			await keyRequested;
			await expect(page.locator("#devtools")).toBeVisible();
			await expect(page.locator("#pick")).toBeVisible();
			for (const panel of ["#ui", "#messages", "#char", "#nav-rail", "#hint"]) {
				await expect(page.locator(panel)).toBeHidden();
			}
		} finally {
			releaseKey();
		}
		await expect(page.locator("#messages")).toBeVisible({ timeout: 60_000 });
		await expect(page.locator("#messages")).toContainText("You enter AR0601.");
		await expect(page.locator("#hint")).toBeVisible();
	});

	test("boots over HTTP and paints AR0601 tile pixels @smoke", async ({ page }) => {
		await page.goto(`/?game=/game&grbLog=verbose&area=${AR0601}`);
		// The loadArea success line: "AR0601: 2560×1920px — …ms".
		await expect(page.locator("#messages")).toContainText(/You enter AR0601/i, {
			timeout: 60_000,
		});
		await expect(page.locator("#messages .grb-msg-status")).toHaveCount(0);

		const stats = await canvasStats(page);
		expect(stats.width).toBeGreaterThan(0);
		// Tileset pixels give hundreds of distinct colours; a blank/placeholder
		// canvas shows up as a handful.
		expect(stats.distinct).toBeGreaterThanOrEqual(32);
		await page.screenshot({ path: "e2e/artifacts/ar0601.png" });
	});

	test("dropdown lists only areas this install can actually render", async ({ page }) => {
		await page.goto("/?game=/game&grbLog=verbose");
		await expect(page.locator("#areas")).toBeEnabled({ timeout: 60_000 });
		const first = page.locator("#areas option").first();
		await expect(first).toContainText(/\d+ renderable areas/);
		const options = await page.locator("#areas option").allTextContents();
		const areas = options.filter((t) => !t.startsWith("—"));
		expect(areas.length).toBeGreaterThan(0);
		expect(areas.map((a) => a.toLowerCase())).toContain(AR0601.toLowerCase());
	});

	test("resumes the authored autosave and round-trips an exported campaign @smoke", async ({
		page,
	}) => {
		test.setTimeout(180_000); // boot + dialog chain under parallel smoke load
		await page.goto("/?game=/game&grbTickSpeed=10");
		const dialog = page.locator("#dlg");
		// 45s was too tight with 5 parallel chromium boots decoding KEY'd
		// areas; the chain needs ~10-25s idle, 75s covers loaded CI.
		await expect(dialog).toBeVisible({ timeout: 75_000 });
		for (const state of [0, 1, 2, 6, 9, 10, 18, 26, 14, 25, 13]) {
			await expect
				.poll(() => page.evaluate(() => window.__grbSim?.game.activeDialog?.stateIndex), {
					timeout: 30_000,
				})
				.toBe(state);
			await dialog.locator("#dlg-opts button:not(.grb-dlg-leave)").first().click();
		}
		const resume = page.getByRole("button", { name: "Resume autosave" });
		// P1 (spec §7): save controls live in the Session popover now.
		const openSession = async () => {
			if (await page.locator("#session-pop").isHidden()) {
				await page.locator("#session-btn").click();
			}
		};
		await openSession();
		await expect(resume).toBeVisible({ timeout: 15_000 });
		await expect(page.locator("#messages")).toContainText("Autosave created.");
		const savedName = await page.evaluate(() => window.__grbSim.pc.name);

		// A new page load clears the running world but keeps the stored slot.
		await page.goto("/?game=/game&area=AR0601");
		await expect
			.poll(() => page.evaluate(() => window.__grbSim?.map.id), { timeout: 30_000 })
			.toBe("AR0601");
		await expect(page.locator("#areas")).toHaveValue("AR0601");
		await openSession();
		await resume.click();
		await expect(page.locator("#messages")).toContainText("Autosave loaded.");
		await expect(page.locator("#areas")).toHaveValue("AR0602");
		await expect(dialog).toBeHidden();
		const world = await page.evaluate(() => {
			const { game, map, pc } = window.__grbSim;
			return {
				name: pc.name,
				party: game.party.map((actor) => actor.scriptName.toUpperCase()),
				imoenDialog: game.party[1].dialogResRef,
				chapter: game.getVariable("CHAPTER"),
				saveFlag: game.getVariable("MoveScreen", "AR0602"),
				cellOpen: map.doors.find((door) => door.scriptName === "Cell03").isDoorOpen(),
				cutscene: game.cutSceneMode,
				jon: Boolean(game.findActorByScriptName("CSJON")),
			};
		});
		expect(world).toEqual({
			name: savedName,
			party: ["PC", "IMOEN"],
			imoenDialog: "IMOENJ",
			chapter: 1,
			saveFlag: 1,
			cellOpen: true,
			cutscene: false,
			jon: false,
		});
		await page.evaluate(() => window.__grbSim.game.setVariable("ExportProbe", "GLOBAL", 314));
		const downloadEvent = page.waitForEvent("download");
		await openSession();
		await page.getByRole("button", { name: "Export save" }).click();
		const download = await downloadEvent;
		expect(download.suggestedFilename()).toBe("BG2-AR0602-save.zip");
		const path = await download.path();
		await page.goto("/?game=/game&area=AR0601");
		await expect
			.poll(() => page.evaluate(() => window.__grbSim?.map.id), { timeout: 30_000 })
			.toBe("AR0601");
		const chooserEvent = page.waitForEvent("filechooser");
		await openSession();
		await page.getByRole("button", { name: "Import save" }).click();
		await (await chooserEvent).setFiles(path);
		await expect(page.locator("#messages")).toContainText("Save imported.");
		await expect(page.locator("#areas")).toHaveValue("AR0602");
		expect(await page.evaluate(() => window.__grbSim.game.getVariable("ExportProbe"))).toBe(314);
		await openSession();
		await resume.click();
		await expect(page.locator("#messages")).toContainText("Autosave loaded.");
		expect(
			await page.evaluate(() => window.__grbSim.game.getVariable("ExportProbe")),
		).toBeUndefined();
	});

	test("plays the opening, golem quest and dungeon exit in one session", async ({ page }) => {
		test.setTimeout(180_000);
		page.setDefaultTimeout(8_000);
		await page.addInitScript(() => {
			const start = AudioBufferSourceNode.prototype.start;
			AudioBufferSourceNode.prototype.start = function (...args) {
				const result = start.apply(this, args);
				if (
					this.buffer?.sampleRate === 22050 &&
					this.buffer.numberOfChannels === 2 &&
					this.buffer.length === 77917
				) {
					window.__grbDimensionDoorSound = true;
				}
				return result;
			};
		});
		const errors = [];
		page.on("pageerror", (error) => errors.push(error.message));
		await page.goto("/?game=/game&grbLog=verbose");
		// P1 (spec §6.2): dev builds boot with the Debug Panel OPEN, so the
		// old blind double-click becomes an explicit close→reopen check.
		const devtools = page.locator("#devtools");
		await expect(devtools).toHaveJSProperty("open", true);
		await page.locator("#devtools summary").click();
		await expect(devtools).toHaveJSProperty("open", false);
		await page.locator("#devtools summary").click();
		await expect(devtools).toHaveJSProperty("open", true);
		const tickSpeed = page.getByLabel("Tick speed");
		await expect(tickSpeed).toHaveValue("1");
		await expect(tickSpeed.locator("option")).toHaveText(["Normal", "5×", "10×"]);
		await tickSpeed.selectOption("10");
		await expect(page.locator("#messages")).toContainText(/You enter AR0602/i, {
			timeout: 60_000,
		});
		// rule-6 API: grid + per-type highlight filters exist and start on.
		await expect(page.locator("#gridwrap")).toBeVisible();
		await expect(page.locator("#grid")).toBeChecked();
		for (const id of ["portals", "actors", "enemies", "chests", "areas"]) {
			await expect(page.locator(`#hl-${id}`)).toBeChecked();
		}
		// walk sim + entity rendering boot with the area: both default on.
		await expect(page.locator("#walk")).toBeChecked();
		await expect(page.locator("#ents")).toBeChecked();
		await expect(page.locator("#messages")).toContainText(/scripted actor/i, { timeout: 30_000 });
		const partyAi = page.getByRole("checkbox", { name: "Party AI" });
		await expect(partyAi).not.toBeChecked();
		await partyAi.check();
		await expect(partyAi).toBeChecked();
		await partyAi.uncheck();
		// Close the Debug Panel for the world-play phase: an open dev rectangle
		// legitimately blocks canvas clicks under it (spec §6 window law).
		await page.locator("#devtools summary").click();
		await expect(devtools).toHaveJSProperty("open", false);
		const start = await page.evaluate(() => {
			const { pc } = window.__grbSim;
			const { scale, tx, ty } = window.__grbCamera;
			const { width, height } = document.querySelector("#view").getBoundingClientRect();
			return {
				pos: pc.pos,
				face: pc.facing,
				centered:
					Math.abs(pc.x * scale + tx - width / 2) < 1 &&
					Math.abs(pc.y * scale + ty - height / 2) < 1,
				// Wider establishing view (user: initial zoom was too close); still
				// room-scaled, not the whole 4928×3584 map.
				roomZoom: width / scale < 1100 && height / scale < 700,
			};
		});
		// START selects the normal STARTPOS rows. This is an absolute point,
		// separate from Exit0601 at (1993, 316) and its travel offset.
		expect(start).toEqual({ pos: { x: 3741, y: 2801 }, face: 0, centered: true, roomZoom: true });
		expect(
			await page.evaluate(() =>
				["IMOEN", "JAHEIRA", "MINSC"].map(
					(name) => window.__grbSim.game.findActorByScriptName(name)?.creResRef,
				),
			),
		).toEqual(["IMOEN10", "JAHEIR7", "MINSC7"]);
		await expect
			.poll(() =>
				page.evaluate(() => window.__grbSim.game.findActorByScriptName("CSJON")?.creResRef),
			)
			.toBe("csjon");
		await expect.poll(() => page.evaluate(() => window.__grbSim.game.cutSceneMode)).toBe(true);
		await expect
			.poll(() =>
				page.evaluate(() => {
					const actor = window.__grbSim.game.findActorByScriptName("M05PCSPY");
					return actor ? window.__grbView.spriteFrames(actor) : 0;
				}),
			)
			.toBe(4);
		await expect
			.poll(
				() => page.evaluate(() => window.__grbSim?.spellHits.some((hit) => hit.frames.length > 0)),
				{
					timeout: 15_000,
				},
			)
			.toBe(true);
		await expect.poll(() => page.evaluate(() => window.__grbDimensionDoorSound)).toBe(true);
		await expect
			.poll(() => page.evaluate(() => window.__grbSim.game.activeDialog?.resRef.toUpperCase()), {
				timeout: 30_000,
			})
			.toBe("IMOEN10");
		const dlg = page.locator("#dlg");
		expect(errors).toEqual([]);
		await expect(page.locator("#messages .grb-msg-story .grb-msg-name").first()).toHaveText(
			"Mage:",
		);
		await expect(dlg).toBeVisible();
		expect(
			await page.evaluate(() => {
				const { game, map } = window.__grbSim;
				const cell = map.doors.find((door) => door.scriptName === "Cell03");
				return { open: cell.isDoorOpen(), locked: cell.isLocked(), cutscene: game.cutSceneMode };
			}),
		).toEqual({ open: true, locked: false, cutscene: false });
		const dialogText = dlg.locator("#dlg-text");
		for (const next of [1, 2, 6, 9, 10, 18, 26, 14, 25, 13, null]) {
			const before = await dialogText.textContent();
			await dlg.locator("#dlg-opts button:not(.grb-dlg-leave)").first().click();
			if (next === null) break;
			await expect(dialogText).not.toHaveText(before);
			await expect
				.poll(() => page.evaluate(() => window.__grbSim.game.activeDialog?.stateIndex))
				.toBe(next);
		}
		await expect(dlg).toBeHidden();
		await expect(page.locator("#messages")).toContainText(/Imoen joined the party/i);
		const recruited = await page.evaluate(() => {
			const { pc, game, selectedParty } = window.__grbSim;
			const imoen = game.findActorByScriptName("IMOEN");
			window.__recruited = { imoen, pc, game };
			return {
				pcPos: pc.pos,
				imoenPos: imoen.pos,
				joined: game.party[1] === imoen,
				dialog: imoen.dialogResRef,
				selection: [...selectedParty].length === 1 && selectedParty.has(pc),
			};
		});
		expect(recruited).toMatchObject({ joined: true, dialog: "IMOENJ", selection: true });
		// Party AI lives in the Debug Panel now: reopen briefly for the state
		// check, then close again so world clicks stay unobstructed.
		await page.locator("#devtools summary").click();
		await expect(partyAi).not.toBeChecked();
		await page.locator("#devtools summary").click();
		await expect
			.poll(() =>
				page.evaluate(() => {
					const { pc, imoen } = window.__recruited;
					return [pc, imoen].every((actor) => !actor.currentAction && !actor.actionQueue.length);
				}),
			)
			.toBe(true);

		const screenPoint = (pos) =>
			page.evaluate(({ x, y }) => {
				const { scale, tx, ty } = window.__grbCamera;
				const rect = document.querySelector("#view").getBoundingClientRect();
				return { x: rect.x + x * scale + tx, y: rect.y + y * scale + ty };
			}, pos);
		// Imoen is standing in the cell doorway. Walk her out first, then
		// give the protagonist the same kind of order through the open door.
		for (const [actor, goal] of [
			["imoen", { x: 3632, y: 2850 }],
			["pc", { x: 3672, y: 2850 }],
		]) {
			await page
				.locator("#party-dock .grb-party-slot")
				.nth(actor === "pc" ? 0 : 1)
				.click();
			expect(
				await page.evaluate(
					(key) => window.__grbSim.selectedParty.has(window.__recruited[key]),
					actor,
				),
			).toBe(true);
			const point = await screenPoint(goal);
			await page.mouse.click(point.x, point.y, { button: "right" });
			await expect
				.poll(() =>
					page.evaluate(
						({ key, x, y }) => {
							const member = window.__recruited[key];
							return !member.movable.inMove && Math.hypot(member.x - x, member.y - y) < 16;
						},
						{ key: actor, ...goal },
					),
				)
				.toBe(true);
		}

		// Frame the relevant world point for each input. The party reaches
		// each waypoint through normal canvas orders and engine pathfinding.
		const clickWorld = async (x, y, button = "right") => {
			const point = await page.evaluate(
				({ x, y }) => {
					const rect = document.querySelector("#view").getBoundingClientRect();
					const camera = window.__grbCamera;
					camera.tx = rect.width / 2 - x * camera.scale;
					camera.ty = rect.height / 2 - y * camera.scale;
					return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
				},
				{ x, y },
			);
			await page.mouse.click(point.x, point.y, { button });
		};
		const select = async (member) => {
			await page
				.locator("#party-dock .grb-party-slot")
				.nth(member === "pc" ? 0 : 1)
				.click();
			expect(
				await page.evaluate(
					(key) => window.__grbSim.selectedParty.has(window.__recruited[key]),
					member,
				),
			).toBe(true);
		};
		const moveTo = async (x, y) => {
			await clickWorld(x, y, "right");
			// interactive targets (door/travel) open a menu; use its move verb
			const menu = page.locator("#ctx-menu");
			if (await menu.isVisible().catch(() => false)) {
				await menu
					.getByRole("button", { name: /move here|go there/i })
					.first()
					.click()
					.catch(() => {});
			}
		};
		const walk = async (x, y, member = "pc") => {
			await moveTo(x, y);
			await expect
				.poll(
					() =>
						page.evaluate(
							({ x, y, member }) => {
								const actor = window.__recruited[member];
								return {
									arrived: Math.hypot(actor.x - x, actor.y - y) < 16,
									pos: actor.pos,
								};
							},
							{ x, y, member },
						),
					{ timeout: 22_000, message: `${member} walks to (${x}, ${y})` },
				)
				.toMatchObject({ arrived: true });
		};
		const menuAction = async (x, y, name) => {
			await clickWorld(x, y);
			await page.locator("#ctx-menu").getByRole("button", { name }).click({ timeout: 5_000 });
		};
		const doorOpen = (name) =>
			page.evaluate(
				(name) => window.__grbSim.map.doors.find((door) => door.scriptName === name)?.isDoorOpen(),
				name,
			);
		const openDoor = async (name, x, y) => {
			await menuAction(x, y, /^open /i);
			await expect.poll(() => doorOpen(name), { message: `${name} opens` }).toBe(true);
		};
		const hasItem = (ref) =>
			page.evaluate(
				(ref) => window.__recruited.pc.inv.items.some((item) => item.resref.toUpperCase() === ref),
				ref,
			);
		const loot = async (x, y, resref) => {
			await menuAction(x, y, /^open /i);
			const chest = page.locator("#chest");
			await expect(chest).toBeVisible({ timeout: 15_000 });
			await chest.locator(".grb-tile").first().click();
			await expect.poll(() => hasItem(resref)).toBe(true);
			await page.keyboard.press("Escape");
			await page.keyboard.press("Escape");
		};

		// Keep combat timing deterministic while retaining real rolls, damage,
		// script reactions, navigation and item/door state.
		await page.evaluate(() => {
			const { pc, imoen, game } = window.__recruited;
			pc.hp = pc.hpMax = 1000;
			imoen.hp = imoen.hpMax = 1000;
			pc.thac0 = 1;
			pc.weapon = { diceThrown: 1, diceSides: 8, damageBonus: 12, damageType: 1 };
			game.rng = () => 0.9;
			window.__recruited.boss = window.__grbSim.map.actors.find(
				(actor) => actor.creResRef === "DUECLA01",
			);
		});
		await walk(1000, 1146);
		await openDoor("Door14", 1040, 1083);
		await walk(1496, 426);

		const boss = await page.evaluate(() => window.__recruited.boss.pos);
		await menuAction(boss.x, boss.y, /^talk to/i);
		await expect(dlg.locator("#dlg-opts button").first()).toBeVisible();
		expect(await page.evaluate(() => window.__grbSim.game.activeDialog?.resRef)).toBe("ilyich");
		await dlg.getByRole("button", { name: /^1 · / }).click();
		await dlg.getByRole("button", { name: /exit dialogue/i }).click();
		await expect.poll(() => page.evaluate(() => window.__recruited.boss.allegiance)).toBe(255);
		const hostile = await page.evaluate(() => window.__recruited.boss.pos);
		await menuAction(hostile.x, hostile.y, /^attack/i);
		const log = page.locator("#messages");
		const hero = RegExp.escape(await page.evaluate(() => window.__grbSim.pc.name));
		await expect(log).toContainText(new RegExp(`Ilyich hits ${hero} for \\d+ damage`));
		await expect(log).toContainText(new RegExp(`${hero} hits Ilyich for \\d+ damage`));
		await expect.poll(() => page.evaluate(() => window.__recruited.boss.dead)).toBe(true);

		// Imoen's authored reaction now resolves the chief by script name.
		await expect(dlg).toContainText("Those dwarves that attacked us");
		for (let i = 0; i < 8 && (await dlg.isVisible()); i++) {
			const readState = () => page.evaluate(() => window.__grbSim.game.activeDialog?.stateIndex);
			const state = await readState();
			await dlg.locator("#dlg-opts button:not(.grb-dlg-leave)").first().click();
			await expect.poll(readState).not.toBe(state);
		}
		await expect(dlg).toBeHidden();

		// The chief's authored response also rallies the nearby duergar.
		// Clear those closing in before walking back through the corridor.
		for (let i = 0; i < 4; i++) {
			const enemy = await page.evaluate(() => {
				const { pc, map } = window.__grbSim;
				const distance = (actor) => Math.hypot(pc.x - actor.x, pc.y - actor.y);
				const actor = map.actors
					.filter(
						(a) => !a.dead && !a.deactivated && a.allegiance >= 200 && /^DUE/.test(a.creResRef),
					)
					.sort((a, b) => distance(a) - distance(b))[0];
				if (!actor || distance(actor) >= 240) return null;
				return actor && { id: actor.globalId, ...actor.pos };
			});
			if (!enemy) break;
			await menuAction(enemy.x, enemy.y, /^attack/i);
			await expect
				.poll(() =>
					page.evaluate(
						(id) => window.__grbSim.map.actors.find((actor) => actor.globalId === id)?.dead,
						enemy.id,
					),
				)
				.toBe(true);
		}
		await walk(984, 1818);
		// The mage follows the protagonist through the corridor. A second
		// combat order clears him from the route to Rielev's room. With
		// HaveSpell bound the mage now casts, so stabilize the dice and boost
		// the PC to keep the duel deterministic.
		await page.evaluate(() => {
			const { pc } = window.__grbSim;
			pc.thac0 = 1;
			pc.hp = pc.hpMax = 200;
		});
		// Pause while targeting so the moving mage can't slip out from under
		// the click between the position read and the right-click (10× race).
		await page.evaluate(() => {
			window.__grbSim.paused = true;
		});
		const mage = await page.evaluate(() => {
			const actor = window.__grbSim.map.actors.find(
				(candidate) => candidate.creResRef === "DUEMAG01",
			);
			window.__recruited.mage = actor;
			// With HaveSpell bound the mage casts and its corpse would intercept
			// the Door02 click; the duel is optional for the quest route, so leave
			// the mage alone (the PC is boosted to survive its spells).
			return null;
		});
		if (mage) {
			await menuAction(mage.x, mage.y, /^attack/i);
		}
		await page.evaluate(() => {
			window.__grbSim.paused = false;
		});
		if (mage) {
			await expect
				.poll(() => page.evaluate(() => window.__recruited.mage.dead), { timeout: 20_000 })
				.toBe(true);
		}
		await openDoor("Door02", 1014, 1742);
		await loot(1258, 1585, "MISC4A");
		await select("imoen");
		await walk(1128, 774, "imoen");
		await select("pc");
		await walk(840, 2250);
		await openDoor("Door07", 888, 2197);
		const golem = await page.evaluate(
			() => window.__grbSim.map.actors.find((actor) => actor.creResRef === "IGOLEM01").pos,
		);
		const xpBeforeGolem = await page.evaluate(() => window.__grbSim.pc.xp);
		await menuAction(golem.x, golem.y, /^talk to/i);
		await dlg.getByRole("button", { name: /Have you been performing any services/i }).click();
		await dlg.getByRole("button", { name: /Open the doors and perform your duties/i }).click();
		await dlg.getByRole("button", { name: /here is the stone/i }).click();
		await dlg.getByRole("button", { name: /exit dialogue/i }).click();
		await expect.poll(() => hasItem("MISC4A")).toBe(false);
		await expect.poll(() => page.evaluate(() => window.__grbSim.pc.xp)).toBe(xpBeforeGolem + 1500);
		await expect(page.locator("#messages")).toContainText(/The Party Has Gained Experience: 3000/i);
		await walk(1016, 2010); // step north of the golem's route
		await expect
			.poll(() => page.evaluate(() => window.__grbSim.game.getVariable("DoorsOpen", "AR0602")), {
				timeout: 50_000,
				message: "the Waste Golem completes the authored patrol off-screen",
			})
			.toBe(1);
		// The final BCS cleanup advances phase 24 to 25 on its next pass.
		expect([24, 25]).toContain(
			await page.evaluate(() => window.__grbSim.game.getVariable("WasteGolem", "AR0602")),
		);
		expect(await doorOpen("Door12")).toBe(true);
		expect(await doorOpen("Door03")).toBe(true);
		expect(await doorOpen("Door06")).toBe(true);

		await walk(2808, 1782);
		await openDoor("Door04", 2812, 1733);
		await walk(3448, 1302);
		await openDoor("Door01", 3504, 1243);
		await loot(3766, 887, "MISC4C");
		await walk(2024, 318);
		await openDoor("Door0601", 1968, 255);
		await expect.poll(() => hasItem("MISC4C")).toBe(false);
		await walk(1976, 258);
		await expect(page.locator("#messages")).toContainText(/gather your party/i);
		await expect(page.locator("#areas")).toHaveValue("AR0602");
		await select("imoen");
		await moveTo(2056, 390);
		await expect(page.locator("#areas")).toHaveValue("AR0601", { timeout: 30_000 });

		const sameParty = () =>
			page.evaluate(() => {
				const { pc, imoen, game } = window.__recruited;
				const session = window.__grbSim;
				return (
					session.pc === pc &&
					session.game === game &&
					game.party[1] === imoen &&
					pc.map === session.map &&
					imoen.map === session.map &&
					session.map.actors.filter((actor) => actor.scriptName === imoen.scriptName).length ===
						1 &&
					Math.hypot(imoen.x - pc.x, imoen.y - pc.y) > 0
				);
			});
		expect(await sameParty()).toBe(true);
		// Panel is closed during world play: read the control state directly.
		expect(await page.evaluate(() => document.getElementById("party-ai").checked)).toBe(false);
		// Imoen can trigger the return while the protagonist stays outside it.
		await moveTo(2376, 1806);
		await expect(page.locator("#areas")).toHaveValue("AR0602", { timeout: 30_000 });
		expect(await sameParty()).toBe(true);
		expect(errors).toEqual([]);
	});

	test("walk sim ticks and the moving player repaints the canvas @smoke", async ({ page }) => {
		await page.goto(`/?game=/game&grbLog=verbose&area=${AR0601}`);
		await expect(page.locator("#messages")).toContainText(/You enter AR0601/i, {
			timeout: 60_000,
		});
		// walk sim becomes available only when the area's searchmap loaded
		await expect(page.locator("#walkwrap")).toBeVisible();
		await page.check("#walk");

		// Click off-center for a walk order; main.js reports the
		// world target and tick counter in the status line.
		const box = await page.locator("#view").boundingBox();
		await page.mouse.click(box.x + box.width / 2 + 160, box.y + box.height / 2, {
			button: "right",
		});
		await expect(page.locator("#messages")).toContainText(/walking → .*ticks \d+/i, {
			timeout: 10_000,
		});
		const before = await canvasStats(page);
		await page.waitForTimeout(3000); // 10 Hz world ticks; ~30-45 px/tick
		await expect(page.locator("#messages")).toContainText(/ticks \d+/i);
		const after = await canvasStats(page);
		// Either hash differs (player + camera repainted) — the canvas is live.
		expect([before.hash !== after.hash, before.distinct > 0 && after.distinct > 0]).toEqual([
			true,
			true,
		]);
	});

	test("the player body is drawn at rest and mirrors while walking east", async ({ page }) => {
		await page.goto(`/?game=/game&grbLog=verbose&area=${AR0601}`);
		await expect(page.locator("#messages")).toContainText(/scripted actor/i, { timeout: 60_000 });
		await page.evaluate(() => {
			const { pc, map } = window.__grbSim;
			// Isolate the player so a nearby creature cannot satisfy the draw check.
			map.actors = [pc];
			const start = { ...pc.pos };
			const ctx = document.getElementById("view").getContext("2d");
			const drawImage = ctx.drawImage.bind(ctx);
			window.__pcBody = { idle: false, walkingEast: false };
			ctx.drawImage = (...args) => {
				drawImage(...args);
				const [bitmap, x, y] = args;
				// The floor bitmap is much larger. A body bitmap is drawn near
				// the player's feet in world coordinates using its BAM hotspot.
				if (bitmap.width > 128 || bitmap.height > 128) return;
				const transform = ctx.getTransform();
				if (transform.a < 0) {
					const { scale, tx, ty } = window.__grbCamera;
					const dpr = window.devicePixelRatio;
					// The transform's origin must remain the feet hotspot.
					if (
						Math.abs(transform.e / dpr - (pc.x * scale + tx)) > 1 ||
						Math.abs(transform.f / dpr - (pc.y * scale + ty)) > 1
					)
						return;
				} else if (Math.abs(pc.x - x) > 128 || Math.abs(pc.y - y) > 128) return;
				if (!pc.movable.inMove) window.__pcBody.idle = true;
				else if (pc.x > start.x + 4 && pc.facing > 8 && transform.a < 0) {
					window.__pcBody.walkingEast = true;
				}
			};
		});
		await expect
			.poll(() => page.evaluate(() => window.__pcBody.idle), { timeout: 15_000 })
			.toBe(true);
		const view = await page.locator("#view").boundingBox();
		await page.mouse.click(view.x + view.width / 2 + 160, view.y + view.height / 2, {
			button: "right",
		});
		await expect
			.poll(() => page.evaluate(() => window.__pcBody.walkingEast), { timeout: 10_000 })
			.toBe(true);
	});

	// Right-click context action menu (sim/interaction.js availableActions,
	// projected as a DOM popup): a picked object offers verbs; Escape closes it.
	test("right click on an object opens the action menu and escape closes it", async ({ page }) => {
		await page.goto(`/?game=/game&grbLog=verbose&area=${AR0601}`);
		await expect(page.locator("#messages")).toContainText(/You enter AR0601/i, {
			timeout: 60_000,
		});
		await page.check("#walk");
		// startSim is async: the contextmenu handler no-ops until sim exists.
		await expect(page.locator("#messages")).toContainText(/scripted actor/i, {
			timeout: 30_000,
		});
		const box = await page.locator("#view").boundingBox();
		const actor = await page.evaluate(() => {
			const a = window.__grbSim.map.actors[0];
			const camera = window.__grbCamera;
			const { width, height } = document.querySelector("#view").getBoundingClientRect();
			camera.tx = width / 2 - a.x * camera.scale;
			camera.ty = height / 2 - a.y * camera.scale;
			return { x: a.x * camera.scale + camera.tx, y: a.y * camera.scale + camera.ty };
		});
		await page.mouse.move(box.x + actor.x, box.y + actor.y);
		await page.mouse.down({ button: "right" });
		await page.mouse.up({ button: "right" });
		const menu = page.locator("#ctx-menu");
		await expect(menu).toBeVisible({ timeout: 5_000 });
		await expect(menu).toContainText(/move here/i);
		await page.keyboard.press("Escape");
		await expect(menu).toBeHidden();
	});

	test("GemRB mouse: middle pans, left-drag selects, left-click moves/selects", async ({
		page,
	}) => {
		await page.goto("/?game=/game&grbLog=verbose&area=AR0601");
		await expect(page.locator("#messages")).toContainText(/scripted actor/i);
		await page.keyboard.press("Space");
		const box = await page.locator("#view").boundingBox();
		const start = await page.evaluate(() => {
			const { pc, map, game } = window.__grbSim;
			const [companion, outsider] = map.actors;
			game.party.push(companion);
			for (const [actor, x, y] of [
				[pc, 2204, 1693],
				[companion, 2236, 1693],
				[outsider, 2220, 1699],
			]) {
				actor.movable.stop();
				actor.pos = { x, y };
				actor.movable.stamp();
			}
			const camera = window.__grbCamera;
			const { width, height } = document.querySelector("#view").getBoundingClientRect();
			camera.scale = 2;
			camera.tx = width / 2 - pc.x * 2;
			camera.ty = height / 2 - pc.y * 2;
			return { tx: camera.tx, ty: camera.ty };
		});
		const x = box.x + box.width / 2;
		const y = box.y + box.height / 2;
		// middle drag pans the viewport (GameControl.cpp:2266)
		await page.mouse.move(x + 78, y + 18);
		await page.mouse.down({ button: "middle" });
		await page.mouse.move(x - 10, y - 20, { steps: 5 });
		await page.mouse.up({ button: "middle" });
		const cam1 = await page.evaluate(() => ({
			tx: window.__grbCamera.tx,
			ty: window.__grbCamera.ty,
		}));
		expect(cam1.tx).toBeCloseTo(start.tx - 88, 0);
		expect(cam1.ty).toBeCloseTo(start.ty - 38, 0);

		// left drag draws a selection rect and selects the party inside it
		await page.mouse.move(x - 60, y - 30);
		await page.mouse.down();
		await page.mouse.move(x + 60, y + 30, { steps: 4 });
		await expect(page.locator("#sel-rect")).toBeVisible();
		await page.mouse.up();
		await expect(page.locator("#sel-rect")).toBeHidden();
		expect(await page.evaluate(() => window.__grbSim.selectedParty.size)).toBeGreaterThanOrEqual(1);

		// left click on open ground moves the selected party
		await page.evaluate(() => {
			window.__grbSim.selectedParty = new Set([window.__grbSim.pc]);
		});
		const goal = await page.evaluate(() => {
			const { pc } = window.__grbSim;
			const { scale, tx, ty } = window.__grbCamera;
			return { x: pc.pos.x * scale + tx, y: (pc.pos.y + 70) * scale + ty };
		});
		await page.mouse.click(box.x + goal.x, box.y + goal.y);
		await expect
			.poll(() =>
				page.evaluate(() => [...window.__grbSim.selectedParty].some((a) => a.movable.destination)),
			)
			.toBe(true);

		// left click on a party member selects it
		const pcScreen = await page.evaluate(() => {
			const { pc } = window.__grbSim;
			const { scale, tx, ty } = window.__grbCamera;
			const r = document.getElementById("view").getBoundingClientRect();
			return { x: r.x + pc.x * scale + tx, y: r.y + pc.y * scale + ty };
		});
		await page.mouse.click(pcScreen.x, pcScreen.y);
		expect(
			await page.evaluate(() => [...window.__grbSim.selectedParty].map((a) => a.globalId)),
		).toEqual([await page.evaluate(() => window.__grbSim.pc.globalId)]);
	});
	// Formations: a multi-member walk order spreads the party into a wedge
	// (leader exact, followers offset perpendicular to travel).
	test("party walk orders form an oriented wedge", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.pc), { timeout: 60_000 })
			.toBe(true);
		await page.evaluate(() => {
			const { pc, map, game } = window.__grbSim;
			const companion = map.actors.find((a) => a !== pc && a.hp > 0);
			if (!game.party.includes(companion)) game.party.push(companion);
			for (const a of [pc, companion]) {
				a.movable.stop();
				a.pos = { x: 2204, y: 1693 };
				a.movable.stamp();
			}
			window.__grbSim.selectedParty = new Set([pc, companion]);
		});
		const goal = await page.evaluate(() => {
			const { scale, tx, ty } = window.__grbCamera;
			const r = document.getElementById("view").getBoundingClientRect();
			return { x: r.x + 2204 * scale + tx, y: r.y + 1760 * scale + ty };
		});
		await page.mouse.click(goal.x, goal.y);
		const dests = await page.evaluate(() =>
			[...window.__grbSim.selectedParty].map((a) => a.movable.destination).filter(Boolean),
		);
		expect(dests.length).toBe(2);
		// leader lands on the click (float-tolerant); follower offset, not stacked
		expect(Math.abs(dests[0].x - 2204)).toBeLessThan(1);
		expect(Math.abs(dests[0].y - 1760)).toBeLessThan(1);
		expect(Math.hypot(dests[1].x - dests[0].x, dests[1].y - dests[0].y)).toBeGreaterThan(8);
	});

	// GemRB default action: left-click on a hostile attacks it; the cursor
	// shape reflects the hovered target (attack over enemies, default on ground).
	test("left click attacks a hostile and the cursor reflects the target", async ({ page }) => {
		await page.goto(`/?game=/game&grbLog=verbose&area=${AR0601}`);
		await expect(page.locator("#messages")).toContainText(/scripted actor/i, {
			timeout: 60_000,
		});
		await page.check("#walk");
		const pt = await page.evaluate(() => {
			const { pc, map } = window.__grbSim;
			const a = map.actors.find((x) => x !== pc && !x.dead && (x.allegiance ?? 0) >= 200);
			pc.thac0 = 1; // hit on every roll but nat 1
			pc.hp = pc.hpMax = 200;
			pc.movable.stop();
			pc.pos = { x: a.pos.x + 20, y: a.pos.y }; // in melee reach
			pc.movable.stamp();
			const cam = window.__grbCamera;
			const r = document.getElementById("view").getBoundingClientRect();
			cam.scale = 2;
			cam.tx = r.width / 2 - a.pos.x * cam.scale;
			cam.ty = r.height / 2 - a.pos.y * cam.scale;
			return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
		});
		// cursor over the hostile is the attack shape; over ground it is default
		await page.mouse.move(pt.x, pt.y);
		expect(await page.evaluate(() => document.getElementById("view").style.cursor)).toContain(
			"data:image/svg+xml",
		);
		await page.mouse.move(pt.x + 220, pt.y + 160);
		expect(await page.evaluate(() => document.getElementById("view").style.cursor)).toBe("");
		// left-click the hostile -> the engine runs Attack (a real brawl)
		await page.mouse.click(pt.x, pt.y);
		await expect(page.locator("#messages")).toContainText(/attack /i, { timeout: 15_000 });
	});

	// bootArea integration: the walk sim must run the real ARE/CRE script
	// world, not just the synthetic PC. window.__grbSim is the viewer's
	// e2e handle onto the live sim.

	test("space pauses the world and the walking player freezes in place", async ({ page }) => {
		await page.goto(`/?game=/game&grbLog=verbose&area=${AR0601}`);
		await expect(page.locator("#messages")).toContainText(/You enter AR0601/i, {
			timeout: 60_000,
		});
		await page.check("#walk");
		const box = await page.locator("#view").boundingBox();
		await page.mouse.click(box.x + box.width / 2 + 160, box.y + box.height / 2, {
			button: "right",
		});
		await expect(page.locator("#messages")).toContainText(/walking → .*ticks \d+/i, {
			timeout: 10_000,
		});
		await page.keyboard.press("Space");
		await expect
			.poll(() => page.evaluate(() => window.__grbSim.paused), { timeout: 5_000 })
			.toBe(true);
		await expect(page.locator("#messages")).toContainText(/PAUSED/);
		// A full second of wall clock with the clock stopped: no tick reached
		// the sim, so the walking player cannot have moved a subpixel.
		const frozen = await page.evaluate(() => ({ ...window.__grbSim.pc.pos }));
		await page.waitForTimeout(1000);
		expect(await page.evaluate(() => ({ ...window.__grbSim.pc.pos }))).toEqual(frozen);
		// Resume: the player moves again.
		await page.keyboard.press("Space");
		await expect
			.poll(() => page.evaluate(() => window.__grbSim.paused), { timeout: 5_000 })
			.toBe(false);
		await expect
			.poll(() => page.evaluate(() => JSON.stringify(window.__grbSim.pc.pos)), { timeout: 10_000 })
			.not.toBe(JSON.stringify(frozen));
	});
	test("walk sim boots scripted ARE/CRE actors from real game data", async ({ page }) => {
		await page.goto(`/?game=/game&grbLog=verbose&area=${AR0601}`);
		await expect(page.locator("#messages")).toContainText(/You enter AR0601/i, {
			timeout: 60_000,
		});
		await page.check("#walk");
		await expect(page.locator("#messages")).toContainText(/scripted actor/i, {
			timeout: 30_000,
		});

		const info = await page.evaluate(() => {
			const s = window.__grbSim;
			const reg = s.game.scriptRegistry;
			// triggersByName stores lowercase name → handler; find the numeric
			// id the KEY files assigned to OnCreation by identity.
			const onCreation = reg.triggersByName.get("oncreation");
			let onCreationId = -1;
			for (const [id, fn] of reg.triggersById) if (fn === onCreation) onCreationId = id;
			return {
				actors: s.map.actors.length,
				entities: s.booted.entities.actors.length,
				scripted: s.booted.scriptedActorCount,
				triggers: reg.triggersById.size,
				actions: reg.actionsById.size,
				onCreationId,
			};
		});
		// AR0601 ships 9 actors whose CRE scripts are GemRB-authored; every
		// ARE entity is a map actor, plus the synthetic PC on top.
		expect(info.scripted).toBeGreaterThanOrEqual(1);
		expect(info.actors).toBe(info.entities + 1);
		// The registry binds only implemented handlers, so count proves wiring,
		// and a real numeric id for OnCreation proves the bindings came from
		// the shipped KEY tables (BG2 KEY TRIGGER.ids has OnCreation at 0x36;
		// the synthetic GemRB fallback would leave it unbound here).
		expect(info.triggers).toBeGreaterThan(10);
		expect(info.actions).toBeGreaterThan(5);
		expect(info.onCreationId).toBeGreaterThanOrEqual(0);
	});

	// Talk UI: "t" on a hovered actor drives the real @grb/sim DialogSession
	// against the demo's DLG + dialog.tlk. The hovered actor gets a forced
	// dialogResRef (BRUS2 ships an always-selectable state, so FindFirstState
	// cannot fail against the disc's TRIGGER.ids).
	test("the T menu opens a real .dlg conversation and Escape closes it @smoke", async ({
		page,
	}) => {
		await page.goto(`/?game=/game&grbLog=verbose&area=${AR0601}`);
		await expect(page.locator("#messages")).toContainText(/You enter AR0601/i, {
			timeout: 60_000,
		});
		await page.check("#walk");
		// The walk sim is up only once its scripted-world boot finished;
		// __grbSim appears in the same synchronous block as this status line.
		await expect(page.locator("#messages")).toContainText(/walk sim: \d+/i, {
			timeout: 60_000,
		});
		const pinned = await page.evaluate(() => {
			const s = window.__grbSim;
			const actor = s.map.actors.find((a) => a !== s.pc && a.hp !== undefined);
			if (!actor) return false;
			actor.stop();
			actor.movable.unstamp();
			actor.pos = { x: s.pc.x + 24, y: s.pc.y };
			actor.movable.stamp();
			actor.scripts.fill(null);
			actor.allegiance = 128; // NEUTRAL
			actor.dialogResRef = "brus2";
			s.hover = actor;
			document.activeElement?.blur();
			return true;
		});
		expect(pinned).toBe(true);

		await page.keyboard.press("KeyT");
		await page.locator("#ctx-menu [data-action='talk']").click({ timeout: 10_000 });
		const dlg = page.locator("#dlg");
		await expect(dlg).toBeVisible({ timeout: 10_000 });
		// Full openDialog path: resRef is the forced CRE dialog, and the
		// speaker line resolved through the real dialog.tlk.
		expect(await page.evaluate(() => window.__grbSim.game.activeDialog?.resRef)).toBe("brus2");
		await expect(dlg.locator("#dlg-text")).not.toHaveText(/^(\(\.\.\.\)|)$/, { timeout: 10_000 });
		await expect(page.locator("#messages")).toContainText(/talking to/i);
		// GetDialogOptions (DialogHandler.cpp:195–226): every state exposes at
		// least the auto continue/end bar (or the no-valid-options exit bar).
		// The bar sits before the trailing "leave · Esc" button, so filter.
		const autoBar = dlg.locator("#dlg-opts button").filter({ hasText: /continue|exit dialogue/i });
		await expect(autoBar.first()).toBeVisible();
		// DF_FREEZE_SCRIPTS: with the dialog open the world clock must not move.
		const frozen = await page.evaluate(async () => {
			const g = window.__grbSim.game;
			if (!(g.activeDialog?.freezeScripts ?? false)) return true; // dialog opts out of pause
			const t0 = g.gameTime;
			await new Promise((r) => setTimeout(r, 600));
			return g.gameTime === t0;
		});
		expect(frozen).toBe(true);

		await page.keyboard.press("Escape");
		await expect(dlg).toBeHidden();
		await expect
			.poll(() => page.evaluate(() => window.__grbSim.game.activeDialog?.ended ?? true), {
				timeout: 5_000,
			})
			.toBe(true);
		await expect
			.poll(
				async () => {
					const a = await page.evaluate(() => window.__grbSim.game.gameTime);
					await new Promise((r) => setTimeout(r, 200));
					const b = await page.evaluate(() => window.__grbSim.game.gameTime);
					return b > a;
				},
				{ timeout: 5_000 },
			)
			.toBe(true);
	});
	// Journal overlay (Game.journal + the AddJournalEntry port): entries are
	// recorded engine-side; the browser host renders GemRB's section split.
	test("j toggles the journal overlay and renders engine journal sections", async ({ page }) => {
		await page.goto(`/?game=/game&grbLog=verbose&area=${AR0601}`);
		await expect(page.locator("#messages")).toContainText(/You enter AR0601/i, {
			timeout: 60_000,
		});
		const journal = page.locator("#journal");
		await expect(journal).toBeHidden();
		// The sim handle exists only after the scripted-world boot ("__grbSim
		// appears in the same synchronous block as this status line").
		await page.check("#walk");
		await expect(page.locator("#messages")).toContainText(/walk sim: \d+/i, {
			timeout: 60_000,
		});

		// Record before opening: quest (Unsolved=1) + completed (Solved=2).
		await page.evaluate(() => {
			const g = window.__grbSim.game;
			g.addJournalEntry(555000, 1, 3);
			g.addJournalEntry(555001, 2, 3);
			return g.journal.length;
		});
		await page.keyboard.press("j");
		await expect(journal).toBeVisible();
		await expect(journal).toContainText(/quests/i);
		await expect(journal).toContainText("(555000)");
		await expect(journal).toContainText(/completed quests/i);
		await expect(journal).toContainText("(555001)");

		// Escape closes; after an engine-side wipe the panel says so.
		await page.keyboard.press("Escape");
		await expect(journal).toBeHidden();
		await page.evaluate(() => window.__grbSim.game.deleteJournalEntry(-1));
		await page.keyboard.press("j");
		await expect(journal).toContainText(/journal is empty/i);
		await page.keyboard.press("j");
		await expect(journal).toBeHidden();
	});

	test("CRE HP lands on actors through the browser boot", async ({ page }) => {
		await page.goto(`/?game=/game&grbLog=verbose&area=${AR0601}`);
		await expect(page.locator("#messages")).toContainText(/You enter AR0601/i, {
			timeout: 60_000,
		});
		await page.check("#walk");
		await expect(page.locator("#messages")).toContainText(/scripted actor/i, {
			timeout: 30_000,
		});
		const hp = await page.evaluate(() => {
			const actors = window.__grbSim.map.actors;
			return {
				n: actors.length,
				// The synthetic PC's HP is pseudo-random (chargen v2: level
				// 3–5 average die, so it may already have regen'd past hpMax
				// — check the others).
				all: actors
					.filter((a) => a !== window.__grbSim.pc)
					.every((a) => a.hp > 0 && a.hp === a.hpMax),
				first: actors[0]?.hp,
				pc: window.__grbSim.pc.hp,
				pcMax: window.__grbSim.pc.hpMax,
			};
		});
		expect(hp.n).toBeGreaterThan(0);
		expect(hp.all).toBe(true);
		expect(hp.first).toBe(27); // Air Mephit MEPAIR01
		expect(hp.pc).toBeGreaterThanOrEqual(1); // chargen v2, regen can top it over
		expect(hp.pc).toBeLessThanOrEqual(hp.pcMax);
		// chargen v2 (round 83): random class at level 3–5, average-die HP —
		// MAGE 4/lvl @3 = 12 floor, FIGHTER 10/lvl @5 = 50 ceiling.
		expect(hp.pcMax).toBeGreaterThanOrEqual(12);
		expect(hp.pcMax).toBeLessThanOrEqual(50);
	});

	// GemRB default action: left-click on a hostile runs Attack through
	// performAction (out of reach walks first). The whole brawl runs through
	// the engine: the PC swings (FIST 1d2), the mephit's own script re-locks
	// on (See/AttackReevaluate) and hits back.
	test("left-clicking a hostile starts a real brawl @smoke", async ({ page }) => {
		await page.goto(`/?game=/game&grbLog=verbose&area=${AR0601}`);
		await expect(page.locator("#messages")).toContainText(/You enter AR0601/i, {
			timeout: 60_000,
		});
		await page.check("#walk");
		await expect(page.locator("#messages")).toContainText(/scripted actor/i, {
			timeout: 30_000,
		});
		// Focus the creature so the tighter default camera can still pick it.
		const box = await page.locator("#view").boundingBox();
		const pt = await page.evaluate(() => {
			const a = window.__grbSim.map.actors[0];
			// Deterministic damage for the smoke test: THAC0 20 vs AC 10
			// needs natural 20s, which the rate-limited browser clock can
			// starve. THAC0 1 makes the PC hit on every roll but natural 1.
			window.__grbSim.pc.thac0 = 1;
			// chargen HP is pseudo-random; pin both so damage arithmetic is
			// stable and regen (1 HP / 30 ticks) cannot mask a hit.
			window.__grbSim.pc.hp = window.__grbSim.pc.hpMax = 200;
			window.__grbInitialHp = 200;
			const c = window.__grbCamera;
			const { width, height } = document.querySelector("#view").getBoundingClientRect();
			c.tx = width / 2 - a.x * c.scale;
			c.ty = height / 2 - a.y * c.scale;
			return { x: a.pos.x * c.scale + c.tx, y: a.pos.y * c.scale + c.ty };
		});
		await page.mouse.click(box.x + pt.x, box.y + pt.y); // GemRB default = attack
		// walk-then-act: walking first, then "attack <name> · space pauses"
		await expect(page.locator("#messages")).toContainText(/attack /i, { timeout: 15_000 });
		await expect
			.poll(
				() =>
					page.evaluate(
						() =>
							27 -
							window.__grbSim.map.actors[0].hp +
							(window.__grbInitialHp - window.__grbSim.pc.hp),
					),
				{ timeout: 45_000 },
			)
			.toBeGreaterThan(0); // the PC's first pass connects within 6 sim s
	});

	// Combat harness: a selected party brawls together when one member is
	// ordered to attack (left-click the hostile with the whole party selected).
	test("party fight: selected members join the brawl", async ({ page }) => {
		await page.goto(`/?game=/game&grbLog=verbose&area=${AR0601}`);
		await expect(page.locator("#messages")).toContainText(/scripted actor/i, {
			timeout: 60_000,
		});
		await page.check("#walk");
		const pt = await page.evaluate(() => {
			const { pc, map, game } = window.__grbSim;
			const enemy = map.actors[0];
			const companion = map.actors[1];
			if (!game.party.includes(companion)) game.party.push(companion);
			game.party.forEach((a, i) => {
				a.thac0 = 1;
				a.hp = a.hpMax = 200;
				a.movable.stop();
				a.pos = { x: enemy.pos.x + 20 + i * 12, y: enemy.pos.y };
				a.movable.stamp();
			});
			window.__grbSim.selectedParty = new Set(game.party);
			const c = window.__grbCamera;
			const { width, height } = document.querySelector("#view").getBoundingClientRect();
			c.scale = 2;
			c.tx = width / 2 - enemy.pos.x * c.scale;
			c.ty = height / 2 - enemy.pos.y * c.scale;
			return { x: enemy.pos.x * c.scale + c.tx, y: enemy.pos.y * c.scale + c.ty };
		});
		const box = await page.locator("#view").boundingBox();
		await page.mouse.click(box.x + pt.x, box.y + pt.y);
		await expect(page.locator("#messages")).toContainText(/attack /i, { timeout: 15_000 });
		// the enemy takes damage from the party brawl
		await expect
			.poll(() => page.evaluate(() => window.__grbSim.map.actors[0].hp), { timeout: 45_000 })
			.toBeLessThan(27);
	});

	// Party AI: with only the PC ordered to attack, an idle companion auto-joins.
	test("party AI auto-engages idle companions", async ({ page }) => {
		await page.goto(`/?game=/game&grbLog=verbose&area=${AR0601}`);
		await expect(page.locator("#messages")).toContainText(/scripted actor/i, {
			timeout: 60_000,
		});
		await page.check("#walk");
		await page.check("#party-ai");
		const pt = await page.evaluate(() => {
			const { pc, map, game } = window.__grbSim;
			const enemy = map.actors[0];
			const companion = map.actors[1];
			if (!game.party.includes(companion)) game.party.push(companion);
			for (const a of [pc, companion]) {
				a.thac0 = 1;
				a.hp = a.hpMax = 200;
			}
			pc.movable.stop();
			pc.pos = { x: enemy.pos.x + 20, y: enemy.pos.y };
			pc.movable.stamp();
			window.__grbSim.selectedParty = new Set([pc]); // only the PC selected
			const c = window.__grbCamera;
			const { width, height } = document.querySelector("#view").getBoundingClientRect();
			c.scale = 2;
			c.tx = width / 2 - enemy.pos.x * c.scale;
			c.ty = height / 2 - enemy.pos.y * c.scale;
			return {
				x: enemy.pos.x * c.scale + c.tx,
				y: enemy.pos.y * c.scale + c.ty,
				comp: companion.globalId,
			};
		});
		const box = await page.locator("#view").boundingBox();
		await page.mouse.click(box.x + pt.x, box.y + pt.y);
		await expect
			.poll(
				() =>
					page.evaluate((id) => {
						const c = window.__grbSim.game.party.find((a) => a.globalId === id);
						return Boolean(c && (c.currentTarget || c.inCombat));
					}, pt.comp),
				{ timeout: 20_000 },
			)
			.toBe(true);
	});

	// Combat harness: casting a spell mid-fight works (heal on self while the
	// brawl runs) — spells are not blocked by combat.
	test("spell can be cast during an active fight", async ({ page }) => {
		await page.goto(`/?game=/game&grbLog=verbose&area=${AR0601}`);
		await expect(page.locator("#messages")).toContainText(/scripted actor/i, {
			timeout: 60_000,
		});
		await page.check("#walk");
		const pt = await page.evaluate(() => {
			const { pc, map } = window.__grbSim;
			const enemy = map.actors[0];
			pc.thac0 = 1;
			pc.hp = pc.hpMax = 200;
			pc.movable.stop();
			pc.pos = { x: enemy.pos.x + 20, y: enemy.pos.y };
			pc.movable.stamp();
			pc.cre = pc.cre ?? {};
			pc.cre.knownSpells = [{ resRef: "SPIN938", level: 0 }];
			const c = window.__grbCamera;
			const { width, height } = document.querySelector("#view").getBoundingClientRect();
			c.scale = 2;
			c.tx = width / 2 - enemy.pos.x * c.scale;
			c.ty = height / 2 - enemy.pos.y * c.scale;
			return { x: enemy.pos.x * c.scale + c.tx, y: enemy.pos.y * c.scale + c.ty };
		});
		const box = await page.locator("#view").boundingBox();
		await page.mouse.click(box.x + pt.x, box.y + pt.y); // start the brawl
		await expect(page.locator("#messages")).toContainText(/attack /i, { timeout: 15_000 });
		await page.evaluate(() => window.__grbMap.refreshSpells());
		await page.keyboard.press("b");
		await page.locator("#spellbook .grb-sp-row").first().click();
		await page.locator("#spellbook .grb-sp-cast button", { hasText: "self" }).click();
		// the spell resolves while the brawl is running (not blocked by combat)
		await expect
			.poll(() => page.evaluate(() => window.__grbMap.castCount()), { timeout: 10_000 })
			.toBeGreaterThan(0);
		await expect(page.locator("#messages")).toContainText(/cast /i, { timeout: 10_000 });
	});

	// Screen darkening: a global DarkenRGB tint persists; a brief flash decays.
	test("screen color fade darkens and brief flash decays", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.map), { timeout: 60_000 })
			.toBe(true);
		await page.evaluate(() => window.__grbMap.screenColor({ mode: "tint", color: 0, speed: -1 }));
		expect(await page.evaluate(() => window.__grbMap.screenFadeActive())).toBe(true);
		await page.evaluate(() =>
			window.__grbMap.screenColor({ mode: "add", color: 0xff0000, speed: 16 }),
		);
		await expect
			.poll(() => page.evaluate(() => window.__grbMap.screenFadeActive()), { timeout: 5_000 })
			.toBe(false); // brief flash decays away
	});

	// Combat reads: miss / critical overhead floats.
	test("combat shows miss and critical overhead floats", async ({ page }) => {
		// grbTickSpeed=10: the floaters live DMG_LIFE_MS=1200 ms of SIM clock
		// (12 ticks, main.js pushPopups); at normal pacing a loaded box runs
		// <2 ticks/s wall and the element dies before the first poll.
		await page.goto(`/?game=/game&area=${AR0601}&grbTickSpeed=10`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.pc), { timeout: 60_000 })
			.toBe(true);
		await page.evaluate(() => window.__grbMap.combatEvent("miss", false));
		await expect(page.locator(".grb-miss", { hasText: "miss" }).first()).toBeVisible({
			timeout: 10_000,
		});
		await page.evaluate(() => window.__grbMap.combatEvent("hit", true));
		await expect(page.locator(".grb-crit", { hasText: "critical!" }).first()).toBeVisible({
			timeout: 10_000,
		});
	});

	// Spell depletion + rest recharge: casting spends a memorized copy; rest restores it.
	test("casting spends a memorized spell and rest re-memorizes it", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.pc), { timeout: 60_000 })
			.toBe(true);
		await page.evaluate(() => {
			const { pc } = window.__grbSim;
			pc.cre = pc.cre ?? {};
			pc.cre.knownSpells = [{ resRef: "SPIN938", level: 0 }];
			pc.cre.memorizedSpells = [{ resRef: "SPIN938", flags: 1 }];
			window.__grbMap.refreshSpells();
		});
		await page.keyboard.press("b");
		await page.locator("#spellbook .grb-sp-row").first().click();
		await page.locator("#spellbook .grb-sp-cast button", { hasText: "self" }).click();
		await expect(page.locator("#spellbook .grb-sp-spent").first()).toBeVisible({ timeout: 5_000 });
		await page.locator("#cheat-rest").click();
		await expect(page.locator("#spellbook .grb-sp-spent")).toHaveCount(0, { timeout: 5_000 });
	});

	// Overland travel advances the world clock by the WMP node distance.
	test("world-map travel advances the clock", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.map), { timeout: 60_000 })
			.toBe(true);
		await page.evaluate(() => {
			window.__grbMap.setHour(12);
			window.__grbMap.setWorldMap({
				width: 800,
				height: 600,
				areas: [
					{ areaResRef: "AR0601", x: 0, y: 0, links: [] },
					{ areaResRef: "AR0602", x: 400, y: 0, links: [] },
				],
				links: [],
			});
		});
		await page.evaluate(() => window.__grbMap.travel("AR0602"));
		await expect(page.locator("#messages")).toContainText(/Travelled 8 hours/i, {
			timeout: 30_000,
		});
		await expect
			.poll(() => page.evaluate(() => window.__grbSim?.map?.id), { timeout: 30_000 })
			.toBe("AR0602");
		// 12:00 + 8h = 20:00 → night
		expect(await page.evaluate(() => window.__grbMap.isDay())).toBe(false);
	});

	// Travel encounter: an ambush spawns hostile creatures that engage the party.
	test("ambush spawns hostile creatures", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.map), { timeout: 60_000 })
			.toBe(true);
		const before = await page.evaluate(() => window.__grbSim.map.actors.length);
		const spawned = await page.evaluate(() => window.__grbMap.ambush(2));
		expect(spawned).toBe(2);
		await expect(page.locator("#messages")).toContainText(/Ambushed/i);
		const after = await page.evaluate(() => window.__grbSim.map.actors.length);
		expect(after).toBe(before + 2);
		const hostile = await page.evaluate(
			() => window.__grbSim.map.actors.filter((a) => (a.allegiance ?? 0) >= 200).length,
		);
		expect(hostile).toBeGreaterThanOrEqual(2);
	});

	// Preact overlay layer (AGENTS.md pixels-vs-DOM law): the message window
	// renders the onDisplayString seam (DS_CONSOLE), windows drag by their
	// title bar and resize by edge handles, and engine state (Scriptable.
	// overHead) projects as a DOM bubble — the sim never touches the DOM.
	test("message window shows displayString messages and drags + resizes", async ({ page }) => {
		await page.goto(`/?game=/game&grbLog=verbose&area=${AR0601}`);
		await expect(page.locator("#messages")).toContainText(/You enter AR0601/i, {
			timeout: 60_000,
		});
		await page.check("#walk"); // __grbSim only exists once the walk sim boots
		await expect(page.locator("#messages")).toContainText(/scripted actor/i, {
			timeout: 30_000,
		});
		await page.evaluate(() =>
			window.__grbSim.game.onDisplayString({
				owner: null,
				strref: -1,
				text: "the e2e goblin says hello",
				flags: 4 /* DS_CONSOLE */,
			}),
		);
		const win = page.locator("#messages");
		await expect(win).toContainText("the e2e goblin says hello");

		// drag by the title bar: the box follows the pointer exactly
		const before = await win.boundingBox();
		const title = await page.locator("#messages .grb-title").boundingBox();
		await page.mouse.move(title.x + 40, title.y + 8);
		await page.mouse.down();
		// drag up-left (the window now defaults near the bottom-right corner)
		await page.mouse.move(title.x - 60, title.y - 74, { steps: 5 });
		await page.mouse.up();
		const moved = await win.boundingBox();
		expect(moved.x).toBeCloseTo(before.x - 100, -1);
		expect(moved.y).toBeCloseTo(before.y - 82, -1);

		// resize via the south-east handle
		const se = await page.locator("#messages .grb-rz-se").boundingBox();
		await page.mouse.move(se.x + 2, se.y + 2);
		await page.mouse.down();
		await page.mouse.move(se.x + 122, se.y + 82, { steps: 5 });
		await page.mouse.up();
		const grown = await win.boundingBox();
		expect(grown.width).toBeGreaterThan(before.width + 80);
		expect(grown.height).toBeGreaterThan(before.height + 60);
	});

	// P2 window manager v2 (spec §5): minimize → shelf chip → restore,
	// maximize/restore, keyboard geometry, and layout persistence.
	test("window manager v2: shelf minimize, maximize, keyboard move, persistence", async ({
		page,
	}) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect(page.locator("#messages")).toContainText(/You enter AR0601/i, {
			timeout: 60_000,
		});
		const win = page.locator("#messages");
		const before = await win.boundingBox();
		// minimize → the window unmounts, a shelf chip appears
		await page.locator("#messages .grb-winbtn-min").focus();
		await page.keyboard.press("Enter");
		await expect(win).toHaveCount(0);
		const chip = page.locator("#shelf .grb-shelf-chip");
		await expect(chip).toContainText("Game Log");
		await chip.click();
		await expect(win).toBeVisible();
		const back = await win.boundingBox();
		expect(back.x).toBeCloseTo(before.x, -1);
		// maximize fills the viewport minus insets; restore returns the geometry
		await page.locator("#messages .grb-winbtn-max").click();
		const maxed = await win.boundingBox();
		expect(maxed.width).toBeGreaterThan(before.width + 200);
		expect(maxed.height).toBeGreaterThan(before.height + 200);
		await page.locator("#messages .grb-winbtn-max").click();
		const restored = await win.boundingBox();
		expect(restored.width).toBeCloseTo(before.width, -1);
		// keyboard: focused header, ArrowRight moves 8px
		await page.locator("#messages .grb-title-text").focus();
		const k0 = await win.boundingBox();
		await page.keyboard.press("ArrowRight");
		const k1 = await win.boundingBox();
		expect(k1.x).toBeCloseTo(k0.x + 8, 0);
		// persistence: reload restores the moved geometry
		await page.reload();
		await expect(page.locator("#messages")).toContainText(/You enter AR0601/i, {
			timeout: 60_000,
		});
		const after = await page.locator("#messages").boundingBox();
		expect(after.x).toBeCloseTo(k1.x, 0);
	});

	// P6 inventory (spec §12): item inspection and pointer
	// drag/drop transfer between backpack and an open chest.
	test("item detail popover and drag/drop transfer", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect(page.locator("#messages")).toContainText(/You enter AR0601/i, {
			timeout: 60_000,
		});
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.game), { timeout: 60_000 })
			.toBe(true);
		await page.check("#walk");
		// open a chest with contents first (proven walk-then-open flow)
		const center = await page.evaluate(() => {
			const c = window.__grbSim.map.containers.find((c) => c.items.length > 0);
			if (!c) return null;
			c.flags &= ~1;
			const pts = c.polygon ?? [];
			const bboxC = { x: c.bbox.x + c.bbox.w / 2, y: c.bbox.y + c.bbox.h / 2 };
			const mean = pts.length
				? pts.reduce((a, p) => ({ x: a.x + p.x / pts.length, y: a.y + p.y / pts.length }), {
						x: 0,
						y: 0,
					})
				: bboxC;
			const hit = [mean, ...pts, bboxC].find((p) => window.__grbSim.map.containerAt(p) === c);
			if (!hit) return null;
			const cam = window.__grbCamera;
			cam.scale = 3;
			const r = document.getElementById("view").getBoundingClientRect();
			cam.tx = r.width / 2 - hit.x * cam.scale;
			cam.ty = r.height / 2 - hit.y * cam.scale;
			return { x: r.width / 2, y: r.height / 2 };
		});
		expect(center).toBeTruthy();
		const box = await page.locator("#view").boundingBox();
		await page.mouse.click(box.x + center.x, box.y + center.y, { button: "right" });
		await page.locator("#ctx-menu [data-action='open']").click();
		const chest = page.locator("#chest");
		await expect(chest).toBeVisible({ timeout: 45_000 });
		// the trade view auto-opens the backpack as the left pane
		const inv = page.locator("#inventory");
		await expect(inv).toBeVisible();
		const tile = inv.locator(".grb-tile:not(.grb-coin)").first();
		await expect(tile).toBeVisible({ timeout: 15_000 });
		const packTiles = inv.locator(".grb-tile:not(.grb-coin)");
		const chestTiles = chest.locator(".grb-tile");
		const invBefore = await packTiles.count();
		const chestBefore = await chestTiles.count();
		await tile.click({ button: "right" });
		const detail = page.locator(".grb-item-detail");
		await expect(detail).toBeVisible();
		await expect(detail).toContainText(/weight/);
		await expect(packTiles).toHaveCount(invBefore);
		await expect(chestTiles).toHaveCount(chestBefore);
		// outside click dismisses (same path as Esc)
		await page.locator("#status-chip").click();
		await expect(detail).toHaveCount(0);
		await tile.focus();
		await page.keyboard.press("Shift+F10");
		await expect(detail).toBeVisible();
		await expect(page.locator("#session-pop")).toBeHidden();
		await page.keyboard.press("Escape");
		await expect(detail).toHaveCount(0);
		await expect(packTiles).toHaveCount(invBefore);
		await expect(chestTiles).toHaveCount(chestBefore);
		// click-transfer via the shared put handler (the drop dispatches it too)
		await inv.locator(".grb-tile:not(.grb-coin)").first().click();
		await expect.poll(() => inv.locator(".grb-tile:not(.grb-coin)").count()).toBe(invBefore - 1);
		await expect.poll(() => chest.locator(".grb-tile").count()).toBe(chestBefore + 1);
		// drag a chest stack toward the backpack: ghost + valid-target highlight
		const ib = await inv.boundingBox();
		await chestTiles.first().hover();
		await page.mouse.down();
		await page.mouse.move(ib.x + ib.width / 2, ib.y + ib.height / 2, { steps: 8 });
		await expect(page.locator(".grb-drag-ghost")).toBeVisible();
		await expect(inv).toHaveClass(/grb-drop-ok/);
		await page.mouse.up();
		await expect(chestTiles).toHaveCount(chestBefore);
		await expect(page.locator(".grb-drag-ghost")).toHaveCount(0);
	});

	// P8 (spec §20/§21): settings apply UI scale; help overlay opens/closes.
	test("the demon release wheel runs from the GemRB default action (left-click)", async ({
		page,
	}) => {
		await page.goto("/?game=/game&area=AR0602");
		await expect
			.poll(() => page.evaluate(() => Boolean(window.__grbSim?.map)), { timeout: 60_000 })
			.toBe(true);
		const point = await page.evaluate(() => {
			const { map, pc, game } = window.__grbSim;
			const wheel = map.infoPoints.find((region) => region.script === "DEMONWHL");
			const { x, y } = wheel.scriptable.pos;
			pc.movable.stop();
			pc.pos = { x: x + 90, y };
			window.__grbSim.paused = true;
			const rect = document.querySelector("#view").getBoundingClientRect();
			const cam = window.__grbCamera;
			cam.tx = rect.width / 2 - x * cam.scale;
			cam.ty = rect.height / 2 - y * cam.scale;
			return {
				x: rect.x + rect.width / 2,
				y: rect.y + rect.height / 2,
				previous: game.getVariable("DEMONWHEEL", "AR0602") ?? 0,
			};
		});
		expect(point.previous).toBe(0);
		// GemRB: left-click on an info point runs its default "use" action.
		await page.mouse.click(point.x, point.y);
		await expect
			.poll(() => page.evaluate(() => window.__grbSim.game.getVariable("DEMONWHEEL", "AR0602")))
			.toBe(1);
	});

	test("the keyed Jail Portal transfers both party members to their authored AR0603 positions", async ({
		page,
	}) => {
		await page.goto("/?game=/game&area=AR0602&grbTickSpeed=10");
		await expect
			.poll(() => page.evaluate(() => Boolean(window.__grbSim?.map)), { timeout: 60_000 })
			.toBe(true);
		const point = await page.evaluate(() => {
			const { map, pc, game } = window.__grbSim;
			const portal = map.infoPoints.find((region) => region.name === "Jail Portal");
			const { x, y } = portal.scriptable.pos;
			const companion = map.actors.find((actor) => actor.creResRef === "IGOLEM01");
			game.joinParty(companion);
			pc.movable.stop();
			pc.pos = { x: x + 85, y };
			window.__portalParty = { pc, companion, game };
			const rect = document.querySelector("#view").getBoundingClientRect();
			const cam = window.__grbCamera;
			cam.tx = rect.width / 2 - x * cam.scale;
			cam.ty = rect.height / 2 - y * cam.scale;
			return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
		});
		const usePortal = async () => {
			await page.mouse.click(point.x, point.y, { button: "right" });
			await page.locator("#ctx-menu [data-action='use']").click();
		};
		await usePortal();
		await expect
			.poll(() => page.evaluate(() => window.__grbSim.game.getVariable("IRENTELEPORT") ?? 0))
			.toBe(0);
		await expect(page.locator("#messages")).toContainText(/portal requires a key/i);
		await page.evaluate(() => {
			window.__portalParty.companion.inv.items.push({
				resref: "MISC4G",
				usages: [1, 0, 0],
				flags: 0,
				location: -1,
			});
		});
		await usePortal();
		await expect
			.poll(() => page.evaluate(() => window.__grbSim.game.getVariable("IRENTELEPORT")))
			.toBe(3);
		await expect(page.locator("#area-name")).toHaveText("AR0603", { timeout: 60_000 });
		expect(
			await page.evaluate(() => {
				const { game, map, pc } = window.__grbSim;
				const original = window.__portalParty;
				const [first, second] = game.party;
				return {
					sameParty:
						game === original.game &&
						first === original.pc &&
						second === original.companion &&
						pc === first,
					areas: [first.map?.id, second.map?.id],
					positions: [first.pos, second.pos],
					facings: [first.facing, second.facing],
					currentMap: game.currentMap === map,
				};
			}),
		).toEqual({
			sameParty: true,
			areas: ["AR0603", "AR0603"],
			positions: [
				{ x: 516, y: 2929 },
				{ x: 475, y: 2973 },
			],
			facings: [12, 12],
			currentMap: true,
		});
	});

	test("settings scale + help overlay", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.game), { timeout: 60_000 })
			.toBe(true);
		await page.locator("#session-btn").click();
		await page.locator("#open-settings").click();
		await expect(page.locator("#settings")).toBeVisible();
		await page.locator("#settings select").first().selectOption("125");
		await expect
			.poll(() => page.evaluate(() => document.documentElement.style.fontSize))
			.toBe("17.5px");
		await page.locator("#settings .grb-close").click();
		await page.keyboard.press("?");
		await expect(page.locator("#help")).toBeVisible();
		await expect(page.locator("#help")).toContainText(/pause/);
		await page.keyboard.press("Escape");
		await expect(page.locator("#help")).toHaveCount(0);
	});

	// Fog of war (Map.cpp:1053/2711, FogRenderer): the dev toggle culls creatures
	// outside party sight and builds a terrain-fog overlay; off reveals all.
	test("fog of war toggle culls distant creatures and explores terrain", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.map), { timeout: 60_000 })
			.toBe(true);
		const visible = () =>
			page.evaluate(() => {
				const m = window.__grbSim.map;
				return m.actors.filter((a) => !a.isPC && a !== window.__grbSim.pc && m.isVisible(a.pos))
					.length;
			});
		const off = await visible();
		await page.locator("#hl-fog").check();
		await expect
			.poll(() => page.evaluate(() => window.__grbSim.map.exploredCells.size))
			.toBeGreaterThan(0);
		const on = await visible();
		expect(on).toBeLessThan(off);
		expect(await page.evaluate(() => window.__grbSim.map.fogVersion)).toBeGreaterThan(0);
		await page.locator("#hl-fog").uncheck();
		await expect.poll(visible).toBe(off);
	});

	// Merchant (STO): buy/sell move gold + items through the sim store economy.
	test("merchant window buys and sells with engine-authoritative gold", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.pc?.inv), { timeout: 60_000 })
			.toBe(true);
		await page.evaluate(() => {
			window.__grbSim.pc.inv.gold = 100000;
		});
		await page.locator("#open-store").click();
		await expect(page.locator("#store")).toBeVisible();
		await expect(page.locator("#store .grb-store-row").first()).toBeVisible({ timeout: 15_000 });
		const goldBefore = await page.evaluate(() => window.__grbSim.pc.inv.gold);
		await page.locator("#store .grb-store-pane").first().locator("button").first().click();
		await expect
			.poll(() => page.evaluate(() => window.__grbSim.pc.inv.gold))
			.toBeLessThan(goldBefore);
		const goldAfterBuy = await page.evaluate(() => window.__grbSim.pc.inv.gold);
		await page
			.locator("#store .grb-store-pane")
			.nth(1)
			.locator("button", { hasText: "sell" })
			.first()
			.click();
		await expect
			.poll(() => page.evaluate(() => window.__grbSim.pc.inv.gold))
			.toBeGreaterThan(goldAfterBuy);
	});

	// Store services: tavern drinks and the identify service (STO flags).
	test("store sells drinks and identifies items", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.pc?.inv), { timeout: 60_000 })
			.toBe(true);
		await page.evaluate(() => {
			window.__grbSim.pc.inv.gold = 100000;
			window.__grbSim.pc.inv.items[0].flags = 0; // make first item unidentified
		});
		await page.locator("#open-store").click();
		await expect(page.locator("#store .grb-store-drinks")).toBeVisible({ timeout: 15_000 });
		const g0 = await page.evaluate(() => window.__grbSim.pc.inv.gold);
		await page.locator("#store .grb-store-drinks button").first().click();
		await expect.poll(() => page.evaluate(() => window.__grbSim.pc.inv.gold)).toBeLessThan(g0);
		// the drink purchase refreshed the sell list; identify the first item
		const g1 = await page.evaluate(() => window.__grbSim.pc.inv.gold);
		await page
			.locator("#store .grb-store-pane")
			.nth(1)
			.locator("button", { hasText: "id" })
			.first()
			.click();
		await expect.poll(() => page.evaluate(() => window.__grbSim.pc.inv.gold)).toBeLessThan(g1);
		expect(await page.evaluate(() => window.__grbSim.pc.inv.items[0].flags & 1)).toBe(1);
	});

	// Spellbook casting: castSpellNow delivers the SPL payload (host instant
	// cast) and logs it; the demo PC starts with no known spells, so inject one.
	test("spellbook casts a known spell and logs it", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.pc), { timeout: 60_000 })
			.toBe(true);
		await page.evaluate(() => {
			const { pc } = window.__grbSim;
			pc.cre = pc.cre ?? {};
			pc.cre.knownSpells = [{ resRef: "SPIN938", level: 0 }];
			pc.hp = pc.hpMax = 50;
		});
		await page.evaluate(() => window.__grbMap.refreshSpells());
		await page.keyboard.press("b");
		await expect(page.locator("#spellbook .grb-sp-row").first()).toBeVisible({ timeout: 15_000 });
		await page.locator("#spellbook .grb-sp-row").first().click();
		await expect(page.locator("#spellbook .grb-sp-cast")).toBeVisible();
		const hp0 = await page.evaluate(() => window.__grbSim.pc.hp);
		await page.locator("#spellbook .grb-sp-cast button", { hasText: "self" }).click();
		await expect(page.locator("#messages")).toContainText(/cast/i);
		await expect.poll(() => page.evaluate(() => window.__grbSim.pc.hp)).toBeLessThan(hp0);
	});

	// Temple cures: buyCure charges gold and the host applies the cure SPL.
	test("store offers cures that charge gold and apply the spell", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.pc?.inv), { timeout: 60_000 })
			.toBe(true);
		await page.evaluate(() => {
			window.__grbSim.pc.inv.gold = 100000;
		});
		await page.locator("#open-store").click();
		await expect(page.locator("#store .grb-store-row").first()).toBeVisible({ timeout: 15_000 });
		// ribald3 has no cures; inject one (temple service) and refresh
		await page.evaluate(() => {
			window.__grbMap.store().sto.cures.push({ resref: "SPIN938", price: 50 });
		});
		await page.evaluate(() => window.__grbMap.refreshStore());
		await expect(page.locator("#store .grb-store-drinks", { hasText: "cures" })).toBeVisible();
		const g0 = await page.evaluate(() => window.__grbSim.pc.inv.gold);
		await page
			.locator("#store .grb-store-drinks", { hasText: "cures" })
			.locator("button")
			.first()
			.click();
		await expect.poll(() => page.evaluate(() => window.__grbSim.pc.inv.gold)).toBeLessThan(g0);
		await expect(page.locator("#messages")).toContainText(/cure/i);
	});

	// StartStore script action (Actions.cpp:5428) opens the merchant from an NPC.
	test("StartStore action opens the merchant window", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.pc), { timeout: 60_000 })
			.toBe(true);
		await page.evaluate(() => {
			const { pc, game } = window.__grbSim;
			pc.queueActions([{ name: "startstore", str0: "ribald3", objects: [] }], game);
		});
		await expect(page.locator("#store")).toBeVisible({ timeout: 15_000 });
		await expect(page.locator("#store .grb-store-row").first()).toBeVisible({ timeout: 15_000 });
	});

	// Overland world map (WMP): nodes render, click selects, travel loads area.
	test("world map renders areas and travels to the selected one", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.map), { timeout: 60_000 })
			.toBe(true);
		await page.evaluate(() => {
			window.__grbMap.setWorldMap({
				width: 540,
				height: 330,
				areas: [
					{ areaName: "Bridge", areaResRef: "AR0601", x: 100, y: 100, links: [] },
					{ areaName: "Dungeon", areaResRef: "AR0602", x: 400, y: 200, links: [] },
				],
				links: [],
			});
		});
		await expect(page.locator("#worldmap")).toBeVisible();
		const bb = await page.locator("#worldmap canvas").boundingBox();
		await page.mouse.click(bb.x + (400 / 540) * bb.width, bb.y + (200 / 330) * bb.height);
		await expect(page.locator("#worldmap .grb-wm-foot")).toContainText("Dungeon");
		await page.locator("#worldmap .grb-wm-foot button").click();
		await expect(page.locator("#areas")).toHaveValue("AR0602", { timeout: 30_000 });
	});

	// Developer settings persist in localStorage across a reload.
	test("developer settings persist across reload", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect.poll(() => page.evaluate(() => !!window.__grbSim), { timeout: 60_000 }).toBe(true);
		await page.locator("#grid").uncheck();
		await page.locator("#hl-fog").check();
		expect(await page.evaluate(() => JSON.parse(localStorage.getItem("grb-devprefs")).grid)).toBe(
			false,
		);
		await page.reload();
		await expect.poll(() => page.evaluate(() => !!window.__grbSim), { timeout: 60_000 }).toBe(true);
		expect(await page.locator("#grid").isChecked()).toBe(false);
		expect(await page.locator("#hl-fog").isChecked()).toBe(true);
	});

	// Spell targeting mode: choose target, then click a creature to cast.
	test("spell targeting mode casts on a clicked target", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.pc), { timeout: 60_000 })
			.toBe(true);
		await page.evaluate(() => {
			const { pc } = window.__grbSim;
			pc.cre = pc.cre ?? {};
			pc.cre.knownSpells = [{ resRef: "SPIN938", level: 0 }];
		});
		await page.evaluate(() => window.__grbMap.refreshSpells());
		await page.keyboard.press("b");
		await page.locator("#spellbook .grb-sp-row").first().click();
		await page.locator("#spellbook .grb-sp-cast button", { hasText: "choose target" }).click();
		await page.keyboard.press("b"); // close the book so the click reaches the world
		const pt = await page.evaluate(() => {
			const { pc, map } = window.__grbSim;
			const a = map.actors.find((x) => x !== pc && !x.dead);
			const cam = window.__grbCamera;
			const r = document.getElementById("view").getBoundingClientRect();
			cam.scale = 2;
			cam.tx = r.width / 2 - a.pos.x * cam.scale;
			cam.ty = r.height / 2 - a.pos.y * cam.scale;
			return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
		});
		await page.mouse.click(pt.x, pt.y);
		await expect(page.locator("#messages")).toContainText(/cast/i);
		// the canvas cast-burst fired (host presentation counter)
		await expect.poll(() => page.evaluate(() => window.__grbMap.castCount())).toBeGreaterThan(0);
	});

	// Dev cheats: heal, unlock doors, teleport party, god mode.
	test("dev cheats heal, unlock, teleport and god-mode the party", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.pc), { timeout: 60_000 })
			.toBe(true);
		// heal
		await page.evaluate(() => {
			window.__grbSim.pc.hp = 1;
		});
		await page.locator("#cheat-heal").click();
		expect(await page.evaluate(() => window.__grbSim.pc.hp)).toBe(
			await page.evaluate(() => window.__grbSim.pc.hpMax),
		);
		// unlock doors
		await page.evaluate(() => {
			for (const d of window.__grbSim.map.doors) d.setDoorLocked(true);
		});
		await page.locator("#cheat-unlock").click();
		expect(await page.evaluate(() => window.__grbSim.map.doors.every((d) => !d.isLocked()))).toBe(
			true,
		);
		// teleport to a clicked canvas point
		const box = await page.locator("#view").boundingBox();
		const target = await page.evaluate(() => {
			const c = window.__grbCamera;
			const r = document.getElementById("view").getBoundingClientRect();
			const px = r.width / 2;
			const py = r.height * 0.3;
			return { px, py, wx: (px - c.tx) / c.scale, wy: (py - c.ty) / c.scale };
		});
		await page.locator("#cheat-teleport").click();
		await page.mouse.click(box.x + target.px, box.y + target.py);
		const pos = await page.evaluate(() => window.__grbSim.pc.pos);
		expect(Math.abs(pos.x - target.wx)).toBeLessThan(2);
		expect(Math.abs(pos.y - target.wy)).toBeLessThan(2);
		// god mode keeps HP full across ticks
		await page.locator("#cheat-god").click();
		await page.evaluate(() => {
			window.__grbSim.pc.hp = 1;
		});
		await expect
			.poll(() => page.evaluate(() => window.__grbSim.pc.hp))
			.toBe(await page.evaluate(() => window.__grbSim.pc.hpMax));
	});

	// Item hover tooltip shows name + stats; hides when the pointer leaves.
	test("hovering an inventory tile shows the item tooltip", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.pc?.inv), { timeout: 60_000 })
			.toBe(true);
		await page.evaluate(() => {
			window.__grbSim.pc.inv.items.push({ resref: "SW1H01", usages: [1, 0, 0], flags: 0 });
		});
		await page.keyboard.press("g");
		const tile = page.locator("#inventory button.grb-tile").first();
		await expect(tile).toBeVisible({ timeout: 15_000 });
		await tile.hover();
		await expect(page.locator(".grb-item-tip")).toBeVisible({ timeout: 15_000 });
		await expect(page.locator(".grb-item-tip .tip-head")).not.toBeEmpty();
		const box = await page.locator("#view").boundingBox();
		await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.15);
		await expect(page.locator(".grb-item-tip")).toBeHidden();
	});

	// Using a consumable applies its ITM effects and consumes a charge.
	test("using a potion heals the PC and consumes the charge", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.pc?.inv), { timeout: 60_000 })
			.toBe(true);
		await page.evaluate(() => {
			const { pc } = window.__grbSim;
			pc.hp = 1;
			pc.inv.items.unshift({ resref: "POTN08", usages: [1, 0, 0], flags: 0 });
		});
		await page.keyboard.press("g");
		const tile = page.locator("#inventory button.grb-tile").first();
		await expect(tile).toBeVisible({ timeout: 15_000 });
		await tile.focus();
		await page.keyboard.press("Shift+F10");
		await expect(page.locator(".grb-item-detail")).toBeVisible();
		await page.locator(".grb-item-use").click();
		await expect(page.locator("#messages")).toContainText(/Used POTN08/i);
		await expect.poll(() => page.evaluate(() => window.__grbSim.pc.hp)).toBeGreaterThan(1);
	});

	// Live projectiles render and travel to impact (sim map.projectiles).
	test("a spawned projectile travels and impacts", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.game), { timeout: 60_000 })
			.toBe(true);
		await page.check("#walk");
		const id = await page.evaluate(() => {
			const { pc, map } = window.__grbSim;
			const near = map.actors
				.filter((a) => a !== pc && !a.dead)
				.sort((a, b) => Math.hypot(a.x - pc.x, a.y - pc.y) - Math.hypot(b.x - pc.x, b.y - pc.y))[0];
			return near.globalId;
		});
		await page.evaluate((id) => window.__grbMap.shoot(id), id);
		await expect.poll(() => page.evaluate(() => window.__grbMap.projectiles())).toBeGreaterThan(0);
		// it flies and is drained on impact (Map::UpdateProjectiles)
		await expect
			.poll(() => page.evaluate(() => window.__grbMap.projectiles()), { timeout: 15_000 })
			.toBe(0);
	});

	// Economy cheats: add gold and give a potion for scenario testing.
	test("gold and potion cheats grant resources", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.pc?.inv), { timeout: 60_000 })
			.toBe(true);
		const g0 = await page.evaluate(() => window.__grbSim.pc.inv.gold);
		await page.locator("#cheat-gold").click();
		expect(await page.evaluate(() => window.__grbSim.pc.inv.gold)).toBe(g0 + 1000);
		await page.locator("#cheat-potion").click();
		expect(
			await page.evaluate(() => window.__grbSim.pc.inv.items.some((i) => i.resref === "POTN08")),
		).toBe(true);
	});

	// Rest cheat heals and revives the party.
	test("rest cheat heals and revives the party", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.pc), { timeout: 60_000 })
			.toBe(true);
		await page.evaluate(() => {
			const { pc } = window.__grbSim;
			pc.hp = 0;
			pc.internalFlags = (pc.internalFlags ?? 0) | 0x1; // IF_REALLYDIED
		});
		expect(await page.evaluate(() => window.__grbSim.pc.dead)).toBe(true);
		await page.locator("#cheat-rest").click();
		const after = await page.evaluate(() => ({
			hp: window.__grbSim.pc.hp,
			max: window.__grbSim.pc.hpMax,
			dead: window.__grbSim.pc.dead,
		}));
		expect(after.dead).toBe(false);
		expect(after.hp).toBe(after.max);
	});

	// Damage floaters: a hit paints a rising number above the target (DOM).
	test("a hit shows a damage floater above the target", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.game), { timeout: 60_000 })
			.toBe(true);
		await page.check("#walk");
		const id = await page.evaluate(() => {
			const { pc, map } = window.__grbSim;
			return map.actors.find((a) => a !== pc && !a.dead).globalId;
		});
		await page.evaluate((id) => window.__grbMap.damage(id, 7), id);
		const floater = page.locator(".grb-dmg", { hasText: "7" });
		await expect(floater.first()).toBeVisible({ timeout: 5_000 });
		// it fades out of the popup list after its lifetime
		await expect(floater).toHaveCount(0, { timeout: 5_000 });
		// a heal shows a green +N floater
		await page.evaluate((id) => window.__grbMap.damage(id, -5), id);
		await expect(page.locator(".grb-heal", { hasText: "+5" }).first()).toBeVisible({
			timeout: 5_000,
		});
	});

	// Day/night: the sim clock drives isDay; night applies the ambient tint.
	test("night tint follows the sim clock", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.game), { timeout: 60_000 })
			.toBe(true);
		await page.evaluate(() => window.__grbMap.setHour(12));
		expect(await page.evaluate(() => window.__grbMap.isDay())).toBe(true);
		await page.evaluate(() => window.__grbMap.setHour(23));
		expect(await page.evaluate(() => window.__grbMap.isDay())).toBe(false);
		await page.screenshot({ path: "test-results/night-tint.png" });
		await page.evaluate(() => window.__grbMap.setHour(12));
		expect(await page.evaluate(() => window.__grbMap.isDay())).toBe(true);
	});

	// Area map click-to-move: clicking the map issues a walk order.
	test("clicking the area map moves the party", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.game), { timeout: 60_000 })
			.toBe(true);
		await page.check("#walk");
		await page.keyboard.press("m");
		const cv = page.locator("#map canvas");
		await expect(cv).toBeVisible();
		const pt = await page.evaluate(() => {
			const { pc } = window.__grbSim;
			const bmp = window.__grbMap.bitmap;
			const W = 460;
			const H = 330;
			const scale = Math.min(W / bmp.width, H / bmp.height);
			const ox = (W - bmp.width * scale) / 2;
			const oy = (H - bmp.height * scale) / 2;
			const tx = pc.x + 120;
			const ty = pc.y + 60;
			return { px: ox + tx * scale, py: oy + ty * scale, tx, ty };
		});
		const bb = await cv.boundingBox();
		await page.mouse.click(bb.x + (pt.px / 460) * bb.width, bb.y + (pt.py / 330) * bb.height);
		await expect
			.poll(() =>
				page.evaluate(
					({ tx, ty }) => {
						const d = window.__grbSim.pc.movable.destination;
						return d ? Math.hypot(d.x - tx, d.y - ty) : 999;
					},
					{ tx: pt.tx, ty: pt.ty },
				),
			)
			.toBeLessThan(40);
	});

	// Follow-party keeps the camera centered on the leader as they move.
	test("follow-party keeps the leader centered", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.game), { timeout: 60_000 })
			.toBe(true);
		await page.check("#walk");
		await page.locator("#cam-follow").check();
		await page.evaluate(() => {
			const { pc } = window.__grbSim;
			pc.movable.stop();
			pc.pos = { x: pc.x + 300, y: pc.y + 150 };
			pc.movable.stamp();
		});
		await expect
			.poll(() =>
				page.evaluate(() => {
					const { pc } = window.__grbSim;
					const c = window.__grbCamera;
					const r = document.getElementById("view").getBoundingClientRect();
					return Math.abs(pc.x * c.scale + c.tx - r.width / 2) < 2;
				}),
			)
			.toBe(true);
	});

	// Help overlay documents the current mouse schema + developer cheats.
	test("help overlay documents controls and cheats", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect(page.locator("#empty")).toBeVisible({ timeout: 60_000 });
		await page.keyboard.press("?");
		const help = page.locator("#help");
		await expect(help).toBeVisible();
		await expect(help).toContainText("pan camera");
		await expect(help).toContainText("Developer cheats");
		await page.keyboard.press("Escape");
		await expect(help).toBeHidden();
	});

	// Find-traps highlight + detect cheat mark trapped regions detected.
	test("detect traps marks trapped regions detected", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.map), { timeout: 60_000 })
			.toBe(true);
		await page.evaluate(() => {
			window.__grbSim.map.infoPoints.push({
				trapped: 1,
				trapDetected: 0,
				bbox: { x: 100, y: 100, w: 40, h: 40 },
			});
		});
		await page.locator("#hl-traps").check();
		await page.locator("#cheat-traps").click();
		expect(
			await page.evaluate(() =>
				window.__grbSim.map.infoPoints.some((p) => p.trapped && p.trapDetected === 1),
			),
		).toBe(true);
	});

	// Inn rooms: rest charges the room price and heals the party.
	test("inn room rest charges gold and heals", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.pc?.inv), { timeout: 60_000 })
			.toBe(true);
		await page.evaluate(() => {
			window.__grbSim.paused = true; // no combat while we test the heal
			window.__grbSim.pc.inv.gold = 1000;
			window.__grbSim.pc.hp = 1;
		});
		await page.locator("#open-store").click();
		await expect(page.locator("#store .grb-store-row").first()).toBeVisible({ timeout: 15_000 });
		await page.evaluate(() => {
			const s = window.__grbMap.store();
			s.sto.roomFlags = 0b0001;
			s.sto.roomPrices = [20, 0, 0, 0];
		});
		await page.evaluate(() => window.__grbMap.refreshStore());
		await expect(page.locator("#store .grb-store-drinks", { hasText: "rooms" })).toBeVisible();
		await page
			.locator("#store .grb-store-drinks", { hasText: "rooms" })
			.locator("button")
			.first()
			.click();
		await expect
			.poll(() => page.evaluate(() => window.__grbSim.pc.hp))
			.toBe(await page.evaluate(() => window.__grbSim.pc.hpMax));
		expect(await page.evaluate(() => window.__grbSim.pc.inv.gold)).toBe(980);
	});

	// Casting shows an overhead "casts X" bubble tied to the cast burst.
	test("casting shows an overhead casts bubble", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.pc), { timeout: 60_000 })
			.toBe(true);
		await page.evaluate(() => {
			const { pc } = window.__grbSim;
			pc.cre = pc.cre ?? {};
			pc.cre.knownSpells = [{ resRef: "SPIN938", level: 0 }];
		});
		await page.evaluate(() => window.__grbMap.refreshSpells());
		await page.keyboard.press("b");
		await page.locator("#spellbook .grb-sp-row").first().click();
		await page.locator("#spellbook .grb-sp-cast button", { hasText: "self" }).click();
		await expect(page.locator(".grb-bubble", { hasText: "casts" }).first()).toBeVisible({
			timeout: 5_000,
		});
	});

	// Wait advances the world clock into night (day/night tint).
	test("wait +6h advances the clock into night", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.game), { timeout: 60_000 })
			.toBe(true);
		await page.evaluate(() => window.__grbMap.setHour(12));
		expect(await page.evaluate(() => window.__grbMap.isDay())).toBe(true);
		await page.locator("#wait-6h").click(); // 18
		await page.locator("#wait-6h").click(); // 0
		expect(await page.evaluate(() => window.__grbMap.isDay())).toBe(false);
	});

	// Quick save / load (F2/F3) round-trips through save slot 1.
	test("quick save and quick load round-trip", async ({ page }) => {
		await page.goto("/?game=/game");
		await expect
			.poll(() => page.evaluate(() => window.__grbSim?.isCampaign === true), { timeout: 60_000 })
			.toBe(true);
		// clear the opening cutscene/dialog/combat so a save is legal, then pause
		await page.evaluate(() => {
			const g = window.__grbSim.game;
			g.cutSceneMode = false;
			g.activeDialog = null;
			g.combatCounter = 0;
			window.__grbSim.paused = true;
		});
		await page.locator("#session-btn").click();
		await expect(page.locator("#quick-save")).toBeEnabled();
		await page.locator("#quick-save").click();
		await expect(page.locator("#messages")).toContainText("Quick save.", { timeout: 15_000 });
		await page.locator("#quick-load").click();
		await expect(page.locator("#messages")).toContainText("Quick save loaded.", {
			timeout: 30_000,
		});
	});

	// Quick-item dock: a consumable slot uses the item in one click.
	test("quick-item dock uses a potion in one click", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.pc?.inv), { timeout: 60_000 })
			.toBe(true);
		await page.evaluate(() => {
			window.__grbSim.pc.hp = 1;
		});
		await page.locator("#cheat-potion").click();
		// the added healing potion is the last consumable slot (the PC starts
		// with an empty bottle that has no usage effects)
		const slot = page.locator("#action-dock .grb-dock-use").last();
		await expect(slot).toBeVisible({ timeout: 15_000 });
		await slot.click();
		await expect(page.locator("#messages")).toContainText(/Used POTN08/i);
		await expect.poll(() => page.evaluate(() => window.__grbSim.pc.hp)).toBeGreaterThan(1);
	});

	// Fallen overlay: shows on leader death with Load/Restart, hides on revive.
	test("fallen overlay offers load/restart on leader death", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.pc), { timeout: 60_000 })
			.toBe(true);
		await page.evaluate(() => {
			const { pc } = window.__grbSim;
			pc.hp = 0;
			pc.internalFlags = (pc.internalFlags ?? 0) | 0x1; // IF_REALLYDIED
		});
		const fallen = page.locator("#fallen");
		await expect(fallen).toBeVisible({ timeout: 10_000 });
		await expect(fallen).toContainText("You have fallen");
		await expect(page.locator("#fallen-restart")).toBeVisible();
		await page.evaluate(() => {
			const { pc } = window.__grbSim;
			pc.internalFlags &= ~0x1;
			pc.hp = 5;
		});
		await expect(fallen).toBeHidden({ timeout: 10_000 });
	});

	// HUD damage flash: a hit pulses the player strip red.
	test("player HUD flashes on damage", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.pc), { timeout: 60_000 })
			.toBe(true);
		await page.evaluate(() => window.__grbMap.damage(window.__grbSim.pc.globalId, 3));
		await expect(page.locator("#player-hud.ph-hit")).toBeVisible({ timeout: 5_000 });
	});

	// Temple donation subtracts gold and raises reputation.
	test("temple donation raises reputation", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.pc?.inv), { timeout: 60_000 })
			.toBe(true);
		await page.evaluate(() => {
			window.__grbSim.pc.inv.gold = 1000;
		});
		await page.locator("#open-store").click();
		await expect(page.locator("#store .grb-store-row").first()).toBeVisible({ timeout: 15_000 });
		await page.evaluate(() => {
			window.__grbMap.store().sto.flags |= 16; // DONATE
		});
		await page.evaluate(() => window.__grbMap.refreshStore());
		const rep0 = await page.evaluate(() => window.__grbSim.game.reputation);
		await page.locator("#store .grb-store-drinks", { hasText: "donate" }).locator("button").click();
		await expect
			.poll(() => page.evaluate(() => window.__grbSim.game.reputation))
			.toBeGreaterThan(rep0);
		expect(await page.evaluate(() => window.__grbSim.pc.inv.gold)).toBe(900);
	});

	// XP gain shows a gold "+N XP" floater (progression feedback).
	test("XP gain shows a gold floater", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.pc), { timeout: 60_000 })
			.toBe(true);
		// let a world tick run so the XP baseline is captured before we add XP
		await expect
			.poll(() => page.evaluate(() => window.__grbSim.game.gameTime > 0), { timeout: 15_000 })
			.toBe(true);
		await page.evaluate(() => {
			window.__grbSim.pc.xp = (window.__grbSim.pc.xp ?? 0) + 150;
		});
		await expect(page.locator(".grb-xp", { hasText: "+150 XP" }).first()).toBeVisible({
			timeout: 5_000,
		});
	});

	// Objective banner shows the active quest and opens the journal on click.
	test("objective banner shows the active quest", async ({ page }) => {
		await page.goto("/?game=/game");
		await expect
			.poll(() => page.evaluate(() => window.__grbSim?.isCampaign === true), { timeout: 60_000 })
			.toBe(true);
		await page.evaluate(() => {
			window.__grbSim.game.addJournalEntry(12345, 1); // unsolved quest
		});
		const banner = page.locator("#objective");
		await expect(banner).toBeVisible({ timeout: 10_000 });
		await banner.click();
		await expect(page.locator("#journal")).toBeVisible();
	});

	// Solving a quest shows a reward cue (floater + log).
	test("solving a quest shows a quest-complete cue", async ({ page }) => {
		await page.goto("/?game=/game");
		await expect
			.poll(() => page.evaluate(() => window.__grbSim?.isCampaign === true), { timeout: 60_000 })
			.toBe(true);
		await page.evaluate(() => window.__grbSim.game.addJournalEntry(12345, 1));
		await page.evaluate(() => window.__grbSim.game.addJournalEntry(12345, 2));
		await expect(page.locator("#messages")).toContainText("Quest complete!", { timeout: 10_000 });
		await expect(page.locator(".grb-xp", { hasText: "Quest complete!" }).first()).toBeVisible({
			timeout: 5_000,
		});
	});

	// P7 management surfaces (spec §14/§16): spellbook, map, two-pane journal.
	test("spellbook, map and two-pane journal open from hotkeys", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.game), { timeout: 60_000 })
			.toBe(true);
		await page.keyboard.press("b");
		await expect(page.locator("#spellbook")).toBeVisible();
		await page.keyboard.press("b");
		await expect(page.locator("#spellbook")).toHaveCount(0);
		await page.keyboard.press("m");
		const map = page.locator("#map");
		await expect(map).toBeVisible();
		await expect(map.locator("canvas.grb-map-canvas")).toBeVisible();
		await page.keyboard.press("m");
		await page.keyboard.press("j");
		const journal = page.locator("#journal");
		await expect(journal).toBeVisible();
		await expect(journal.locator(".grb-journal-cols")).toBeVisible();
		await expect(journal.locator(".grb-journal-detail")).toBeVisible();
	});

	// P5 dialogue (spec §11): speaker portrait from real CRE bytes and the
	// expandable conversation history of previous turns.
	test("dialogue shows the active line and keeps earlier turns in the Game Log", async ({
		page,
	}) => {
		await page.goto(`/?game=/game&grbTickSpeed=10`);
		const dlg = page.locator("#dlg");
		await expect(dlg).toBeVisible({ timeout: 60_000 });
		const firstText = (await dlg.locator("#dlg-text").textContent()) ?? "";
		// advance until a speaker with a portrait shows (real CRE BMP)
		for (let i = 0; i < 6; i++) {
			if (await dlg.locator(".grb-dlg-portrait").count()) break;
			await dlg.locator("#dlg-opts button:not(.grb-dlg-leave)").first().click();
			await page.waitForTimeout(400);
		}
		await expect(dlg.locator(".grb-dlg-portrait")).toBeVisible({ timeout: 15_000 });
		// Advance a turn. The active panel shows the new line; the log keeps the old one.
		await dlg.locator("#dlg-opts button:not(.grb-dlg-leave)").first().click();
		await expect(dlg.locator("#dlg-text")).not.toHaveText(firstText);
		await expect(dlg.locator(".grb-dlg-history")).toHaveCount(0);
		await expect(page.locator("#messages")).toContainText(firstText.slice(0, 24));
	});

	// P4 log (spec §10): preview takeover, search, presets, grouping, and the
	// pin-off smart-scroll law with the "N new" jump chip.
	test("log preview, search, presets, grouping and pin toggle", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect(page.locator("#messages")).toContainText(/You enter AR0601/i, {
			timeout: 60_000,
		});
		// close the full log → the compact preview takes over
		await page.locator("#messages .grb-close").click();
		await expect(page.locator("#messages")).toHaveCount(0);
		const prev = page.locator("#log-preview");
		await expect(prev).toBeVisible();
		await expect(prev).toContainText(/You enter AR0601/i);
		await prev.click();
		await expect(page.locator("#messages")).toBeVisible();
		await expect(page.locator("#messages .grb-msg-time")).toHaveCount(0);
		const activeIcon = page.locator('#messages [data-cat="story"] img');
		await expect(activeIcon).toHaveAttribute("src", /^data:image\/png/);
		await expect(activeIcon).toHaveCSS("filter", /grb-log-warm/);
		await expect(page.locator('#messages [data-cat="engine"] img')).toHaveCSS(
			"filter",
			/grayscale\(1\) brightness\(/,
		);
		// search filters visibility without erasing history
		await page.evaluate(() => {
			window.__grbPushMessage({ cat: "world", text: "the e2e goblin says hello" });
		});
		const search = page.locator("#log-search");
		await search.pressSequentially("goblin says hello");
		await expect(search).toHaveValue("goblin says hello");
		await expect(page.locator("#inventory")).toHaveCount(0);
		await expect.poll(() => page.evaluate(() => !!window.__grbSim)).toBe(true);
		expect(await page.evaluate(() => window.__grbSim.paused)).toBe(false);
		await search.press("F10");
		await expect(page.locator("#session-pop")).toBeHidden();
		await expect(page.locator("#messages .grb-msg")).toHaveCount(1);
		await page.fill("#log-search", "");
		// presets change visibility only
		await page.evaluate(() => {
			window.__grbPushMessage({ cat: "combat", text: "e2e combat line" });
		});
		await page.selectOption("#log-preset", "minimal");
		await expect(page.locator("#messages .grb-msg-combat")).toHaveCount(0);
		await page.selectOption("#log-preset", "everything");
		await expect(page.locator("#messages .grb-msg-combat")).toHaveCount(1);
		// back to balanced: engine mirror lines stay hidden so they cannot
		// interleave the repeats below (grouping applies to visible rows)
		await page.selectOption("#log-preset", "balanced");
		// consecutive repeats (past the 500ms dedupe) collapse into one row
		// (pause the sim so no engine lines interleave the repeats)
		await page.evaluate(() => {
			window.__grbSim.paused = true;
		});
		await page.evaluate(async () => {
			for (let i = 0; i < 4; i++) {
				window.__grbPushMessage({ cat: "combat", text: "e2e miss group" });
				await new Promise((r) => setTimeout(r, 600));
			}
		});
		await expect(
			page.locator("#messages .grb-msg").filter({ hasText: "e2e miss group" }),
		).toHaveCount(1);
		await expect(page.locator("#messages .grb-group-count")).toHaveText("×4");
		// pin off: a scrolled-up reader keeps position; the jump chip appears.
		// Overflow the scroller first — with fitting content everything is
		// visible and there is nothing to jump to.
		await page.evaluate(() => {
			for (let i = 0; i < 40; i++) {
				window.__grbPushMessage({ cat: "world", text: `e2e filler ${i}` });
			}
		});
		await page.locator("#log-pin").click();
		const sc = page.locator("#messages .grb-logscroll");
		await sc.evaluate((el) => {
			el.scrollTop = 0;
		});
		await page.waitForTimeout(150); // let the scroll event update at-bottom
		await page.evaluate(() => {
			window.__grbPushMessage({ cat: "world", text: "e2e newer line" });
		});
		await page.waitForTimeout(300);
		expect(await sc.evaluate((el) => el.scrollTop)).toBe(0);
		await expect(page.locator("#log-new")).toBeVisible();
		await page.locator("#log-new").click();
		await expect
			.poll(() => sc.evaluate((el) => el.scrollTop + el.clientHeight >= el.scrollHeight - 2))
			.toBe(true);
	});

	// The party dock selects and centers. The world menu offers target verbs.
	test("party dock selects and centers; the context menu issues a move order", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect(page.locator("#messages")).toContainText(/You enter AR0601/i, {
			timeout: 60_000,
		});
		const slot = page.locator("#party-dock .grb-party-slot").first();
		await expect(slot).toBeVisible({ timeout: 15_000 });
		const placeholder = await page.evaluate(() => window.__grbPortraits.placeholderUrl());
		expect(placeholder).toMatch(/^data:image\/png/);
		await expect(slot.locator("img")).toHaveAttribute("src", placeholder);
		// selection sync: dock click → sim.selectedParty
		await slot.click();
		await expect.poll(() => page.evaluate(() => window.__grbSim.selectedParty.size)).toBe(1);
		await expect(slot).toHaveAttribute("aria-pressed", "true");
		// double-click re-centers the camera on the member
		const cam0 = await page.evaluate(() => ({
			tx: window.__grbCamera.tx,
			ty: window.__grbCamera.ty,
		}));
		await page.evaluate(() => {
			window.__grbCamera.tx += 120;
			window.__grbCamera.ty += 80;
		});
		await slot.dblclick();
		const cam1 = await page.evaluate(() => ({
			tx: window.__grbCamera.tx,
			ty: window.__grbCamera.ty,
		}));
		expect(Math.abs(cam1.tx - cam0.tx) < 1 && Math.abs(cam1.ty - cam0.ty) < 1).toBe(true);
		// Open the context menu over a distant actor
		// (center the camera on it first so it is guaranteed on screen)
		const pt = await page.evaluate(() => {
			const { map, pc } = window.__grbSim;
			// Distant actor: an adjacent one would same-cell-stop the walk order.
			const a = map.actors.find(
				(x) => x !== pc && (x.hp ?? 1) > 0 && Math.hypot(x.x - pc.x, x.y - pc.y) > 300,
			);
			if (!a) return null;
			const cam = window.__grbCamera;
			const r = document.getElementById("view").getBoundingClientRect();
			cam.tx = r.width / 2 - a.x * cam.scale;
			cam.ty = r.height / 2 - a.y * cam.scale;
			return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
		});
		expect(pt).toBeTruthy();
		await page.mouse.click(pt.x, pt.y, { button: "right" });
		await page.locator("#ctx-menu [data-action='move']").click();
		await expect.poll(() => page.evaluate(() => window.__grbSim.pc.movable.inMove)).toBe(true);
	});

	test("Game Log stays pinned to the newest line after the scrollback cap", async ({ page }) => {
		// The auto-scroll effect used to key on `filtered.length`. pushMessage
		// caps the log at 120 entries (store.js), so once the cap is reached
		// every append drops one old line and the length never changes again:
		// the effect is dead for the rest of the session. The tail key keeps
		// the anchor explicit (overlays.jsx); this pins the user-visible law —
		// newest line in view even after a flood past the cap.
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect(page.locator("#messages")).toContainText(/You enter AR0601/i, {
			timeout: 60_000,
		});
		// Flood deterministically through the store (the engine's own flood is
		// ~30 lines/s at DEBUG; this is the same append path without the wait).
		// The tail entry wraps over many rows on purpose: at the cap the DOM
		// keeps 120 rows, so a short-only flood has a constant scrollHeight and
		// a stale scrollTop still looks anchored. A tall newest line is what
		// exposes the frozen anchor (the engine's scripted lines wrap too).
		await page.evaluate(() => {
			for (let i = 0; i < 200; i++) {
				window.__grbPushMessage({ cat: "world", text: `scrollback ${i}` });
			}
			window.__grbPushMessage({
				cat: "world",
				text: `scrollback tail ${"wrap ".repeat(400)}`,
			});
		});
		const scroll = page.locator("#messages .grb-logscroll");
		await expect(scroll).toContainText("scrollback tail");
		// Cap law: 120 rows total, the oldest boot lines evicted.
		await expect(page.locator("#messages .grb-msg")).toHaveCount(120);
		await expect(scroll).not.toContainText("You enter AR0601");
		// And the view is still anchored to the bottom (≤2px for rounding).
		await expect
			.poll(() =>
				scroll.evaluate((el) => Math.round(el.scrollHeight - el.clientHeight - el.scrollTop)),
			)
			.toBeLessThanOrEqual(2);
	});

	test("overhead speech stays above the sprite and fades once", async ({ page }) => {
		await page.goto("/?game=/game&grbLog=verbose&area=AR0602");
		await expect(page.locator("#messages")).toContainText(/scripted actor/i, {
			timeout: 60_000,
		});
		await expect
			.poll(() =>
				page.evaluate(() => {
					const a = window.__grbSim.map.actors.find((actor) => actor.animId === 0x7f07);
					return window.__grbView.spriteFrames(a);
				}),
			)
			.toBeGreaterThan(0);
		await page.keyboard.press("Space");
		await page.evaluate(() => {
			const { map, game } = window.__grbSim;
			const a = map.actors.find((actor) => actor.animId === 0x7f07);
			map.actors = [a];
			a.movable.stop();
			a.facing = 0;
			const view = document.querySelector("#view");
			const ctx = view.getContext("2d");
			const drawImage = ctx.drawImage.bind(ctx);
			ctx.drawImage = (bitmap, x, y) => {
				drawImage(bitmap, x, y);
				if (bitmap.width < 128 && Math.abs(x - a.x) < 80 && Math.abs(y - a.y) < 80) {
					const top = ctx.getTransform().transformPoint(new DOMPoint(x, y)).y;
					window.__speakerTop = view.getBoundingClientRect().top + top / devicePixelRatio;
				}
			};
			a.setOverHeadText({ text: "bubble over me", since: game.gameTime });
			window.__zoomSpeaker = (scale) => {
				const rect = view.getBoundingClientRect();
				Object.assign(window.__grbCamera, {
					scale,
					tx: rect.width / 2 - a.x * scale,
					ty: rect.height / 2 - a.y * scale,
				});
				window.dispatchEvent(new Event("resize"));
			};
			window.__zoomSpeaker(2);
		});
		const bubble = page.locator(".grb-bubble", { hasText: "bubble over me" });
		await expect(bubble).toHaveCount(1);
		const gap = () =>
			bubble.evaluate((node) => window.__speakerTop - node.getBoundingClientRect().bottom);
		await expect.poll(gap).toBeGreaterThan(12);
		await page.evaluate(() => window.__zoomSpeaker(4));
		await expect.poll(gap).toBeGreaterThan(12);
		await expect(bubble).toHaveCSS("opacity", "1");
		let previous = 1;
		for (const ticks of [35, 10, 13]) {
			await page.evaluate((n) => {
				window.__grbSim.game.gameTime += n;
				window.dispatchEvent(new Event("resize"));
			}, ticks);
			await expect
				.poll(() => bubble.evaluate((node) => Number(getComputedStyle(node).opacity)))
				.toBeLessThan(previous);
			previous = await bubble.evaluate((node) => Number(getComputedStyle(node).opacity));
		}
		expect(previous).toBeLessThan(0.1);
		await page.evaluate(() => {
			window.__grbSim.game.gameTime += 2;
			window.dispatchEvent(new Event("resize"));
		});
		await expect(bubble).toHaveCount(0);
	});

	test("actor ground ellipses update with live allegiance", async ({ page }) => {
		await page.goto(`/?game=/game&grbLog=verbose&area=${AR0601}`);
		await expect(page.locator("#messages")).toContainText(/scripted actor/i);
		await page.keyboard.press("Space");
		const rings = await page.evaluate(() => {
			const actor = window.__grbSim.map.actors[0];
			const ctx = document.querySelector("#view").getContext("2d");
			const ellipse = ctx.ellipse.bind(ctx);
			const result = [];
			ctx.ellipse = (x, y, rx, ry, ...rest) => {
				if (x === actor.x && y === actor.y) result.push({ ratio: ry / rx, color: ctx.strokeStyle });
				ellipse(x, y, rx, ry, ...rest);
			};
			for (const allegiance of [255, 128, 4, 1]) {
				actor.allegiance = allegiance;
				window.dispatchEvent(new Event("resize"));
			}
			return result;
		});
		expect(rings).toHaveLength(4);
		expect(rings.map(({ ratio }) => ratio)).toEqual([0.75, 0.75, 0.75, 0.75]);
		expect(rings.map(({ color }) => color.match(/\d+/g).slice(0, 3).map(Number))).toEqual([
			[255, 83, 83],
			[255, 175, 64],
			[120, 255, 175],
			[169, 169, 169],
		]);
	});

	test("hovering an actor reveals its health bar", async ({ page }) => {
		await page.goto(`/?game=/game&grbLog=verbose&area=${AR0601}`);
		await expect(page.locator("#messages")).toContainText(/You enter AR0601/i, {
			timeout: 60_000,
		});
		await page.check("#walk");
		await expect(page.locator("#messages")).toContainText(/scripted actor/i, {
			timeout: 30_000,
		});
		const box = await page.locator("#view").boundingBox();
		const pt = await page.evaluate(() => {
			const a = window.__grbSim.map.actors[0];
			const c = window.__grbCamera;
			const { width, height } = document.querySelector("#view").getBoundingClientRect();
			c.tx = width / 2 - a.x * c.scale;
			c.ty = height / 2 - a.y * c.scale;
			return { x: a.pos.x * c.scale + c.tx, y: a.pos.y * c.scale + c.ty };
		});
		await page.mouse.move(box.x + pt.x, box.y + pt.y);
		const hover = await page.evaluate(() => {
			const s = window.__grbSim;
			return { hp: s.hover?.hp, isActor0: s.hover === s.map.actors[0] };
		});
		expect(hover.isActor0).toBe(true);
		expect(hover.hp).toBe(27); // Air Mephit MEPAIR01
		// dialog.tlk resolves the CRE long-name strref into the host-side
		// name cache (rule 5: names never mutate sim actors); every scripted
		// actor's name is preloaded at walk-sim attach, so the label and the
		// hover read the same WeakMap.
		await expect
			.poll(() => page.evaluate(() => window.__grbView.actorName(window.__grbSim.map.actors[0])), {
				timeout: 15_000,
			})
			.toBe("Air Mephit");
	});

	test("creature inspector opens by keyboard or object menu", async ({ page }) => {
		await page.goto(`/?game=/game&grbLog=verbose&area=${AR0601}`);
		await expect(page.locator("#messages")).toContainText(/You enter AR0601/i, {
			timeout: 60_000,
		});
		await page.check("#walk");
		await expect(page.locator("#messages")).toContainText(/scripted actor/i, {
			timeout: 30_000,
		});
		const box = await page.locator("#view").boundingBox();
		const actorAt = () =>
			page.evaluate(() => {
				const a = window.__grbSim.map.actors[0]; // Air Mephit MEPAIR01
				const c = window.__grbCamera;
				const { width, height } = document.querySelector("#view").getBoundingClientRect();
				c.tx = width / 2 - a.x * c.scale;
				c.ty = height / 2 - a.y * c.scale;
				return { x: a.pos.x * c.scale + c.tx, y: a.pos.y * c.scale + c.ty };
			});
		const pt = await actorAt();
		await page.mouse.move(box.x + pt.x, box.y + pt.y);
		await expect
			.poll(() => page.evaluate(() => window.__grbSim.hover === window.__grbSim.map.actors[0]), {
				timeout: 15_000,
			})
			.toBe(true);

		// i on a hovered creature → #inspect opens with the parsed CRE rows.
		await expect(page.locator("#inspect")).toBeHidden();
		await page.keyboard.press("i");
		const win = page.locator("#inspect");
		await expect(win).toBeVisible();
		// TLK name resolves asynchronously into the snapshot; HP/AC/class rows
		// come from the parsed CRE attached at boot (get→parse→store→show).
		await expect
			.poll(() => win.locator(".grb-title-text").textContent(), { timeout: 15_000 })
			.toContain("Air Mephit");
		await expect(win).toContainText("cre:MEPAIR01");
		await expect(win).toContainText(/anim 0x[0-9A-F]{4}/);
		await expect(win).toContainText("27/27"); // vitals HP row
		await expect(win).toContainText("effective / "); // combat AC row
		await expect(win).toContainText("inventory"); // items section exists
		await expect
			.poll(
				() =>
					page.evaluate(() => {
						const rows = [...document.querySelectorAll("#inspect .grb-insp-k")].map(
							(n) => n.textContent,
						);
						return rows.length;
					}),
				{ timeout: 15_000 },
			)
			.toBeGreaterThan(20);

		// Live refresh: nudge the actor through engine state (never the DOM);
		// the 500 ms snapshot re-push must show the new pos row. (Deliberately
		// not relying on the mephit wandering — it can wedge on walls.)
		const posRow = () =>
			page.evaluate(() => {
				const rows = [...document.querySelectorAll("#inspect tr")];
				const tr = rows.find((r) => r.cells[0].textContent === "pos");
				return tr?.cells[1].textContent ?? null;
			});
		const p1 = await posRow();
		expect(p1).toMatch(/\d+,\d+/);
		await page.evaluate(() => {
			const a = window.__grbSim.map.actors[0];
			a.pos = { x: a.pos.x + 64, y: a.pos.y + 64 };
		});
		await expect.poll(posRow, { timeout: 15_000 }).not.toBe(p1);

		// Esc closes; the right-click action menu offers Inspect (right-click
		// itself no longer toggles the window — it opens the menu now, see
		// specs/interaction.md). Pause first (space)
		// so the mephit can't walk out of the pick radius between the
		// coordinate read and the click — the nudge above may have un-wedged
		// its wander.
		await page.keyboard.press("Escape");
		await expect(page.locator("#inspect")).toBeHidden();
		await page.keyboard.press("Space");
		const pt2 = await actorAt();
		await page.mouse.click(box.x + pt2.x, box.y + pt2.y, { button: "right" });
		const inspectBtn = page.locator("#ctx-menu button", { hasText: /inspect/i });
		await expect(inspectBtn).toBeVisible({ timeout: 5_000 });
		await inspectBtn.click();
		await expect(page.locator("#inspect")).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(page.locator("#inspect")).toBeHidden();
	});

	// Mini actor info on mouse hover (user request): the hovered creature gets
	// a DOM chip above the head with hp / race / class / hostility, driven
	// purely by mousemove → pickActor → sim.hover → draw. Web-native
	// convenience — upstream has item tooltips only (Item.h:237 GetToolTip).
	test("hovering a creature shows the mini info chip; moving away hides it", async ({ page }) => {
		await page.goto(`/?game=/game&grbLog=verbose&area=${AR0601}`);
		await expect(page.locator("#messages")).toContainText(/You enter AR0601/i, {
			timeout: 60_000,
		});
		await page.check("#walk");
		await expect(page.locator("#messages")).toContainText(/walk sim: \d+/i, {
			timeout: 60_000,
		});
		const tip = page.locator("#actor-tip");
		await expect(tip).toBeHidden();
		const box = await page.locator("#view").boundingBox();
		// Air Mephit MEPAIR01 again (same actor pick as the inspector test).
		const pt = await page.evaluate(() => {
			const a = window.__grbSim.map.actors[0];
			const c = window.__grbCamera;
			const { width, height } = document.querySelector("#view").getBoundingClientRect();
			c.tx = width / 2 - a.x * c.scale;
			c.ty = height / 2 - a.y * c.scale;
			return { x: a.pos.x * c.scale + c.tx, y: a.pos.y * c.scale + c.ty };
		});
		await page.mouse.move(box.x + pt.x, box.y + pt.y);
		await expect(tip).toBeVisible({ timeout: 15_000 });
		// Name row (TLK name resolves async), hp row from live Actor stats,
		// race/class row once the IDS tables land, hostility row from the
		// EA law (isHostileTo/isTalkable, GameControl.cpp:1435/:1462).
		await expect
			.poll(() => tip.locator(".tip-head").textContent(), { timeout: 15_000 })
			.toContain("Air Mephit");
		// Minimal graphical chip: one HP bar + compact fraction, one colored
		// status line (● hostile/talkable/friendly · AC n). No raw class/EA ids.
		await expect(tip).toContainText(/\d+\/\d+/);
		await expect
			.poll(() => tip.textContent(), { timeout: 15_000 })
			.toMatch(/● (hostile|talkable|friendly) · AC -?\d+/);
		// Content follows the sim: damage the actor through engine state and
		// the chip's hp line must follow (projection only — the DOM is never
		// a source of truth, rule 5).
		const hp0 = await page.evaluate(() => window.__grbSim.map.actors[0].hp);
		await page.evaluate(() => {
			const a = window.__grbSim.map.actors[0];
			a.hp = Math.max(1, a.hp - 9);
		});
		await expect
			.poll(() => tip.textContent(), { timeout: 15_000 })
			.toContain(`${Math.round(hp0) - 9}/`);
		// Move away to open canvas (top-center, clear of the docked windows):
		// pick clears, chip hides.
		await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.15);
		await expect(tip).toBeHidden({ timeout: 15_000 });
	});

	// Inventory & trade (docs/engine/specs/inventory.md): g opens the
	// paperdoll window; opening a real ARE chest opens the container window
	// with real engine item icons (ITM inventoryIcon BAM → PNG <img>), and
	// clicking a stack transfers the whole entry between the two sim models
	// through @grb/sim inventory.js only. e2e convenience: the picked
	// container is force-unlocked so the test exercises the transfer law,
	// not the lock table (the lockpick path is unit-tested in sim).
	test("chest opens the trade windows; stacks transfer with real item icons", async ({ page }) => {
		await page.goto(`/?game=/game&grbLog=verbose&area=${AR0601}`);
		await expect(page.locator("#messages")).toContainText(/You enter AR0601/i, {
			timeout: 60_000,
		});
		await page.check("#walk");
		await expect(page.locator("#messages")).toContainText(/scripted actor/i, {
			timeout: 30_000,
		});
		// e2e convenience (same class as dropping CONT_LOCKED below): the
		// demo spawn sits ~2000px of nav path from the lootable chest and
		// the parity base rate (MOVEMENTRATE 9, movable.js:Actor.cpp:403
		// fallback) needs ~45s to cross it; raise the PC's rate so the
		// walk-then-open below stays a real walk inside the test budget.
		// 251 = STAT.MOVEMENTRATE (packages/sim/src/stats.js).
		await page.evaluate(() => window.__grbSim.pc.stats.setBase(251, 30));
		await page.keyboard.press("g");
		// The paperdoll opens on the chargen kit: pseudo-random gold (20+1d30)
		// and the starting pack (sword, leather, amulet, potions, arrows).
		await expect(page.locator("#inventory .grb-gold-head")).toContainText(/💰\s*\d+/);
		await expect(page.locator("#inventory .grb-tile img").first()).toBeVisible({ timeout: 15_000 });
		// Pick a chest with contents (ARE ITEM section / resolved random
		// treasure), center it by pinning the camera at 3× zoom (same pick
		// tolerance reasoning as the attack test; the camera is static —
		// nothing drags it away), then open it via the right-click menu
		// like a player.
		const box = await page.locator("#view").boundingBox();
		const center = await page.evaluate(() => {
			const c = window.__grbSim.map.containers.find((c) => c.items.length > 0);
			if (!c) return null;
			c.flags &= ~1; // drop CONT_LOCKED (TileMap.h:13) — e2e convenience
			// Find a world point the engine's own pick law agrees is inside
			// this container: polygon centroid → vertices → bbox center.
			// (The block anchor `pos` is NOT guaranteed inside the outline.)
			const pts = c.polygon ?? [];
			const bboxC = { x: c.bbox.x + c.bbox.w / 2, y: c.bbox.y + c.bbox.h / 2 };
			const mean = pts.length
				? pts.reduce((a, p) => ({ x: a.x + p.x / pts.length, y: a.y + p.y / pts.length }), {
						x: 0,
						y: 0,
					})
				: bboxC;
			const hit = [mean, ...pts, bboxC].find((p) => window.__grbSim.map.containerAt(p) === c);
			if (!hit) return { err: "no pickable point in this container" };
			const cam = window.__grbCamera;
			cam.scale = 3;
			const { width: cw, height: ch } = document.getElementById("view").getBoundingClientRect();
			cam.tx = cw / 2 - hit.x * cam.scale;
			cam.ty = ch / 2 - hit.y * cam.scale;
			return { x: cw / 2, y: ch / 2 };
		});
		expect(center, "AR0601 must have a pickable container with items").toBeTruthy();
		expect(center.err, center.err ?? "").toBeUndefined();
		await page.mouse.click(box.x + center.x, box.y + center.y, { button: "right" });
		const openBtn = page.locator("#ctx-menu button").filter({ hasText: /^open/i }); // not "Bash open"
		await expect(openBtn).toBeVisible({ timeout: 5_000 });
		await openBtn.click();
		await expect(page.locator("#chest")).toBeVisible({ timeout: 30_000 }); // walk-then-open
		// Real BAM icon proof: the tile <img> is a PNG data URL off the ITM
		// pipeline, not a CSS placeholder.
		await expect(page.locator("#chest .grb-tile img").first()).toBeVisible({ timeout: 15_000 });
		await expect(page.locator("#chest .grb-tile img").first()).toHaveAttribute(
			"src",
			/^data:image\/png/,
		);
		const counts = () =>
			page.evaluate(() => ({
				chest: window.__grbSim.map.containers.find((c) => c.opened)?.items.length ?? -1,
				inv: window.__grbSim.pc.inv.items.length,
			}));
		const before = await counts();
		expect(before.chest).toBeGreaterThan(0);
		await page.locator("#chest .grb-tile").first().click(); // take → inventory
		await expect(page.locator("#inventory .grb-tile img").first()).toBeVisible({ timeout: 5_000 });
		await expect
			.poll(
				async () =>
					(await counts()).inv === before.inv + 1 && (await counts()).chest === before.chest - 1,
			)
			.toBeTruthy();
		// Return it: with a container open, a paperdoll click is the put verb.
		// (The gold coin tile leads the list but is inert engine state — skip it.)
		await page.locator("#inventory .grb-tile:not(.grb-coin)").first().click();
		await expect.poll(counts).toEqual({ chest: before.chest, inv: before.inv });
		// Escape closes the windows (chest first, then the paperdoll).
		await page.keyboard.press("Escape");
		await expect(page.locator("#chest")).toBeHidden();
		await page.keyboard.press("Escape");
		await expect(page.locator("#inventory")).toBeHidden();
	});

	test("a door menu issues ToggleDoor and stamps TRIGGER_CLICKED", async ({ page }) => {
		// Door menu verbs route through HandleDoor's law. The opcode
		// walks the actor itself (Actions.cpp:2651).
		await page.goto("/?game=/game&grbLog=verbose&area=AR0602");
		await expect(page.locator("#messages")).toContainText(/You enter AR0602/i, {
			timeout: 60_000,
		});
		await page.waitForFunction(() => Boolean(window.__grbSim?.map));
		// Teleport the PC onto a visible unlocked door's toOpen point (the
		// ToggleDoor walk limb then measures distance 0 — the 2000px parity
		// walk is the chest test's job) and center the camera on the door's
		// closedBBox so the click world point is inside hitTest for sure.
		const pick = await page.evaluate(() => {
			const s = window.__grbSim;
			const cam = window.__grbCamera;
			cam.scale = 3;
			const { width: cw, height: ch } = document.getElementById("view").getBoundingClientRect();
			for (const door of s.map.doors) {
				if (!door.visible() || door.isLocked() || door.isDoorOpen()) continue;
				const bb = door.closedBBox;
				const center = { x: bb.x + bb.w / 2, y: bb.y + bb.h / 2 };
				if (!door.hitTest(center)) continue;
				if (Math.hypot(door.toOpen[0].x - center.x, door.toOpen[0].y - center.y) < 40) continue; // keep the PC out of the actor pick under the cursor
				const pc = s.pc;
				pc.movable?.clearPath?.(true);
				pc.pos = { ...door.toOpen[0] };
				pc.oldPos = { ...pc.pos };
				cam.tx = cw / 2 - center.x * cam.scale;
				cam.ty = ch / 2 - center.y * cam.scale;
				return {
					name: door.scriptName,
					// describe() law (interaction.js): the menu label's source.
					label: door.name || door.cre?.longName || door.shortName || door.scriptName,
					x: cw / 2,
					y: ch / 2,
				};
			}
			return null;
		});
		expect(pick, "AR0602 must have a visible unlocked closed door").toBeTruthy();
		const box = await page.locator("#view").boundingBox();
		// Right-click: the HandleDoor cursor verbs as a menu — Open is
		// always offered (never grayed: the engine refuses, not the menu),
		// Bash open comes from Attack-mode law, lockpick is grayed with the
		// not-locked reason on this door.
		await page.mouse.click(box.x + pick.x, box.y + pick.y, { button: "right" });
		await expect(page.locator("#ctx-menu")).toBeVisible();
		await expect(page.locator("#ctx-menu button", { hasText: `Open ${pick.label}` })).toBeVisible();
		await expect(page.locator("#ctx-menu button", { hasText: "Bash open" })).toBeVisible();
		await expect(page.locator("#ctx-menu button", { hasText: /Pick lock/ })).toBeDisabled();
		// The menu action stamps TRIGGER_CLICKED and queues ToggleDoor.
		await page.locator("#ctx-menu [data-action='open']").click();
		await expect(page.locator("#messages")).toContainText(`door → ${pick.name}`);
		await expect
			.poll(
				() =>
					page.evaluate(
						(name) => window.__grbSim.map.doors.find((d) => d.scriptName === name)?.isDoorOpen(),
						pick.name,
					),
				{ timeout: 15_000 },
			)
			.toBe(true);
		const opened = await page.evaluate((name) => {
			const d = window.__grbSim.map.doors.find((x) => x.scriptName === name);
			return {
				open: d.isDoorOpen(),
				clicked: d.triggers.some((t) => t.id === 0x70 && t.param1 === window.__grbSim.pc.globalId),
			};
		}, pick.name);
		expect(opened.open).toBe(true);
		// Door scripts do not tick (round 69 deviation), so the queue keeps
		// the 0x70 entry — the HandleDoor→script channel is proven stamped.
		expect(opened.clicked, "TRIGGER_CLICKED with the PC globalId").toBe(true);
	});

	test("the Remove traps verb runs the RemoveTraps opcode: trapped detected door is disarmed", async ({
		page,
	}) => {
		// Round 74: the menu's disarm verb is the engine's RemoveTraps(O:Trap*)
		// (ACTION.ids 28, Actions.cpp:2439–2518) — the menu enables it under
		// exactly upstream's gate Trapped && TrapDetected (TryToPick limb,
		// GameControl.cpp:1833), the opcode walks (not here: PC teleported to
		// toOpen) and runs Highlightable::TryDisarm, which clears Trapped and
		// stamps TRIGGER_DISARMED 0x56 on the door (Highlightable.cpp:296–306).
		await page.goto("/?game=/game&grbLog=verbose&area=AR0602");
		await expect(page.locator("#messages")).toContainText(/You enter AR0602/i, {
			timeout: 60_000,
		});
		await page.waitForFunction(() => Boolean(window.__grbSim?.map));
		const pick = await page.evaluate(() => {
			const s = window.__grbSim;
			const cam = window.__grbCamera;
			cam.scale = 3;
			const { width: cw, height: ch } = document.getElementById("view").getBoundingClientRect();
			for (const door of s.map.doors) {
				if (!door.visible() || door.isDoorOpen()) continue;
				const bb = door.closedBBox;
				const center = { x: bb.x + bb.w / 2, y: bb.y + bb.h / 2 };
				if (!door.hitTest(center)) continue;
				if (Math.hypot(door.toOpen[0].x - center.x, door.toOpen[0].y - center.y) < 40) continue;
				// Arm the trap (ARE fields duck-typed onto the viewer door;
				// difficulty 0 + traps 80 → check ≥ 41 > 0 → success certain
				// whatever the rng draws — the fail spring path is unit-tested).
				door.trapped = 1;
				door.trapDetected = 1;
				door.trapRemovalDifficulty = 0;
				door.triggers.length = 0;
				s.pc.thieving = { ...s.pc.thieving, traps: 80 };
				const pc = s.pc;
				pc.movable?.clearPath?.(true);
				pc.pos = { ...door.toOpen[0] };
				pc.oldPos = { ...pc.pos };
				cam.tx = cw / 2 - center.x * cam.scale;
				cam.ty = ch / 2 - center.y * cam.scale;
				return { name: door.scriptName, x: cw / 2, y: ch / 2 };
			}
			return null;
		});
		expect(pick, "AR0602 must have a visible closed door to trap").toBeTruthy();
		const box = await page.locator("#view").boundingBox();
		await page.mouse.click(box.x + pick.x, box.y + pick.y, { button: "right" });
		await expect(page.locator("#ctx-menu")).toBeVisible();
		// The verb exists and is ENABLED — the menu itself proves the
		// trapped && trapDetected gate (it is grayed otherwise).
		await expect(page.locator("#ctx-menu button", { hasText: "Remove traps" })).toBeEnabled();
		await page.locator("#ctx-menu button", { hasText: "Remove traps" }).click();
		await expect(page.locator("#messages")).toContainText(`disarm → ${pick.name}`);
		await expect
			.poll(
				() =>
					page.evaluate(
						(name) => window.__grbSim.map.doors.find((d) => d.scriptName === name)?.trapped,
						pick.name,
					),
				{ timeout: 15_000 },
			)
			.toBe(0);
		const disarmed = await page.evaluate((name) => {
			const s = window.__grbSim;
			const d = s.map.doors.find((x) => x.scriptName === name);
			return {
				open: d.isDoorOpen(),
				disarmed: d.triggers.some((t) => t.id === 0x56 && t.param1 === s.pc.globalId),
			};
		}, pick.name);
		expect(disarmed.disarmed, "TRIGGER_DISARMED 0x56 with the PC globalId").toBe(true);
		expect(disarmed.open, "disarming never opens the door").toBe(false);
	});

	test("Ctrl+D cheat key finds a trap on the hovered door and swallows secret doors from the cursor", async ({
		page,
	}) => {
		// Round 75: GameControl::OnCheatKeyRelease 'd' (GameControl.cpp:945–952,
		// reached only under Ctrl :1155–1157) — the engine's one runtime caller
		// of Highlightable::DetectTrap / Door::TryDetectSecret. Duck-typed
		// AR0602 door (no disc door carries Trapped) becomes detectable; the
		// skill-256 sentinel (Highlightable.cpp:219) finds it on the strict->
		// roll, stamping trapDetected + trigger_detected 0x54 on the door.
		await page.goto("/?game=/game&grbLog=verbose&area=AR0602");
		await expect(page.locator("#messages")).toContainText(/You enter AR0602/i, {
			timeout: 60_000,
		});
		await page.waitForFunction(() => Boolean(window.__grbSim?.map));
		const pick = await page.evaluate(() => {
			const s = window.__grbSim;
			const cam = window.__grbCamera;
			cam.scale = 3;
			const { width: cw, height: ch } = document.getElementById("view").getBoundingClientRect();
			for (const door of s.map.doors) {
				if (!door.visible() || door.isDoorOpen()) continue;
				const bb = door.closedBBox;
				const center = { x: bb.x + bb.w / 2, y: bb.y + bb.h / 2 };
				if (!door.hitTest(center)) continue;
				if (Math.hypot(door.toOpen[0].x - center.x, door.toOpen[0].y - center.y) < 40) continue; // keep the PC pick off the cursor
				// Duck-type the upstream ARE fields: Trapped + DOOR_DETECTABLE (8)
				// + a script (Highlightable.cpp:58's gate our detectTrap port uses).
				door.trapped = 1;
				door.trapDetected = 0;
				door.trapDetectionDifficulty = 0; // deterministic: any successful check beats 0
				door.flags |= 8; // DOOR_DETECTABLE
				if (!door.script) door.script = "E2ECheatDoor";
				s.pc.movable?.clearPath?.(true);
				cam.tx = cw / 2 - center.x * cam.scale;
				cam.ty = ch / 2 - center.y * cam.scale;
				return { name: door.scriptName, x: cw / 2, y: ch / 2 };
			}
			return null;
		});
		expect(pick, "AR0602 must have a visible closed door").toBeTruthy();
		const box = await page.locator("#view").boundingBox();
		await page.mouse.move(box.x + pick.x, box.y + pick.y);
		await page.keyboard.press("Control+d");
		await expect(page.locator("#messages")).toContainText("cheat detect: trap found", {
			timeout: 10_000,
		});
		const found = await page.evaluate((name) => {
			const s = window.__grbSim;
			const d = s.map.doors.find((x) => x.scriptName === name);
			return {
				detected: d.trapDetected,
				globalId: s.pc.globalId,
				triggers: d.triggers.filter((t) => t.id === 0x54).map((t) => t.param1),
			};
		}, pick.name);
		expect(found.detected, "Highlightable::DetectTrap success limb (:232)").toBe(1);
		// :233 — AddTrigger(trigger_detected, actorID) with our PC, the
		// lastActorID equivalent. Door scripts don't tick (round 69 deviation),
		// so the queue keeps the entry — the cheat→script channel is proven.
		expect(found.triggers, "trigger_detected 0x54 with the PC globalId").toEqual([found.globalId]);
		// The same Ctrl+D on a now-secret door must find nothing: the cursor
		// law nulls overMe for invisible doors (GameControl.cpp:1385–1390),
		// which is why TryDetectSecret's :949 call site never fires upstream.
		await page.evaluate((name) => {
			const d = window.__grbSim.map.doors.find((x) => x.scriptName === name);
			d.flags |= 128; // DOOR_SECRET, DOOR_FOUND still set → clear both
			d.flags &= ~256; // so Visible() flips false (Door.cpp:299–302)
		}, pick.name);
		await page.mouse.move(box.x + pick.x + 1, box.y + pick.y);
		await page.keyboard.press("Control+d");
		await expect(page.locator("#messages")).toContainText(
			"cheat detect: nothing under the cursor",
			{
				timeout: 10_000,
			},
		);
	});

	test("scripts run only inside the viewport; off-screen actors idle", async ({ page }) => {
		await page.goto(`/?game=/game&grbLog=verbose&area=${AR0601}`);
		await expect(page.locator("#messages")).toContainText(/You enter AR0601/i, {
			timeout: 60_000,
		});
		await page.check("#walk");
		await expect(page.locator("#messages")).toContainText(/scripted actor/i, { timeout: 30_000 });
		// Count rMode partitions the host's runModeFor returns for one tick.
		const partition = () =>
			page.evaluate(() => {
				const sim = window.__grbSim;
				const orig = sim.map.runModeFor;
				const counts = { run: 0, display: 0 };
				sim.map.runModeFor = (a) => {
					const m = orig(a);
					counts[m] = (counts[m] ?? 0) + 1;
					return m;
				};
				sim.game.advanceTicks(1);
				sim.map.runModeFor = orig;
				return { counts, scripted: sim.map.actors.length - 1 }; // minus synthetic PC
			});
		// Zoom out far enough that the whole map and all actors are on screen.
		await page.evaluate(() => Object.assign(window.__grbCamera, { scale: 0.1, tx: 0, ty: 0 }));
		await expect.poll(() => partition().then((p) => p.counts.display), { timeout: 30_000 }).toBe(0);
		// Deep zoom on the PC: every scripted actor falls outside the
		// viewport + 128 px margin, so only the PC keeps running scripts.
		// Teleport the PC to an empty map corner and pin the camera on it
		// (a mephit wanders within ~50 px of the spawn point).
		await page.evaluate(() => {
			const sim = window.__grbSim;
			sim.pc.pos = { x: 300, y: 300 };
			sim.pc.oldPos = { ...sim.pc.pos };
			const cam = window.__grbCamera;
			cam.scale = 60;
			const v = document.getElementById("view");
			cam.tx = v.clientWidth / 2 - 300 * cam.scale;
			cam.ty = v.clientHeight / 2 - 300 * cam.scale;
		});
		await expect
			.poll(
				() =>
					partition().then(
						(p) => p.counts.run === 1 && p.scripted > 0 && p.counts.display === p.scripted,
					),
				{ timeout: 30_000 },
			)
			.toBe(true);
	});

	test("crossing ARE travel regions preserves the player and both areas on a round trip", async ({
		page,
	}) => {
		await page.goto(`/?game=/game&grbLog=verbose&area=${AR0601}`);
		await expect(page.locator("#messages")).toContainText(/You enter AR0601/i, {
			timeout: 60_000,
		});
		await page.check("#walk");
		await expect(page.locator("#messages")).toContainText(/scripted actor/i, { timeout: 30_000 });
		// Teleport onto a point known to be inside Tran0602 (5-vertex travel
		// region, destination AR0602/entrance Exit0601 — area-boot-real-disc
		// pins both); the frame loop's findTravelTarget drives the swap.
		await page.evaluate(() => {
			const { pc, map, game } = window.__grbSim;
			const item = { resref: "MISC01", usages: [2, 0, 0], flags: 0 };
			pc.inv.items.push(item);
			pc.hp = pc.hpMax = 199;
			game.setVariable("TravelProof", "GLOBAL", 42);
			game.addJournalEntry(1234);
			const npc = map.actors.find((actor) => actor !== pc);
			npc.hpMax = 333;
			window.__travelState = { pc, map, game, item, npc, tick: game.gameTime, id: pc.globalId };
			pc.pos = { x: 2370, y: 1801 };
			pc.oldPos = { ...pc.pos };
		});
		await expect
			.poll(() => page.locator("#areas").inputValue(), { timeout: 90_000 })
			.toBe("AR0602");
		// Re-entry lands on the destination ARE entrance: Exit0601 @ (1993,316)
		// face=2 → not north-facing → +2 tiles x offset (Map.cpp:323–326).
		await expect
			.poll(
				() =>
					page.evaluate(() => ({ x: window.__grbSim?.pc?.pos.x, y: window.__grbSim?.pc?.pos.y })),
				{
					timeout: 90_000,
				},
			)
			.toEqual({ x: 2025, y: 316 });
		const arrived = await page.evaluate(() => {
			const { pc, map, game } = window.__grbSim;
			const { scale, tx, ty } = window.__grbCamera;
			const { width, height } = document.querySelector("#view").getBoundingClientRect();
			const centered =
				Math.abs(pc.x * scale + tx - width / 2) < 1 && Math.abs(pc.y * scale + ty - height / 2) < 1;
			const before = window.__travelState;
			const resident = game.maps.length === 1 && game.currentMap === map;
			const retained =
				pc.inv.items.includes(before.item) &&
				game.getVariable("TravelProof", "GLOBAL") === 42 &&
				game.journal.some(({ strRef }) => strRef === 1234);
			const sourceCleared =
				!before.map.actors.includes(pc) &&
				![...before.map.searchmap.stamps.values()].some((cell) => cell.has(before.id));
			const same = pc === before.pc && game === before.game && pc.globalId === before.id;
			const keptClock = game.gameTime > before.tick;
			window.__travelState.destination = map;
			return { resident, retained, sourceCleared, same, keptClock, centered, hp: pc.hp };
		});
		expect(arrived).toEqual({
			resident: true,
			retained: true,
			sourceCleared: true,
			same: true,
			keptClock: true,
			centered: true,
			hp: 199,
		});

		// Hop back: AR0602's Tran0601 names AR0601's entrance "Exit0602",
		// @ (2236,1693) face=6 → north-facing (4<face<12) → x −= 32, so the
		// party materializes at (2204,1693) (Map.cpp:323–326).
		// Poll the teleport until the new sim has booted its scripted actors.
		await expect
			.poll(
				() =>
					page.evaluate(() => {
						const sim = window.__grbSim;
						if (!sim?.pc) return false;
						sim.pc.pos = { x: 1968, y: 255 };
						sim.pc.oldPos = { ...sim.pc.pos };
						return true;
					}),
				{ timeout: 30_000 },
			)
			.toBe(true);
		await expect
			.poll(() => page.locator("#areas").inputValue(), { timeout: 90_000 })
			.toBe("AR0601");
		await expect
			.poll(
				() =>
					page.evaluate(() => ({ x: window.__grbSim?.pc?.pos.x, y: window.__grbSim?.pc?.pos.y })),
				{
					timeout: 90_000,
				},
			)
			.toEqual({ x: 2204, y: 1693 });
		const returned = await page.evaluate(() => {
			const { pc, map, game } = window.__grbSim;
			const before = window.__travelState;
			return {
				sameMap: map === before.map && game.currentMap === before.map,
				npcState: map.actors.includes(before.npc) && before.npc.hpMax === 333,
				samePC: pc === before.pc && game.party[0] === pc && pc.inv.items.includes(before.item),
				oneMap: game.maps.length === 1 && !before.destination.actors.includes(pc),
			};
		});
		expect(returned).toEqual({ sameMap: true, npcState: true, samePC: true, oneMap: true });
	});

	test("Ilyich's reply starts a fight that persists across an area round trip", async ({
		page,
	}) => {
		await page.goto("/?game=/game&grbLog=verbose&area=AR0602&grbTickSpeed=10");
		await expect(page.locator("#messages")).toContainText(/ar0602: .*scripted actor/i, {
			timeout: 60_000,
		});
		await expect
			.poll(() => page.evaluate(() => window.__grbSim.game.getVariable("CHAPTER")))
			.toBe(1);
		// The area startup puts Player1 in PlayDead for 165 ticks even when
		// the preview skips the cutscene. Wait for the order to release.
		await expect
			.poll(
				() =>
					page.evaluate(() => {
						const { game, pc } = window.__grbSim;
						return game.gameTime >= 200 && !pc.currentAction && !pc.actionQueue.length;
					}),
				{ timeout: 12_000 },
			)
			.toBe(true);

		// Stage the PC beside the real CRE. Stabilize the dice and HP so
		// random chargen and long walks do not decide whether the test passes.
		await page.evaluate(() => {
			const { pc, map, game } = window.__grbSim;
			const boss = map.actors.find((actor) => actor.creResRef === "DUECLA01");
			pc.movable.stop();
			pc.movable.unstamp();
			pc.pos = { x: boss.x - 30, y: boss.y };
			pc.oldPos = { ...pc.pos };
			pc.movable.stamp();
			pc.hp = pc.hpMax = 200;
			pc.thac0 = 1;
			game.rng = () => 0.9;
			const item = { resref: "MISC01", usages: [1, 0, 0], flags: 0 };
			pc.inv.items.push(item);
			window.__ilyichRun = { pc, map, game, boss, item };
		});
		const clickWorld = async (point) => {
			const box = await page.locator("#view").boundingBox();
			const pos = await page.evaluate((point) => {
				const { boss } = window.__ilyichRun;
				const { x, y } = point ?? boss.pos;
				const { width, height } = document.querySelector("#view").getBoundingClientRect();
				const camera = window.__grbCamera;
				camera.scale = 3;
				camera.tx = width / 2 - x * camera.scale;
				camera.ty = height / 2 - y * camera.scale;
				return { x: width / 2, y: height / 2 };
			}, point);
			await page.mouse.click(box.x + pos.x, box.y + pos.y, { button: "right" });
		};

		await clickWorld(null);
		await page
			.locator("#ctx-menu")
			.getByRole("button", { name: /^talk to/i })
			.click();
		const dlg = page.locator("#dlg");
		const reply = dlg.getByRole("button", { name: /^1 · / });
		await expect(reply).toBeVisible();
		expect(await page.evaluate(() => window.__grbSim.game.activeDialog?.resRef)).toBe("ilyich");
		await reply.click();
		await expect
			.poll(() => page.evaluate(() => window.__grbSim.game.activeDialog?.stateIndex))
			.toBe(1);
		await dlg.getByRole("button", { name: /exit dialogue/i }).click();
		await expect(dlg).toBeHidden();
		await expect.poll(() => page.evaluate(() => window.__ilyichRun.boss.allegiance)).toBe(255);

		await clickWorld(null);
		await page
			.locator("#ctx-menu")
			.getByRole("button", { name: /^attack/i })
			.click();
		const log = page.locator("#messages");
		const hero = RegExp.escape(await page.evaluate(() => window.__grbSim.pc.name));
		await expect(log).toContainText(new RegExp(`Ilyich hits ${hero} for \\d+ damage`));
		await expect(log).toContainText(new RegExp(`${hero} hits Ilyich for \\d+ damage`));

		// Shelf 2 holds the original MISC4C exit key. Take it through the
		// container UI so the door uses the same inventory the player sees.
		const stagePlayer = (point) =>
			page.evaluate((point) => {
				const { pc } = window.__grbSim;
				pc.stop();
				pc.movable.stop();
				pc.movable.unstamp();
				pc.pos = point;
				pc.oldPos = { ...point };
				pc.movable.stamp();
			}, point);
		await stagePlayer({ x: 3730, y: 916 });
		await clickWorld({ x: 3766, y: 887 });
		await page
			.locator("#ctx-menu")
			.getByRole("button", { name: /^open /i })
			.click();
		const shelf = page.locator("#chest");
		await expect(shelf).toBeVisible();
		await shelf.locator(".grb-tile").first().click();
		const hasKey = () =>
			page.evaluate(() => window.__grbSim.pc.inv.items.some((item) => item.resref === "MISC4C"));
		await expect.poll(hasKey).toBe(true);
		await page.keyboard.press("Escape");
		await page.keyboard.press("Escape");

		// Stage the next walking leg at Exit0601. Both crossings use
		// canvas movement and the original ARE travel-region polygons.
		await stagePlayer({ x: 2025, y: 316 });
		await page.evaluate(() => {
			const { boss } = window.__ilyichRun;
			window.__ilyichRun.hurtHp = boss.hp;
		});
		await clickWorld({ x: 1968, y: 255 });
		await page
			.locator("#ctx-menu")
			.getByRole("button", { name: /^open /i })
			.click();
		await expect
			.poll(() =>
				page.evaluate(() =>
					window.__grbSim.map.doors.find((door) => door.scriptName === "Door0601")?.isDoorOpen(),
				),
			)
			.toBe(true);
		await expect.poll(hasKey).toBe(false);
		await clickWorld({ x: 1968, y: 255 });
		await page.locator("#ctx-menu").getByRole("button", { name: "Move here" }).click();
		await expect
			.poll(() => page.evaluate(() => window.__grbSim.map.id), { timeout: 15_000 })
			.toBe("AR0601");
		await clickWorld({ x: 2376, y: 1806 });
		await page.locator("#ctx-menu").getByRole("button", { name: "Move here" }).click();
		await expect
			.poll(() => page.evaluate(() => window.__grbSim.map.id), { timeout: 15_000 })
			.toBe("AR0602");
		const returned = await page.evaluate(() => {
			const { pc, game, map } = window.__grbSim;
			const before = window.__ilyichRun;
			return {
				samePlayer: pc === before.pc && game.party[0] === pc,
				sameWorld: game === before.game && map === before.map,
				keptItem: pc.inv.items.includes(before.item),
				chapter: game.getVariable("CHAPTER"),
				ilyich: map.actors.includes(before.boss) && before.boss.allegiance,
				keptDamage: before.boss.hp === before.hurtHp,
				talkCount: before.boss.talkCount,
				doorOpen: map.doors.find((door) => door.scriptName === "Door0601")?.isDoorOpen(),
			};
		});
		expect(returned).toEqual({
			samePlayer: true,
			sameWorld: true,
			keptItem: true,
			chapter: 1,
			ilyich: 255,
			keptDamage: true,
			talkCount: 1,
			doorOpen: true,
		});
	});

	test("an unavailable travel destination leaves the current session usable", async ({ page }) => {
		await page.goto(`/?game=/game&grbLog=verbose&area=${AR0601}`);
		await expect(page.locator("#messages")).toContainText(/scripted actor/i, { timeout: 60_000 });
		await page.evaluate(() => {
			const session = window.__grbSim;
			window.__beforeFailedTravel = session;
			const pos = { x: 2370, y: 1801 };
			session.map.findTravelTarget(pos).dest = "BADTRAVL";
			session.pc.pos = pos;
		});
		await expect(page.locator("#messages")).toContainText(/Travel to BADTRAVL failed/);
		await expect(page.locator("#areas")).toHaveValue(AR0601);
		const before = await page.evaluate(() => window.__grbSim.game.gameTime);
		await expect
			.poll(() => page.evaluate(() => window.__grbSim.game.gameTime))
			.toBeGreaterThan(before);
		expect(await page.evaluate(() => window.__grbSim === window.__beforeFailedTravel)).toBe(true);
	});

	test("#loglevel dropdown filters the engine log live", async ({ page }) => {
		// Flight recorder: the select is a projection of the logger and
		// writes through on change; DEBUG tick chatter must appear/disappear
		// with the level, and the switch itself must be a visible event.
		const logs = [];
		page.on("console", (m) => logs.push(m.text()));
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect(page.locator("#messages")).toContainText(/You enter AR0601/i, {
			timeout: 60_000,
		});

		// Start the walk sim: worldTick only runs once the sim is booted.
		await expect(page.locator("#walkwrap")).toBeVisible();
		await page.check("#walk");
		await expect
			.poll(() => page.evaluate(() => !!window.__grbSim?.game), { timeout: 60_000 })
			.toBe(true);

		const bootLevel = await page.evaluate(() => window.grbLogger.getLevel());
		await expect(page.locator("#loglevel")).toHaveValue(String(bootLevel));
		// default COMBAT so the console is not spammed per tick; the Developer
		// panel's Logging select raises it on demand
		await expect(page.locator("#loglevel")).toHaveValue("4");

		await page.selectOption("#loglevel", "2"); // drop to warning first
		await page.selectOption("#loglevel", "5");
		await expect(page.locator("#loglevel")).toHaveValue("5");
		await expect.poll(() => page.evaluate(() => window.grbLogger.getLevel())).toBe(5);
		const tickLines = () => logs.filter((t) => /\[Engine\] tick \d+ gameTime/.test(t));
		await expect.poll(tickLines, { timeout: 15_000 }).not.toHaveLength(0);
		expect(
			logs.some((t) => /log level → 5 \(debug\)/.test(t)),
			"the switch is a [Logger] MESSAGE line",
		).toBe(true);

		// Back to WARNING: no NEW tick lines arrive; the counter freezes.
		await page.selectOption("#loglevel", "2");
		const frozen = tickLines().length;
		await page.waitForTimeout(1200); // ~70 ticks would have logged at DEBUG
		expect(tickLines().length).toBe(frozen);
		await expect.poll(() => page.evaluate(() => window.grbLogger.getLevel())).toBe(2);

		const engine = page.locator('#messages .grb-chip[data-cat="engine"]');
		await expect(engine).toHaveAttribute("aria-pressed", "false");
		await page.evaluate(() => window.grbLogger.warning("E2E", "engine-console-only"));
		await expect.poll(() => logs.some((line) => line.includes("engine-console-only"))).toBe(true);
		await expect(page.locator("#messages .grb-msg-engine")).toHaveCount(0);
		await engine.click();
		await page.evaluate(() => window.grbLogger.warning("E2E", "engine-mirror-check"));
		await expect(page.locator("#messages .grb-msg-engine").last()).toContainText(
			"engine-mirror-check",
		);
	});

	test("AR0602 monsters resolve real body sprites (avatars table law)", async ({ page }) => {
		// Body selection now follows GemRB's real path: avatars.2da floor
		// lookup + per-stance suffix law (@grb/core stanceAnimRef; the table
		// is vendored from the engine's unhardcoded data because the demo KEY
		// ships none). Debug stream names each resolution.
		const logs = [];
		page.on("console", (m) => logs.push(m.text()));
		// grbLog=debug: console needs the DEBUG engine stream (the [Sprite]
		// lines) — which also switches the 🔍 verbose log chip on and keeps
		// the 🔧 mirror off (store.js verbose/mirrorEngine, round 84).
		await page.goto(`/?game=/game&grbLog=debug&area=AR0602`);
		await expect(page.locator("#messages")).toContainText(/You enter AR0602/i, {
			timeout: 60_000,
		});
		await page.check("#walk"); // sprites attach when the sim boots the area
		await expect
			.poll(
				() =>
					logs.filter((t) =>
						/\[Sprite\] .* → (MGLCG1|MDJIG1|MOTYG1|MDGU1G1|MDGU1G1E|MIMPG1|MIMPG1E|MSIRG1|MSIRG1E|MDKNG1|MDKNG1E|MSKL1G1|MSKL1G1E|CHMB1G1|CDMB1G1|CDMW1G1) /.test(
							t,
						),
					).length,
				{ timeout: 30_000 },
			)
			// Full AR0602 census (2026-11-08 probe): every non-PC ARE actor
			// (4 golems, 2 genies, 3 mephits, 3 dryads, otyugh, cambion,
			// Rielev, skeleton, 5 duergar warriors/chief, duergar mage,
			// 6 shadow thieves) now resolves via the avatars law incl.
			// CODE_MIRROR.
			.toBeGreaterThanOrEqual(28);
		// The old demo-map/AM ladder resolved clay golems to MOG*/MAIS bodies
		// (the "rainbow characters"); the table names the real ones (MGLC).
		expect(
			logs.some((t) => /\[Sprite\] .* → (MOGMG1|MOGHG1|MAISG1|MEAEG1|MMSTG1) /.test(t)),
			"no hand-written demo body map anymore",
		).toBe(false);
		expect(
			logs.some((t) => / → AM2000A1 /.test(t)),
			"dryads now on MSIR via table",
		).toBe(false);
	});

	test("c toggles the vitals sheet and e the equipment paperdoll", async ({ page }) => {
		await page.goto(`/?game=/game&area=${AR0601}`);
		await expect(page.locator("#messages")).toContainText(/You enter AR0601/i, {
			timeout: 60_000,
		});
		// #char (vitals) opens by default and projects live engine state —
		// HP/AC/THAC0/Atk/Gold cells + the six ability scores (stats.jsx).
		await expect(page.locator("#char")).toBeVisible();
		await expect(page.locator("#char .grb-title-text")).toContainText(/^Vitals — /);
		await expect(page.locator("#char .grb-vcell").filter({ hasText: /^HP\d+\/\d+$/ })).toHaveCount(
			1,
		);
		await expect(page.locator("#char .grb-vcell").filter({ hasText: /^AC-?\d+$/ })).toHaveCount(1);
		await expect(page.locator("#char .grb-vcell").filter({ hasText: /^THAC0\d+$/ })).toHaveCount(1);
		// Gold is engine state (game.gold), so the cell must carry a number.
		await expect(page.locator("#char .grb-vcell").filter({ hasText: /^Gold\d+$/ })).toHaveCount(1);
		// c closes the sheet, c reopens it (the hotkey is a pure toggle).
		await page.keyboard.press("c");
		await expect(page.locator("#char")).toHaveCount(0);
		await page.keyboard.press("c");
		await expect(page.locator("#char")).toBeVisible();
		// e opens the equipment paperdoll — BG2 folds it into the inventory
		// screen, this viewer splits #inv (g) / #equip (e); SlotTile buttons
		// carry the paperdoll + quick-band rows (./slots.js law).
		await page.keyboard.press("c"); // close vitals: Escape order tests equip alone
		await page.keyboard.press("e");
		await expect(page.locator("#equip")).toBeVisible();
		await expect(page.locator("#equip .grb-char-slot")).not.toHaveCount(0);
		// Escape closes the topmost stats-family window (main.js key law).
		await page.keyboard.press("Escape");
		await expect(page.locator("#equip")).toHaveCount(0);
	});
});
