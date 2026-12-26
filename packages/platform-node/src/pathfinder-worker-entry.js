// SPDX-License-Identifier: GPL-2.0-or-later

import { parentPort } from "node:worker_threads";
import { createPathFinderWorker } from "@gemrb-js/engine/core/PathFinderWorker.js";

const run = createPathFinderWorker({ getMilliseconds: () => performance.now() });
parentPort.on("message", (job) => parentPort.postMessage(run(job)));
