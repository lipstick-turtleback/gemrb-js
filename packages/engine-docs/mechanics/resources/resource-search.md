# Resource search order and overrides

[Executable tests](../../test/resources/resource-search.test.js) · [Cached-directory pins](../../test/resources/resource-search.directories.test.js) · [Mount order](../../test/resources/resource-search.mount.test.js) · [Language-BIFF merge](../../test/resources/resource-search.merge.test.js) · [Resolve order and case](../../test/resources/resource-search.order.test.js) · [Specification](../index.md) · [Game profiles](../runtime/game-profiles.md) · [KEY and BIFF](resource-archives.md) · [2DA](2da-format.md) · [IDS](ids-symbols.md)

**Contract.** A resource request supplies a name and either a specific class or an ordered list of format descriptors. Select the first successful result under the requested operation. A membership test, an open stream and a decoded object answer different questions. Do not equate any of them with the presence of a KEY row.

## Construct the search path

Maintain an ordered array of source instances. Each instance has a description used for replacement, a location, a membership operation and an open operation. The description is neither the location nor a unique key. Earlier sources win **within one format**. The order below follows GemRB `core/Interface.cpp:333–425`, with home and installation directories expanded from `Interface.cpp:208–279`.

| Order | Source in insertion order                            | Mount behavior                                                                                                           |
| ----: | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
|     1 | CachePath                                            | Plain directory, allow empty. Failed registration aborts initialization.                                                 |
|     2 | Each configured ModPath in order                     | Cached directories. First mod wins a collision.                                                                          |
|     3 | GemRB override for GameType, then override/shared    | Cached. For auto reserve a null source in the game-specific position.                                                    |
|     4 | User profile if available                            | Movies, portraits, sounds, scripts, override. Optional home mounts use silent mode.                                      |
|     5 | Game installation                                    | Localized movies, movies, portraits, localized sounds, sounds, scripts, override.                                        |
|     6 | GameDataPath, then its nested Data folder if present | Cached loose files, including the installer layout data/Data.                                                            |
|     7 | CD entries                                           | For each CD index, visit configured roots in their supplied order. Append the configured data directory where it exists. |
|     8 | GamePath/chitin.key                                  | Required in GemRB. Merge matching language-specific BIFFs from GameLanguagePath/data into this source.                   |
|     9 | GemRB unhardcoded/GameType, then unhardcoded/shared  | Cached defaults behind the game. Reserve a null type slot for auto as in step 3.                                         |
|    10 | Optional custom fonts                                | Plain directory at the end of the search path.                                                                           |

Movies and sounds use plain directories. Portraits, scripts and overrides use cached directories. The game language path prefixes only the two localized entries in step 5. The character directory is not an implicit override. The [home profile lookup](../runtime/game-profiles.md#profile-script-and-table-selection) can skip all of step 4.

After the defaults and before custom fonts, initialize the script engine unless running as a library. Reopen the two type-specific GemRB sources with the selected type and replace their reserved positions by description. Moving the override to the end would incorrectly let game data replace engine fixes. Moving unhardcoded tables to the front would incorrectly hide game modifications.

The [JS mount procedure](../../../engine/src/core/Interface.js) receives the already selected type. The [scheduler](../../../engine/src/core/Resources/game-sources.js) supplies static named sets only where they exist and uses shared sets separately. GemRB stops on a failed KEY mount. The JS harness can continue on loose files, logs the missing key and mounts the low-priority defaults separately. It cannot resolve archived resources without the key.

## Expansions in an archive (ADDON-1)

Port addition (rule 25). An Enhanced Edition installs an expansion as one ZIP, `dlc/<name>.zip`, with a `mod.key` and the same folders as the game: `lang`, `data`, `movies`, `music`, `override`. GemRB does not read it; its players unpack it into the game with a tool.

- **Reading.** `ArchiveFilesystem` (`packages/formats/src/core/Resources/archive-fs.js`) shows a ZIP in `dlc` as a folder. The files in it are stored without compression, so each is read in place. A compressed one is refused by its name. A file that is no archive stays a plain file.
- **Order.** The folders of the expansion and its `mod.key` are mounted right before `chitin.key`, after the game's own overrides. An archive that the key names and the ZIP does not have is the game's.
- **Windows stay the game's.** CHU, MOS, BAM and BMP that both have come from `chitin.key`. Those of Siege of Dragonspear are made for the menus of patch 2.0, which no CHU describes: with them the start page had no background.
- **Texts and music.** The expansion's `dialog.tlk` holds the texts of the game too and replaces it. Its music comes first.
- **In the browser** the copies are kept for each file in the ZIP, not for the 2 GB as a whole.
- **Films** (`.wbm`) are listed in the key file as well, so they are found as resources.

Tests: `packages/formats/test/archive-fs.test.js`, `packages/engine-docs/test/world/campaigns.test.js`.

## Source operations and failure cases

- **AddSource.** Open before modifying the array. Failed open returns false and normally warns. Plain directory admission performs one extra iterator increment after the first entry has been selected. Without the allow-empty flag, zero or one visible entries therefore fail the test. This quirk does not apply to cached directories. See `core/ResourceManager.cpp:72–100` and `core/System/VFS.cpp:752–780`, `VFS.cpp:795–813`.
- **Flags.** Bit 0 (mask 0x01) means replace the first equal description at its existing index. If no description matches, return true after a successful open but do not append. Mask 0x02 bypasses the plain-directory emptiness test. Mask 0x04 suppresses the manager's mount warnings. Combine masks with bitwise OR. `ResourceManager.h:21–23`.
- **Merge.** AddPathToSource invokes MergeBifsFromPath on the first exact description match and stops. A missing match leaves the array unchanged. A language BIFF changes a KEY archive path without gaining a new search position. Upstream enters its enumeration with `do` … `while (++dirIt)`, so an **existing but empty** language data directory still runs the body once with `GetName()` returning the empty string for the null entry (`core/System/VFS.cpp:737–741`); `data/` then matches the first `data/…` KEY name once resized to five characters, replacing that archive with an empty name. `Interface.cpp:388–391` guards the call with `DirExists`, so the edge needs a language data directory that holds no `.bif`. The port iterates only valid entries and is immune; the [merge pins](../../test/resources/resource-search.merge.test.js) hold that immunity (`KEYImporter.js:401–420`). See `ResourceManager.cpp:102–110` and [archive merging](resource-archives.md#decode-the-index).
- **Cached directory.** Refresh clears the name cache, enumerates files and inserts their names using a case-insensitive comparator. Case collisions log an error and retain the first inserted spelling. Build name + dot + extension for the probe. Open using the stored filename spelling. A new filename cannot be found through an old snapshot until refresh. Deleting a cached file can leave membership true while opening fails. The cache holds names, not file bodies. `plugins/DirectoryImporter/DirectoryImporter.h:37`, `DirectoryImporter.cpp:57–129`. The [cached-directory pins](../../test/resources/resource-search.directories.test.js) hold each of those clauses: a `Foo.bam`/`foo.bam` collision keeps `Foo.bam`, logs the later spelling once and stays a member under either case; the key is name + dot + extension, so another class misses; a file added after open is invisible until `refresh` (`:69`, `:57–65`); and a deleted file keeps answering membership while `getResource` opens `path + *lookup` and returns null (`:105–129`).
- **Extension.** For class requests use TypeExt. BIO uses res when BIOGRAPHY_RES is set and bio otherwise. Unknown class IDs log an error and produce an empty extension. Descriptor requests use the descriptor extension and KEY type. `ResourceManager.cpp:17–70`.
- **Case.** Two layers answer a case-mismatched name, and only the first is a map. A cached directory keys its set with `CstrLessCI` (`plugins/DirectoryImporter/DirectoryImporter.h:37`), and the KEY's table is `ResRefMap = std::unordered_map<ResRef, T, CstrHashCI>` (`core/Resource.h:28`, `core/Strings/CString.h:56`, `core/Strings/StringMap.h:39`), so a request for `bolt` finds the row the KEY stores as `BOLT` and `foo` finds `Foo.bam`. A plain directory holds no map: `FindIn`/`SearchIn` build the probe with `PathJoinExt` (`DirectoryImporter.cpp:27–35`), which runs `ResolveCase` on the result (`core/System/VFS.h:105–123`). That walk (`core/System/VFS.cpp:327–356,358–384`) rewrites one component per call against the real directory listing, starting only after a prefix that exists exactly, and `config.CaseSensitive` gates it — false, and the path comes back untouched. Two consequences: every mount path built with `PathJoin` is resolved the same way, and on a case-sensitive volume a plain-directory miss becomes a hit. The port ports the walk (`packages/formats/src/core/System/VFS.js:112–159`, from `pathJoin`/`pathJoinExt` at `:37,:44`; ResolveCase is unit-tested by `batch49-vfs.test.js`; a host may answer a name from its own map, `realNameSync`, in place of the listing, NAMELIST-1) and relies on it rather than on the host: its `DirectoryImporter.open` (`packages/formats/src/plugins/DirectoryImporter/DirectoryImporter.js:52–57`) does not resolve the mount path itself, unlike `DirectoryImporter.cpp:15–24`, because every caller reaches it through `pathJoin` — a direct `addSource("Override", …)` on a case-sensitive host would therefore differ. The [resolve-order pins](../../test/resources/resource-search.order.test.js) hold the two layers apart: `resolveCase` returns the on-disk spelling with the gate on and the input with it off, a plain directory's probe follows it, and the cached set answers regardless of the gate.
- **A KEY row is not a readable file.** `HasResource` answers from the resource table (`plugins/KEYImporter/KEYImporter.cpp:201–204`), but `GetStream` refuses a row whose BIF is not `found`, logging `Cannot find {}... Resource unavailable.` (`:211–225`), and refuses `type == 0` outright (`:211–214`). That is the concrete reason the Contract above keeps membership, an open stream and a decoded object apart; the port keeps both halves (`KEYImporter.js:423–468`).

## Dispatch algorithm

For an empty name return false for membership or null for a read without visiting any source. For each nonempty request use the following loop order. A failed parse here means a factory returning no object. The code does not establish a general recovery rule for exceptions thrown by a decoder.

| Request                 | Outer loop                      | Inner loop | Stop at                                                          |
| ----------------------- | ------------------------------- | ---------- | ---------------------------------------------------------------- |
| Exists with one class   | Single type                     | Sources    | First positive membership result                                 |
| Exists with descriptors | Registered descriptors in order | Sources    | First positive membership result                                 |
| GetResourceStream       | Single type                     | Sources    | First successfully opened stream                                 |
| GetResource             | Reordered descriptors           | Sources    | First stream from which the descriptor creates a non-null object |

For decoded resources, a zero preferred type preserves registration order. For a nonzero preference visit the original descriptor list once. Prepend each matching KEY type to a fresh list and append every other entry. Multiple matching descriptors arrive in reverse order. A failed stream open or unsuccessful factory returns control to the **next source for the same descriptor**. Restart from the first source for the next descriptor. At most D × S source probes occur for D descriptors and S mounted sources, excluding work performed inside the factories.

On exhaustion return false or null. Unless silent, a failed single-class operation names the expected extension. A descriptor miss lists the extensions in original registration order even if the preferred type changed the actual search order. Successful reads can log the supplying description. Membership does not invoke a decoder. GemRB `ResourceManager.cpp:112–227` and [the JS manager](../../../formats/src/core/ResourceManager.js).

### Runnable precedence example

The example uses symbolic payloads. Treat "bad" as an openable stream rejected by its decoder. The source order is mod, KEY. The numbers here are synthetic descriptor keys.

```js
function resolve(formats, sources, preferred = 0) {
  const order = [];
  for (const format of formats) {
    if (preferred && format.key === preferred) order.unshift(format);
    else order.push(format);
  }
  const probes = [];
  for (const format of order) {
    for (const source of sources) {
      probes.push(source.name + "." + format.ext);
      const stream = source[format.ext];
      if (stream == null || stream === "bad") continue;
      return { result: stream, probes };
    }
  }
  return { result: null, probes };
}
const formats = [
  { key: 1, ext: "a" },
  { key: 2, ext: "b" },
];
const sources = [
  { name: "mod", a: "bad", b: "local" },
  { name: "key", a: "base" },
];
console.assert(resolve(formats, sources).result === "base");
console.assert(resolve(formats, sources).probes.join() === "mod.a,key.a");
console.assert(resolve(formats, sources, 2).result === "local");
console.assert(resolve(formats, sources, 2).probes.join() === "mod.b");
const sameKey = [
  { key: 1, ext: "a" },
  { key: 1, ext: "b" },
];
console.assert(resolve(sameKey, sources, 1).result === "local");
console.assert(resolve(formats, [{ name: "empty" }]).result === null);
```

For these same sources an ordinary stream request for a returns "bad". A positive Exists test for a says nothing about whether the decoder will accept it. A common error is choosing the mod's b before the KEY's a on the first call. That reverses the two loops.

## Independent checks

IESDP `file_formats/ie_formats/key_v1.htm` describes the distinction between archive and override resources. NearInfinity `src/org/infinity/resource/key/BIFFResourceEntry.java` lines 146–156 resolves an override first unless instructed to ignore it. WeiDU `src/load.ml` lines 633–652 searches configured override paths when permitted. These sources agree on the ordinary loose override versus BIFF case. They do not determine the position of GemRB's own tables or its plugin descriptor order.

[Search path tests](../../../engine/test/resource-manager-sync.test.js) check lazy access, override priority, fallback defaults and compressed archive caching. [Descriptor tests](../../../formats/test/r1415-resourcemanager-logs.test.js) cover preferred type and diagnostics. Reproduce the two-descriptor collision separately from a real installation. Successful loading of a single-format resource cannot exercise the order of both loops. The [executable tests](../../test/resources/resource-search.test.js) pin that collision: a stream its decoder rejects sends the walk to the next source for the same descriptor, the next descriptor restarts at the first source, a preferred type prepends its matches (so two arrive reversed) while the miss diagnostic still lists registration order, and the AddSource flags, the one-entry refusal and the empty-name guard behave as the tables above say. The [resolve-order pins](../../test/resources/resource-search.order.test.js) put the order back on real importers over a temp tree: one resref mounted in three places resolves to the earliest mount and the next mount takes over when a file goes, a later mount's first-registered format beats an earlier mount's second one (the descriptor loop is the outer one), and `ResolveCase` rewrites a path only while `CaseSensitive` is on while a cached set needs no walk. The [cached-directory pins](../../test/resources/resource-search.directories.test.js) pin the case collision, the snapshot, the membership-versus-open split and the "membership does not invoke a decoder" rule (a counting factory sees zero calls on `exists` and one on `getResource`). That last item used to sit in this list; a counting descriptor replaced it.

Both items this section used to leave open are now pinned, each by a fixture that supplies every seam the builder takes:

- **The ten-row mount order** ([mount order](../../test/resources/resource-search.mount.test.js)) drives `initializeSearchPath` over a real temporary tree — a synthetic `chitin.key`, the vendored override and unhardcoded sets, the profile seams and `data/Data` — and asserts the twenty resulting `description@path` pairs in order, including the same description appearing at the profile path and again at the game path, and `Mod paths`/`CD0` adding nothing when the config has none. What that does **not** pin is which folders a _shipped_ install actually has: presence rules are the installer's, and the test supplies them.
- **The language-BIFF merge** ([merge](../../test/resources/resource-search.merge.test.js)) builds a KEY with two BIF rows, lists one matching archive in a language directory, and asserts the matched row is replaced in place — bare name, `dir/name` path, locator 0, `found` — while the other row keeps its path and the source count is unchanged; a directory entry the KEY does not name changes nothing, and `addPathToSource` with a description no source carries is a no-op. The merge drops the `data/` prefix the KEY stored (`KEYImporter.cpp:186–196`), which the assertion records.
