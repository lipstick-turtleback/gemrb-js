import { bootEngine } from "../packages/engine/src/boot.js";
import { Button } from "../packages/engine/src/core/GUI/Button.js";
import { ControlAction } from "../packages/engine/src/core/GUI/Control.js";
import { WindowManager } from "../packages/engine/src/core/GUI/WindowManager.js";
import { Region } from "../packages/engine/src/core/Region.js";
import { GetContinueWindow } from "../packages/engine/src/GUIScripts/GUIWORLD.js";
import { composeAreaView } from "../packages/engine/src/index.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, once() {}, getLevel: () => 0 };
const GAME = new URL("../_blobs_/bg2-demo/game/", import.meta.url).pathname;
const { NodeFilesystem } = await import("@grb/platform-node/filesystem");
const { nodeCompression } = await import("@grb/platform-node/compression");
let clock = 0;
const eng = await bootEngine({
	filesystem: new NodeFilesystem(GAME),
	compression: nodeCompression,
	config: { gamePath: GAME },
	logger: quiet,
	getMilliseconds: () => clock,
});
const manager = new WindowManager();
manager.setGUIFactory({
	loadWindowPack: () => true,
	getWindow: () => {
		const win = manager.createWindow(9, new Region(37, 798, 846, 58));
		const b = new Button(new Region(0, 0, 846, 58));
		b.controlId = 0;
		win.addSubview(b);
		return win;
	},
	getWindowsCount: () => 1,
});
eng.guiHooks.windowManager = manager;
eng.guiHooks.windowPack = () => "GUIW13";
const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602", logger: quiet });
eng.cache.setSearchmap("AR0602", area.searchmap);
await eng.cache.prefetchArea("AR0602");
const map = eng.game.getMap("AR0602", true);
map.actors.length = 0;
map.Scripts.fill(null);
const pc = eng.createPartyMember({ classId: 2, level: 7, animId: 0x6000, hp: 60, name: "FIGHTER" });
pc.setPos({ x: 3666, y: 2878 }, true);
map.addActor(pc, true);
eng.game.joinParty(pc);
await eng.cache.prefetchCreature("IMOEN");
const imoen = eng.gameData.getCreature("IMOEN");
imoen.setPos({ x: pc.Pos.x + 30, y: pc.Pos.y }, true);
map.addActor(imoen, true);
eng.tryToTalk(pc, imoen);
console.log(
	"after talk: choose",
	eng.dictionary.get("DialogChoose"),
	"inDialog",
	eng.gameControl.inDialog(),
);
for (let t = 0; t < 6; t++) {
	clock += 66;
	eng.game.updateScripts();
	eng.timer.update();
	eng.updateDialogBehaviour();
}
console.log(
	"tick: choose",
	eng.dictionary.get("DialogChoose"),
	"contWin",
	!!GetContinueWindow(),
	"btnText",
	GetContinueWindow()?.getControl?.(0)?.text,
	"flags",
	eng.gameControl.getDialogueFlags(),
);
GetContinueWindow()?.getControl?.(0)?.performAction?.(ControlAction.Click);
for (let t = 0; t < 6; t++) {
	clock += 66;
	eng.game.updateScripts();
	eng.timer.update();
	eng.updateDialogBehaviour();
}
console.log(
	"after click: choose",
	eng.dictionary.get("DialogChoose"),
	"contWin",
	!!GetContinueWindow(),
	"flags",
	eng.gameControl.getDialogueFlags(),
	"inDialog",
	eng.gameControl.inDialog(),
	"btnText",
	GetContinueWindow()?.getControl?.(0)?.text,
);
