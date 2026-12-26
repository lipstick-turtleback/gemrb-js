# @gemrb-js/test-kit

Runs the tests of this repository, and only those that a change can break.

```sh
gemrb-test                       # everything
gemrb-test --changed             # the changed projects and all that use them
gemrb-test --changed --only      # the changed projects alone, for while you work
gemrb-test --project upscalers   # a project and all that use it
gemrb-test <file> …              # these files
```

Who uses whom is read from the `package.json` files ([`projects.js`](src/projects.js)); there is no list to keep.

Every run is held to 4 GB for all its processes together ([`mem-guard.js`](src/mem-guard.js)), and each test process to 1.25 GB, because a
port of a program that managed its own memory leaks easily. A failing comparison of large objects prints a short message
instead of filling the memory ([`assert-bounds.js`](src/assert-bounds.js)).

For tests and tools it also has `/game-folder` (where the games are), `/fake-folder` (a folder that a player picked, in memory),
`/browser` (a hidden browser that draws) and `/measure-windows` (windows of the game whose text or pictures do not fit).

GPL-2.0-or-later.
