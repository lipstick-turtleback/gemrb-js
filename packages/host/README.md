# @gemrb-js/host

Connects [`@gemrb-js/engine`](../engine) to a web page. The engine knows nothing about browsers, and [`@gemrb-js/sdl`](../sdl/README.md) nothing about the engine; here they meet.

```js
import { createSDLVideo } from "@gemrb-js/host";

const video = await createSDLVideo(canvas, { width: 1024, height: 768 }); // the engine's own SDL driver, on this canvas
```

GPL-2.0-or-later, as the engine.
