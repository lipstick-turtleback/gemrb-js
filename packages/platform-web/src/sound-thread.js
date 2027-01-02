// The script of the page's sound thread: SDL's mixer, with the echo of the engine's sound driver.
// SPDX-License-Identifier: GPL-2.0-or-later

import { EchoBus } from "@gemrb-js/engine/plugins/SDLAudio/EchoBus.js";
import { registerMixer } from "@gemrb-js/sdl/web/sound-thread";

registerMixer({ echo: (SDL, spec) => new EchoBus(SDL, spec) });
