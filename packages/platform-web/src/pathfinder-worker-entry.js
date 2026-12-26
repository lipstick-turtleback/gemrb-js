// SPDX-License-Identifier: GPL-2.0-or-later

import { createPathFinderWorker } from "@gemrb-js/engine/core/PathFinderWorker.js";

const run = createPathFinderWorker({ getMilliseconds: () => performance.now() });
globalThis.addEventListener("message", ({ data }) => globalThis.postMessage(run(data)));
