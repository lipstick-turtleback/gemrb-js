// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { getDictionary } from "../../engine/src/core/Interface.js";
import { SaveFilesystem } from "../src/save-filesystem.js";

/** Minimal in-memory OPFS: directories, files with writable streams, removeEntry. */
export function fakeDir(checkWrite = () => {}) {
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

export function testSaveRoundTrip({ label, flag, folder, enhancedEdition }) {
	test(`${label} saves through the web filesystem and loads after a fresh boot`, {
		skip: process.env[flag] !== "1" && `set ${flag}=1 to check against ${label}`,
	}, async (t) => {
		const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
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
		} = await import("@gemrb-js/engine");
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
