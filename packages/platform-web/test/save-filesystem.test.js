// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { getDictionary } from "../../engine/src/core/Interface.js";
import { MemoryFilesystem } from "../../engine/src/core/Resources/memory-fs.js";
import { SaveFilesystem } from "../src/save-filesystem.js";

/** Minimal in-memory OPFS: directories, files with writable streams, removeEntry. */
function fakeDir(checkWrite = () => {}) {
	const entries = new Map();
	return {
		kind: "directory",
		entries,
		async getDirectoryHandle(name, { create } = {}) {
			if (!entries.has(name)) {
				if (!create) throw new DOMException("Not found", "NotFoundError");
				entries.set(name, fakeDir(checkWrite));
			}
			return entries.get(name);
		},
		async getFileHandle(name, { create } = {}) {
			if (!entries.has(name)) {
				if (!create) throw new DOMException("Not found", "NotFoundError");
				const file = {
					kind: "file",
					bytes: new Uint8Array(0),
					async getFile() {
						return new Blob([file.bytes]);
					},
					async createWritable() {
						const chunks = [];
						return {
							async write(data) {
								checkWrite(name);
								chunks.push(typeof data === "string" ? new TextEncoder().encode(data) : data);
							},
							async close() {
								file.bytes = new Uint8Array(Buffer.concat(chunks));
							},
							async abort() {},
						};
					},
				};
				entries.set(name, file);
			}
			return entries.get(name);
		},
		async removeEntry(name) {
			if (!entries.delete(name)) throw new DOMException("Not found", "NotFoundError");
		},
	};
}

const text = (fs, path) => {
	const file = fs.openSync(path);
	return new TextDecoder().decode(file.readSync(0, file.size));
};

function game(key = "KEY") {
	return new MemoryFilesystem()
		.addFile("chitin.key", key)
		.addFile("save/000000001-Old/BALDUR.gam", "old game")
		.addFile("save/000000001-Old/BALDUR.bmp", "old bmp");
}

test("browser saves share a store by installation KEY and overlay original data", async () => {
	const base = game();
	const opfs = fakeDir();
	const fs = new SaveFilesystem(base, { root: async () => opfs });
	await fs.prepareSync();
	assert.equal(
		await fs.commit(() => {
			assert.equal(fs.makeDirectorySync("save/000000007-New"), true);
			assert.equal(
				fs.writeFileSync("save/000000007-New/BALDUR.gam", new TextEncoder().encode("new game")),
				true,
			);
			assert.equal(text(fs, "save/000000007-new/baldur.gam"), "new game");
			assert.deepEqual(fs.listSync("save").sort(), ["000000001-Old", "000000007-New"]);
			assert.equal(fs.writeFileSync("nowhere/x.bin", Uint8Array.of(1)), false);
			assert.equal(fs.makeDirectorySync("a/b"), false);

			assert.equal(fs.unlinkSync("save/000000001-Old/BALDUR.gam"), true);
			assert.equal(fs.unlinkSync("save/000000001-Old/BALDUR.bmp"), true);
			assert.equal(fs.removeDirectorySync("save/000000001-Old"), true);
			assert.equal(fs.removeDirectorySync("save"), false);
			// A subsequent overwrite can recreate the slot while unrelated base files stay hidden.
			assert.equal(fs.makeDirectorySync("save/000000001-Old"), true);
			assert.equal(
				fs.writeFileSync("save/000000001-Old/BALDUR.gam", new TextEncoder().encode("replacement")),
				true,
			);
			return 0;
		}),
		0,
	);
	assert.equal(text(base, "save/000000001-Old/BALDUR.gam"), "old game");
	assert.equal(text(fs, "chitin.key"), "KEY");

	const later = new SaveFilesystem(game(), { root: async () => opfs });
	await later.prepareSync();
	assert.equal(text(later, "save/000000007-New/BALDUR.gam"), "new game");
	assert.equal(text(later, "save/000000001-Old/BALDUR.gam"), "replacement");
	assert.throws(() => later.openSync("save/000000001-Old/BALDUR.bmp"), { code: "ENOENT" });

	const other = new SaveFilesystem(game("OTHER KEY"), { root: async () => opfs });
	await other.prepareSync();
	assert.deepEqual(other.listSync("save"), ["000000001-Old"]);
});

test("save metadata persists across publication, rewrites and slot renames", async (t) => {
	let now = 1000;
	t.mock.method(Date, "now", () => now);
	const opfs = fakeDir();
	const open = async () => {
		const fs = new SaveFilesystem(game(), { root: async () => opfs });
		await fs.prepareSync();
		return fs;
	};
	const fs = await open();
	const original = "save/000000008-Dated/BALDUR.gam";
	const renamed = "save/000000009-Renamed/BALDUR.gam";
	const write = (value) =>
		fs.commit(() => {
			assert.equal(fs.makeDirectorySync("save/000000008-Dated"), true);
			assert.equal(fs.writeFileSync(original, new TextEncoder().encode(value)), true);
			return 0;
		});
	await write("first");
	assert.equal(fs.modificationTimeSync(original), 1000);
	assert.equal((await open()).modificationTimeSync(original), 1000);

	now = 2000;
	await write("second");
	assert.equal(fs.modificationTimeSync(original), 2000);
	now = 3000;
	await fs.commit(() => {
		assert.equal(fs.renameDirectorySync("save/000000008-Dated", "save/000000009-Renamed"), true);
		return 0;
	});
	assert.equal(fs.modificationTimeSync(renamed), 2000, "renaming preserves the file timestamp");
	const reloaded = await open();
	assert.equal(reloaded.modificationTimeSync(renamed), 2000);
	assert.equal(reloaded.modificationTimeSync(original), null);
});

test("a failed engine save or OPFS commit preserves the previous slot and permits retries", async () => {
	let failOnManifest = false;
	const opfs = fakeDir((name) => {
		if (failOnManifest && name === "__saves.json") throw new Error("quota exceeded");
	});
	const open = async () => {
		const fs = new SaveFilesystem(game(), { root: async () => opfs });
		await fs.prepareSync();
		return fs;
	};
	const fs = await open();
	const path = "save/000000008-Two/BALDUR.sav";
	const write = (value, result = 0) =>
		fs.commit(() => {
			fs.makeDirectorySync("save/000000008-Two");
			assert.equal(fs.writeFileSync(path, new TextEncoder().encode(value)), true);
			return result;
		});
	failOnManifest = true;
	await assert.rejects(write("failed first save"), /quota exceeded/);
	assert.equal(fs.existsSync(path), false);
	failOnManifest = false;
	assert.equal(await write("first"), 0);
	assert.equal(await write("refused", 3), 3);
	assert.equal(text(fs, path), "first");

	failOnManifest = true;
	await assert.rejects(write("failed"), /quota exceeded/);
	assert.equal(text(fs, path), "first");
	const secondTab = await open();
	assert.equal(text(secondTab, path), "first");

	failOnManifest = false;
	await write("retry");
	await secondTab.commit(() => {
		assert.equal(text(secondTab, path), "retry");
		assert.equal(secondTab.writeFileSync("save/000000008-Two/BALDUR.gam", Uint8Array.of(42)), true);
		return 0;
	});
	const reloaded = await open();
	assert.equal(text(reloaded, path), "retry");
	assert.deepEqual(
		reloaded.openSync("save/000000008-Two/BALDUR.gam").readSync(0, 1),
		Uint8Array.of(42),
	);
});

test("autosave captures now, publishes in order, and detects changes from another tab", async () => {
	const opfs = fakeDir();
	const create = () => new SaveFilesystem(game(), { root: async () => opfs });
	const fs = create();
	await fs.prepareSync();
	const slot = "save/000000000-Auto-Save";
	const path = `${slot}/BALDUR.gam`;
	let gameTime = 1;
	const capture = () => {
		assert.equal(fs.makeDirectorySync(slot), true);
		assert.equal(fs.writeFileSync(path, Uint8Array.of(gameTime)), true);
		return 0;
	};
	const first = fs.commitNow(capture);
	gameTime = 2;
	assert.equal(fs.existsSync(path), false, "a captured slot stays private until publication");
	const second = fs.commitNow(capture);
	gameTime = 3;
	assert.deepEqual(await Promise.all([first, second]), [0, 0]);
	assert.deepEqual(fs.openSync(path).readSync(0, 1), Uint8Array.of(2));

	const other = create();
	await other.commit(() => {
		assert.equal(other.writeFileSync(path, Uint8Array.of(4)), true);
		return 0;
	});
	await assert.rejects(fs.commitNow(capture), /Save slots changed/);
	assert.deepEqual(fs.openSync(path).readSync(0, 1), Uint8Array.of(4));
	assert.equal(await fs.commitNow(capture), 0);
	assert.deepEqual(fs.openSync(path).readSync(0, 1), Uint8Array.of(3));
});

test("aging a slot moves its files without touching the mounted installation", async () => {
	const nativeSlot = "save/000000001-Quick-Save";
	const originalFile = `${nativeSlot}/extra/state`;
	const sourceMtime = new Date("2024-02-03T04:05:06.000Z").getTime();
	const base = game().addFile(originalFile, "installed", sourceMtime);
	let rejectManifest = false;
	const opfs = fakeDir((name) => {
		if (rejectManifest && name === "__saves.json") throw new Error("publish failed");
	});
	const open = () => new SaveFilesystem(base, { root: async () => opfs });
	const saved = open();
	const ageTwo = "save/000000002-Quick-Save";
	const ageThree = "save/000000003-Quick-Save";
	assert.equal(
		await saved.commit(() => {
			assert.equal(saved.renameDirectorySync(nativeSlot, ageTwo), true);
			return 0;
		}),
		0,
	);
	assert.equal(text(base, originalFile), "installed");
	assert.equal(saved.existsSync(originalFile), false);
	assert.equal(text(saved, `${ageTwo}/extra/state`), "installed");
	assert.equal(saved.modificationTimeSync(`${ageTwo}/extra/state`), sourceMtime);

	const age = () =>
		saved.commitNow(() => {
			assert.equal(saved.renameDirectorySync(ageTwo, ageThree), true);
			return 0;
		});
	rejectManifest = true;
	await assert.rejects(age(), /publish failed/);
	assert.equal(text(saved, `${ageTwo}/extra/state`), "installed");
	assert.equal(saved.existsSync(ageThree), false);
	rejectManifest = false;
	await age();
	const reloaded = open();
	await reloaded.prepareSync();
	assert.equal(text(reloaded, `${ageThree}/extra/state`), "installed");
	assert.equal(reloaded.modificationTimeSync(`${ageThree}/extra/state`), sourceMtime);
	assert.equal(reloaded.existsSync(ageTwo), false);
});

for (const { label, flag, folder, enhancedEdition } of [
	{ label: "BG2 demo", flag: "GRB_TEST_DATA", folder: "bg2-demo/game", enhancedEdition: false },
	{
		label: "BG2:EE",
		flag: "GRB_TEST_EE",
		folder: "Baldur's Gate II Enhanced Edition",
		enhancedEdition: true,
	},
]) {
	test(`${label} saves through the web filesystem and loads after a fresh boot`, {
		skip: process.env[flag] !== "1" && `set ${flag}=1 to check against ${label}`,
	}, async (t) => {
		const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
		const {
			bindRecordsWindow,
			bindSaveWindow,
			bootEngine,
			ControlAction,
			createWindowFromChu,
			extToType,
			parseChu,
			parseGam,
			parseSav,
			PixelFormat,
			Region,
			setVideoDriver,
			Sprite2D,
			Video,
			WindowManager,
		} = await import("@grb/engine");
		const { ieStrRef } = await import("../../engine/src/core/ie_types.js");
		const { Verbal } = await import("../../engine/src/core/Scriptable/Actor.js");
		const { webCompression } = await import("../src/compression.js");
		const root = decodeURIComponent(
			new URL(`../../../_blobs_/${folder}`, import.meta.url).pathname,
		);
		const opfs = fakeDir();
		const base = new NodeFilesystem(root);
		const filesystem = () => new SaveFilesystem(base, { root: async () => opfs });
		const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };
		const boot = (filesystem) =>
			bootEngine({
				filesystem,
				compression: webCompression,
				logger: quiet,
				config: { MultipleQuickSaves: true },
			});
		const createSprite = (frame, pixels, format) =>
			new Sprite2D(frame, pixels, format, frame.w * format.Bpp);
		const video = new Video({ createSprite });
		setVideoDriver(video);
		t.after(() => setVideoDriver(null));
		const openEditor = (engine, actor) => {
			const chu = parseChu(engine.scheduler.getBytesSync("GUIREC", extToType("chu")), "GUIREC");
			const windows = new WindowManager();
			const loadWindow = (id) =>
				createWindowFromChu(
					chu,
					chu.windows.findIndex((window) => window.windowId === id),
					{
						windowManager: windows,
						getFont: engine.cache.peekBamFont,
						// GetButton skips a control whose button BAM cannot be loaded
						// (CHUImporter.cpp:88–93), so a real CHU pack needs the host's
						// synchronous BAM seam or every button vanishes from the window.
						getAnimationFactory: engine.cache.peekBamFactory,
						getString: engine.getString,
					},
				);
			const records = loadWindow(2);
			bindRecordsWindow(records, actor, {
				loadWindow,
				getFont: engine.getFont,
				getScrollbarTemplate: engine.cache.peekScrollbarTemplate,
				getString: engine.getString,
				createString: engine.createString,
			});
			assert.equal(records.getControl(50).performAction(ControlAction.Click), true);
			const customize = windows.modalWindow();
			assert.equal(customize.getControl(9).performAction(ControlAction.Click), true);
			const editor = windows.modalWindow();
			const field = editor.getControl(4);
			assert.ok(field.isEditable());
			assert.ok(field.font);
			return { editor, field, customize };
		};

		const fs = filesystem();
		const engine = await boot(fs);
		await engine.loadCampaignTemplate();
		const pc = engine.createPartyMember();
		pc.AreaName = "AR0602";
		pc.setPos({ x: 3700, y: 2800 });
		engine.game.joinParty(pc, 3); // JP_JOIN | JP_SELECT
		const area = engine.game.getMap("AR0602", true);
		const notePosition = { x: 3700, y: 2800 };
		const noteText = "Check this corridor";
		area.addMapNote(notePosition, 5, noteText);
		const savedNote = area.mapNoteAtPoint(notePosition, 1);
		assert.ok(savedNote);
		assert.equal(engine.getString(savedNote.strref), noteText);
		engine.game.partyGold = 1234;
		const bio = enhancedEdition
			? "Cœur — 日本語\nSecond paragraph"
			: "Cœur — from Athkatla\nSecond paragraph";
		const originalBio = openEditor(engine, pc);
		assert.equal(originalBio.field.queryText(), engine.getString(33347));
		assert.equal(originalBio.editor.getControl(5).performAction(ControlAction.Click), true);
		originalBio.field.setText(bio);
		assert.equal(originalBio.editor.getControl(1).performAction(ControlAction.Click), true);
		const ref = pc.getVerbalConstant(Verbal.Bio);
		assert.equal(ref, ieStrRef.BIO_START);
		originalBio.customize.close();
		const pixels = new Uint8Array(100);
		for (let i = 0; i < pixels.length; i += 4) pixels.set([123, 45, 67, 255], i);
		const preview = video.spriteScaleDown(
			createSprite(new Region(0, 0, 5, 5), pixels, PixelFormat.rgba32Bit()),
			5,
		);
		const chu = parseChu(engine.scheduler.getBytesSync("GUISAVE", extToType("chu")), "GUISAVE");
		let writeSlot;
		const openSavePanel = () => {
			const windows = new WindowManager();
			const loadWindow = (id) =>
				createWindowFromChu(
					chu,
					chu.windows.findIndex((window) => window.windowId === id),
					{
						windowManager: windows,
						getAnimationFactory: engine.cache.peekBamFactory,
					},
				);
			const panel = loadWindow(0);
			const saves = engine.getSaveGames();
			bindSaveWindow(panel, {
				saves,
				getString: (ref) => engine.getString(ref),
				loadWindow,
				preview,
				chapter: engine.game.getGlobal("CHAPTER", 0),
				onSave(slot, name, image) {
					writeSlot = fs.commitNow(() => engine.saveGame(name, slot, image));
				},
				onDelete(slot) {
					writeSlot = fs.commitNow(() => (engine.deleteSaveGame(slot) ? 0 : -1));
					return writeSlot.then((result) => result === 0);
				},
			});
			panel.displayModal();
			return { panel, saves, windows };
		};
		const writeNamed = async (slotIndex, name) => {
			const { panel, windows, saves } = openSavePanel();
			const scroll = panel.getControl(25);
			const index = slotIndex ?? saves.length;
			scroll.setValue(index);
			panel.getControl(26 + index - scroll.value).performAction(ControlAction.Click);
			const dialog = windows.modalWindow();
			const field = dialog.getControl(3);
			assert.equal(field.max, 100, "the authored field length is read at 0x64");
			// SetText is silent upstream (TextEdit.cpp:91–102); typed input raises
			// Action::Change, which is what enables Save (GUISAVE.py:224). Clear the
			// overwrite prefill first, standing in for the user's edit.
			field.setText("");
			field.textInput({ text: name });
			assert.equal(field.queryText(), name);
			assert.equal(dialog.getControl(7).performAction(ControlAction.Click), true);
			assert.equal(await writeSlot, 0);
		};
		await writeNamed(null, "Browser round trip");
		const original = engine.getSaveGames().find((save) => save.getName() === "Browser round trip");
		assert.ok(original);
		const currentSlots = engine.getSaveGames();
		await writeNamed(
			currentSlots.findIndex((save) => save.getPath() === original.getPath()),
			"Renamed browser save",
		);
		assert.equal(fs.existsSync(original.getPath()), false);
		const { panel, saves: deletable, windows } = openSavePanel();
		const indexToDelete = deletable.findIndex((save) => save.getSaveID() === original.getSaveID());
		const scroll = panel.getControl(25);
		scroll.setValue(indexToDelete);
		panel.getControl(30 + indexToDelete - scroll.value).performAction(ControlAction.Click);
		windows.modalWindow().getControl(1).performAction(ControlAction.Click);
		assert.equal(await writeSlot, 0);
		assert.equal(
			engine.getSaveGames().some((save) => save.getSaveID() === original.getSaveID()),
			false,
		);
		let pendingSave;
		const requests = [];
		engine.onSaveRequested = (write, kind) => {
			requests.push(kind);
			pendingSave = fs.commitNow(() => write(preview));
		};
		const action = engine.textCompiler.generateAction("SaveGame(0)");
		assert.ok(action);
		engine.scriptRuntime.executeAction(pc, action);
		engine.game.partyGold = 4321;
		assert.equal(await pendingSave, 0);
		engine.game.partyGold = 9876;
		engine.scriptRuntime.executeAction(pc, action);
		assert.equal(await pendingSave, 0, "overwriting Auto-Save stays inside the draft");
		assert.equal(engine.quickSaveKey, "q".charCodeAt(0));
		for (const gold of [300, 600]) {
			engine.game.partyGold = gold;
			assert.equal(
				engine.control.onKeyPress({ keycode: engine.quickSaveKey, character: "q" }, 0),
				true,
			);
			assert.equal(await pendingSave, 0);
		}
		assert.deepEqual(requests, ["autosave", "autosave", "quicksave", "quicksave"]);
		if (enhancedEdition) {
			// bg2/Start.py:15–31 picks ToB by setting oldgame = 0; GameCheck.IsTOB reads it
			// (GameCheck.py:64–65), so GUISAVE.QuickSavePressed uses ToB's quick slot.
			getDictionary().set("oldgame", 0);
			engine.control.onKeyPress({ keycode: engine.quickSaveKey, character: "q" }, 0);
			assert.equal(await pendingSave, 0);
		}

		const reopened = filesystem();
		const next = await boot(reopened);
		const savedSlots = next.getSaveGames();
		const quicks = savedSlots.filter((save) => save.getName() === "Quick-Save");
		assert.deepEqual(
			quicks.map((save) => save.getSaveID()),
			[1, 2],
		);
		const older = quicks[1].getGame();
		try {
			assert.equal(
				parseGam({ name: older.filename, bytes: older.read(older.size) }).partyGold,
				300,
			);
		} finally {
			older.close();
		}
		assert.equal(
			savedSlots.some((save) => save.getName() === "Quick-Save-TOB" && save.getSaveID() === 4),
			enhancedEdition,
		);
		assert.equal(
			savedSlots.some((save) => save.getSaveID() === original.getSaveID()),
			false,
		);
		const slot = savedSlots.find((save) => save.getSaveID() === 0);
		assert.equal(slot?.getName(), "Auto-Save");
		const screenshot = slot.getPreview();
		assert.equal(screenshot.Frame.w, 1);
		const { r, g, b } = screenshot.getPixel({ x: 0, y: 0 });
		const savedPixel = preview.getPixel({ x: 0, y: 0 });
		// SpriteScaleDown applies GemRB's quantized gamma tables before BMP storage.
		assert.deepEqual([r, g, b], [savedPixel.r, savedPixel.g, savedPixel.b]);
		assert.equal(base.existsSync(slot.getPath()), false);

		const read = async (name, save = slot) => {
			const file = await reopened.open(`${save.getPath()}/${name}`);
			try {
				return file.readSync(0, file.size);
			} finally {
				await file.close();
			}
		};
		const hasLooseWmp = reopened.existsSync(`${slot.getPath()}/worldmap.wmp`);
		assert.equal(hasLooseWmp, !enhancedEdition);
		const sav = await read("baldur.sav");
		const archive = parseSav({ name: "baldur.sav", bytes: sav });
		assert.ok(archive.has("default.toh"));
		assert.equal(archive.has("default.tot"), !enhancedEdition);
		await next.loadSavedGame({
			gam: await read("baldur.gam"),
			sav,
			wmp: hasLooseWmp ? await read("worldmap.wmp") : undefined,
		});
		assert.equal(next.game.partyGold, 9876);
		const restored = next.game.getPC(0, true);
		assert.equal(restored.AreaName.toUpperCase(), "AR0602");
		assert.equal(restored.getVerbalConstant(Verbal.Bio), ref);
		assert.equal(next.getString(ref), bio);
		const restoredArea = next.game.getMap(restored.AreaName, true);
		const restoredNote = restoredArea.mapNoteAtPoint(notePosition, 1);
		assert.equal(restoredNote?.strref, savedNote.strref);
		assert.equal(restoredNote.text, noteText);
		assert.equal(restoredNote.color, 5);
		assert.equal(
			next.game.services.saveGameAREExtractor.areLocations.has(restored.AreaName.toLowerCase()),
			false,
			"the loaded area is no longer retained in the source archive",
		);
		const editedBio = openEditor(next, restored);
		assert.equal(editedBio.field.queryText(), bio);
		editedBio.field.setText("Revised biography");
		assert.equal(editedBio.editor.getControl(1).performAction(ControlAction.Click), true);
		assert.equal(restored.getVerbalConstant(Verbal.Bio), ref);
		editedBio.customize.close();
		assert.equal(await reopened.commit(() => next.saveGame("Revised story", null, preview)), 0);
		const revised = next.getSaveGames().find((save) => save.getName() === "Revised story");
		assert.ok(revised);
		const revisedSav = parseSav({ name: "baldur.sav", bytes: await read("baldur.sav", revised) });
		assert.equal(revisedSav.names.filter((name) => name.toLowerCase() === "default.toh").length, 1);
		await next.openSaveAux(revisedSav);
		assert.equal(next.getString(ref), "Revised biography");
		await next.openSaveAux(archive);
		assert.equal(next.getString(ref), bio, "the original slot retained its own text");
	});
}

test("the save overlay logs captured changes, publication and refused writes", async () => {
	const lines = [];
	const saved = new SaveFilesystem(game(), {
		root: async () => fakeDir(),
		log: (level, message, data) => lines.push({ level, message, data }),
	});
	await saved.prepareSync();
	assert.equal(saved.writeFileSync("save/x", new Uint8Array(1)), false);
	assert.deepEqual(lines.at(-1), {
		level: "error",
		message: "writeFile refused: save/x",
		data: { reason: "no save in progress" },
	});
	const result = await saved.commitNow(() => {
		saved.makeDirectorySync("save/000000007-New");
		saved.writeFileSync("save/000000007-New/BALDUR.gam", new Uint8Array([1]));
		return 0;
	});
	assert.equal(result, 0);
	const captured = lines.find((line) => line.message === "Engine save finished with 0");
	assert.equal(captured.data.changedFiles, 1);
	assert.equal(captured.data.rejectedWrites, 0);
	assert.deepEqual(captured.data.slotsAfter, ["save/000000007-New"]);
	const published = lines.find((line) => line.message.startsWith("Published save revision"));
	assert.equal(published.data.newFiles, 1);
	assert.equal(await saved.commitNow(() => 3), 3);
	assert.equal(lines.at(-1).message, "Engine save returned 3; nothing published");
});

test("a refusal outside the save tree is a warning, inside it an error (r1759b, read-only install)", async () => {
	const lines = [];
	const saved = new SaveFilesystem(game(), {
		root: async () => fakeDir(),
		log: (level, message, data) => lines.push({ level, message, data }),
	});
	await saved.prepareSync();
	// The engine's boot-time GemRB.log attempt (Logging.cpp:100–117) against a read-only
	// installation is an expected fallback, not a fault: the console must not go red for it.
	assert.equal(saved.writeFileSync("GemRB.log", new Uint8Array(0)), false);
	assert.deepEqual(lines.at(-1), {
		level: "warning",
		message: "writeFile refused: GemRB.log",
		data: { reason: "no save in progress" },
	});
	assert.equal(saved.appendFileSync("GemRB.log", new Uint8Array(1)), false);
	assert.equal(lines.at(-1).level, "warning");
	// A save file written outside a draft stays an error: the save pipeline lost its capture.
	assert.equal(saved.writeFileSync("save/x", new Uint8Array(1)), false);
	assert.equal(lines.at(-1).level, "error");
});

test("slot deletes outside a draft are allowed for save paths (DeleteSaveGame)", async () => {
	const lines = [];
	const saved = new SaveFilesystem(game(), {
		root: async () => fakeDir(),
		log: (level, message, data) => lines.push({ level, message, data }),
	});
	await saved.prepareSync();
	await saved.commitNow(() => {
		saved.makeDirectorySync("save/000000007-A");
		saved.writeFileSync("save/000000007-A/BALDUR.gam", new Uint8Array(1));
		return 0;
	});
	assert.ok(saved.isDirectorySync("save/000000007-A"));

	// no draft: DeleteSaveGame's DelTree + RemoveDirectory must still work
	assert.equal(saved.unlinkSync("save/000000007-A/BALDUR.gam"), true);
	assert.equal(saved.existsSync("save/000000007-A/BALDUR.gam"), false);
	assert.equal(saved.removeDirectorySync("save/000000007-A"), true);
	assert.equal(saved.isDirectorySync("save/000000007-A"), false);
	await saved.whenIdle(); // the queued manifest publish
	assert.equal(await saved.refresh().then(() => saved.isDirectorySync("save/000000007-A")), false);
	assert.ok(!lines.some((line) => line.message.startsWith("unlink refused")));

	// writes and deletes outside the save tree stay refused
	assert.equal(saved.unlinkSync("data/anything.txt"), false);
	assert.equal(lines.at(-1).message, "unlink refused: data/anything.txt");
});
