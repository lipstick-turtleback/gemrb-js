// SPDX-License-Identifier: GPL-2.0-or-later
import { spawn } from "node:child_process";
import { fact } from "./progress.js";
/** A Mac that falls asleep would stop the training. It may again as soon as this process ends. */
export function stayAwake() {
	if (process.platform !== "darwin") return;
	spawn("caffeinate", ["-i", "-w", String(process.pid)], { stdio: "ignore" }).on("error", (error) =>
		console.log(fact("awake", `the computer may fall asleep: ${error.message}`)),
	);
}
