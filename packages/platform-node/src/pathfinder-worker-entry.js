// SPDX-License-Identifier: GPL-2.0-or-later
// A thread that looks for ways. Which module does it is told by the one who starts the thread.

import { parentPort, workerData } from "node:worker_threads";

const { createPathFinderWorker } = await import(workerData.module);
const run = createPathFinderWorker({ getMilliseconds: () => performance.now() });
parentPort.on("message", (job) => parentPort.postMessage(run(job)));
