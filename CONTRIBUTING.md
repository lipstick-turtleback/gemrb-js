# Contributing to GemRB.js

You can check the browser host, inspect a resource or improve the reference without owning a game. Start with the [local setup](README.md#play-it) and [documentation guide](docs/README.md).

## Report a problem

Check [known diagnostics](docs/engine/verification/known-issues.md) and the [open findings](docs/engine/found-issues.md). If you can reproduce a new issue, include the following details in your report.

- Game, edition, language and relevant mods or expansions.
- Operating system, browser version, and whether you used a folder, browser copy or local mount.
- Git revision from `git rev-parse --short HEAD`, the starting area or menu, and the shortest steps that reproduce the problem.
- The expected and actual results, plus the first relevant error.

Remove personal paths, account details and private URLs from logs. Do not attach installations, saves, copied game resources or full console dumps. A small synthetic fixture is particularly useful for parser and scripting bugs.

## Verify a fresh checkout

Use Node.js 26 and npm in a POSIX shell. Run commands at the repository root. The lockfile pins the dependencies.

```sh
npm ci
npm run test:public
npm run build:web
npm run inspect -- packages/formats/test/fixtures/gemrb-demo
```

The public suite runs selected tests under the same memory guard as the full suite. It explicitly disables installed-game tests. The final command should print `Resource pipeline OK.` You can also run [the browser host](docs/playing.md) without a game to check the launcher.

## Test data and verification

The full development setup uses the bundled [GemRB source archive](_refs_/gemrb-master.zip). After an archive update, move the previous extraction aside so removed files cannot linger. Extract the archive with a Unicode-aware ZIP tool. With Python 3 installed, run the following command.

```sh
python3 -m zipfile -e _refs_/gemrb-master.zip _refs_
```

Check that `_refs_/gemrb-master/gemrb/core` exists. The extracted tree stays untracked. See [reference sources](packages/engine-docs/reference-sources.md) for additional checkouts used in format research and citation checks.

| Local directory                               | Purpose                                                                                                       |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `_refs_/gemrb-master/demo`                    | Upstream demo. Inspect it with `npm run inspect -- _refs_/gemrb-master/demo`.                                 |
| `_blobs_/Baldur's Gate II Enhanced Edition`   | Primary installation for the engine and executable specification tests.                                       |
| `_blobs_/Baldur's Gate Enhanced Edition`      | BG:EE profile and expansion checks.                                                                           |
| `_blobs_/Icewind Dale Enhanced Edition`       | IWD:EE profile and resource checks.                                                                           |
| `_blobs_/Planescape Torment Enhanced Edition` | PST:EE profile and startup checks.                                                                            |
| `_blobs_/Icewind Dale II`                     | Optional original game, for later work. See [how to extract it](#take-a-game-out-of-a-gog-package-for-macos). |
| `_blobs_/bg2-demo/game`                       | Optional classic demo. See the [extraction script](scripts/extract-bg2-demo.sh) for prerequisites and usage.  |

Each commercial installation directory should contain its own `chitin.key`. The upstream GemRB demo and the classic BG2 demo are separate datasets.

### Take a game out of a GOG package for macOS

GOG's macOS package of Icewind Dale II holds the Windows game inside a wrapper. These commands take out only the game folder, without running the installer. They need nothing but macOS: its `tar` reads `.pkg` files, GNU `tar` does not. Put the package into `_blobs_/` and run them at the repository root.

1. Check that the package comes from GOG. The certificate chain should start with `Developer ID Installer: GOG Poland sp. z o.o.`

   ```sh
   pkgutil --check-signature _blobs_/icewind_dale_2_complete_en_v2_01_16618.pkg
   ```

2. Make a new, empty folder and extract the game into it. The first `tar` reads the inner archive, which GOG names `Scripts`. The second drops the eleven folders in front of the game's own files.

   ```sh
   mkdir "_blobs_/Icewind Dale II"
   tar -xOf _blobs_/icewind_dale_2_complete_en_v2_01_16618.pkg package.pkg/Scripts |
     tar -xf - -C "_blobs_/Icewind Dale II" --strip-components 11 \
       "./payload/Contents/Resources/game/Icewind Dale 2.app/Contents/Resources/drive_c/GOG Games/Icewind Dale II/*"
   ```

3. Count the files. This version of the package has 2538, about 1.4 GB.

   ```sh
   find "_blobs_/Icewind Dale II" -type f | wc -l
   ```

The path inside differs in other packages. To find it, look for the game's key file:

```sh
tar -xOf _blobs_/icewind_dale_2_complete_en_v2_01_16618.pkg package.pkg/Scripts | tar -tf - | grep -i chitin.key
```

### Run the checks

| Command                | Scope                                                                                                                   |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `npm run test:public`  | Selected checks with tracked fixtures only.                                                                             |
| `npm test`             | Full standard suite, including installed-game and reference checks. Use `npm run test:verbose` for individual results.  |
| `npm run test:changed` | The tests of what changed since `main`, and of everything that uses it. Says what it skips.                             |
| `npm run test:docs`    | Executable specification checks, including original game tables.                                                        |
| `npm run check`        | Formatting, source references, coverage records, documentation and repository rules. Requires local reference material. |
| `npm run test:demo`    | Classic BG2 demo checks when that installation is present.                                                              |
| `npm run test:data`    | Standard suite plus classic demo checks.                                                                                |

The [test kit](packages/test-kit/README.md) runs them all; `npm test` in the folder of a package runs that package.

Setting `GRB_TEST_EE=0` alone does not remove every local file dependency from the full suite. Use the public command for a checkout without installs. Keep test runs under the repository memory guard. See [working rules](AGENTS.md) for the full maintainer workflow.

## Prepare a change

1. Find the owning module in the [engine guide](docs/engine/README.md). Keep browser and operating system APIs in the hosts or platform adapters.
2. For engine behavior, identify the upstream source and add a focused regression test. Use synthetic data or redistributable fixtures. Record intentional deviations and link the relevant [mechanics chapter](packages/engine-docs/mechanics/index.md).
3. Update the documentation alongside the change. Regenerate port reports with `npm run port:report` when the ledger changes. Leave generated reports alone otherwise.
4. Review `git diff --stat` and `git diff --check`. Describe the change, how to reproduce it, the checks you ran and any unavailable datasets. For UI work, include the viewport size and a cropped image if useful.

Keep temporary files under `_tmp_/`. Never stage local game data or credentials. See the [project license](LICENSE) and [upstream credits](README.md#upstream-gemrb--our-oracle-and-our-thanks).
