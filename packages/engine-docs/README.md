# How the Infinity Engine works

The rules of the engine behind Baldur's Gate, Icewind Dale and Planescape: Torment, written so that somebody could build it again
in another language: file formats, boot, clocks, scripts, movement, combat, magic, items, dialogue, saves, drawing and sound.

- **Every page is proven.** Its test runs the rule in [GemRB.js](../engine), and where the page names a number from the games, reads the
  games. `npm run test:docs:coverage` lists each page with its test.
- **Every rule says where it is from**, mostly as a line of [GemRB](https://gemrb.org) (`Actor.cpp:7573`).

| Start here                                   | For                                                              |
| -------------------------------------------- | ---------------------------------------------------------------- |
| [Overview](overview.md)                      | the parts of the engine and how they work together               |
| [Mechanics](mechanics/index.md)              | one page for each rule or format, in the order a game meets them |
| [Reconstruction plan](specification-plan.md) | the order in which to build a compatible engine                  |
| [Reference sources](reference-sources.md)    | who is right when GemRB, Near Infinity, WeiDU and IESDP disagree |
| [Tests](test/README.md)                      | which question each test answers, and how to run them            |

```sh
npm run test:docs            # the tests of this folder
npm run test:docs:coverage   # which page has which test
```

How the JavaScript port is going is a different matter and has [its own folder](../../docs/engine/README.md). What a package adds to the
engine is described in that package, for example the [finer pictures](../finer-pictures/docs/how-it-works.md).

Licensed under the GPL, version 2 or later, like GemRB.
