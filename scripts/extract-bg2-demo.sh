#!/usr/bin/env bash
# Extract a canonical Infinity Engine data root from the BG2 demo ISO.
#
# Requires:
#   brew install sevenzip unshield
#
# Usage:
#   scripts/extract-bg2-demo.sh <demo.iso> [target]
#
# Output:
#   <target>/game/
#
# Notes:
#   - Never modifies the source ISO.
#   - Builds in a temporary directory.
#   - Preserves the previous game root if extraction fails.
#   - Disc files override staged installer files.
#   - Detects filename collisions.
#   - Validates KEY, TLK, and BIFF headers.
#
# This prepares data for custom loaders; it does not guarantee
# that the original demo is playable in GemRB.

set -Eeuo pipefail
IFS=$'\n\t'

die() {
  printf 'ERROR: %s\n' "$*" >&2
  exit 1
}

log() {
  printf '\n==> %s\n' "$*"
}

warn() {
  printf 'WARNING: %s\n' "$*" >&2
}

usage() {
  echo "Usage: $0 <demo.iso> [target-dir]"
  exit 2
}

[[ $# -ge 1 && $# -le 2 ]] || usage

for tool in 7zz unshield find cp mv mktemp python3; do
  command -v "$tool" >/dev/null 2>&1 ||
    die "Missing dependency: $tool"
done

ISO_INPUT="$1"
TARGET_INPUT="${2:-_blobs_/bg2-demo}"

[[ -f "$ISO_INPUT" ]] ||
  die "ISO not found: $ISO_INPUT"

ISO="$(
  cd "$(dirname "$ISO_INPUT")"
  printf '%s/%s' "$PWD" "$(basename "$ISO_INPUT")"
)"

mkdir -p "$TARGET_INPUT"
TARGET="$(
  cd "$TARGET_INPUT"
  pwd -P
)"

# Keep working files on the same filesystem as the target.
WORK="$(mktemp -d "$TARGET/.extract.XXXXXXXX")"
DISC="$WORK/disc"
STAGE="$WORK/stage"
GAME="$WORK/game"

BACKUP="$TARGET/.game.backup.$$"

cleanup() {
  local status=$?

  if [[ $status -ne 0 ]]; then
    warn "Extraction failed (exit $status)"

    # Restore the old root if the final replacement failed.
    if [[ -d "$BACKUP" && ! -e "$TARGET/game" ]]; then
      mv "$BACKUP" "$TARGET/game" || true
    fi
  fi

  rm -rf -- "$WORK"

  exit "$status"
}

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

mkdir -p "$DISC" "$STAGE" "$GAME"

log "Checking ISO"

7zz t "$ISO" >/dev/null ||
  die "ISO integrity check failed"

log "Extracting ISO"

7zz x -y "$ISO" "-o$DISC" >/dev/null ||
  die "Unable to extract ISO"

[[ -f "$DISC/data1.cab" ]] ||
  die "InstallShield data1.cab not found"

[[ -f "$DISC/data1.hdr" ]] ||
  die "InstallShield data1.hdr not found"

log "Extracting InstallShield cabinet set"

# data1.cab is the entry point for this InstallShield set.
# unshield uses the associated metadata and cabinet volumes.
(
  cd "$DISC"
  unshield -d "$STAGE" x data1.cab
) || die "InstallShield extraction failed"

log "Constructing canonical game root"

mkdir -p \
  "$GAME/data" \
  "$GAME/movies" \
  "$GAME/override" \
  "$GAME/scripts" \
  "$GAME/sounds" \
  "$GAME/music" \
  "$GAME/characters" \
  "$GAME/save" \
  "$GAME/portal"

# Build a deterministic index of files from the installer and CD.
#
# The Python step:
#   1. Discovers installed game resources.
#   2. Normalizes paths into a canonical layout.
#   3. Applies precedence: stage, then disc.
#   4. Detects collisions instead of silently ignoring them.
#   5. Copies resources and validates essential signatures.
#
# Python is used only for filesystem organization, not
# for parsing game resource structures.

python3 - "$STAGE" "$DISC" "$GAME" <<'PY'
from __future__ import annotations

import os
import shutil
import struct
import sys
from pathlib import Path

stage, disc, game = map(Path, sys.argv[1:])

ROOT_FILES = {
    "chitin.key",
    "dialog.tlk",
    "dialogf.tlk",
    "baldur.ini",
    "keymap.ini",
}

RESOURCE_DIRS = {
    "data",
    "movies",
    "override",
    "scripts",
    "sounds",
    "sound",
    "music",
    "characters",
    "portraits",
    "fonts",
}

# Loose resources are typically installed in override.
OVERRIDE_EXTENSIONS = {
    ".2da", ".are", ".wed", ".cre", ".itm",
    ".spl", ".bcs", ".bs", ".dlg", ".sto",
    ".eff", ".bam", ".bmp", ".mos", ".chu",
    ".pro", ".vvc", ".vef", ".ids", ".ini",
    ".wmp", ".gam", ".sav",
}

selected = {}
collisions = []


def canonical_path(path: Path) -> Path | None:
    parts = path.parts
    lower = [part.lower() for part in parts]

    name = path.name
    name_lower = name.lower()
    suffix = path.suffix.lower()

    if name_lower in ROOT_FILES:
        return Path(name_lower)

    # Locate recognizable game directories even when
    # InstallShield adds arbitrary hd0_* prefixes.
    for index, component in enumerate(lower[:-1]):
        if component in RESOURCE_DIRS:
            relative = Path(*parts[index + 1:])

            if component == "sound":
                component = "sounds"

            return Path(component) / relative

    # BIFF files may appear in flattened cabinet directories.
    if suffix == ".bif":
        return Path("data") / name

    # Other recognizable loose resources.
    if suffix in OVERRIDE_EXTENSIONS:
        return Path("override") / name

    return None


def collect(source: Path, priority: int):
    for root, dirs, files in os.walk(source):
        dirs.sort(key=str.casefold)
        files.sort(key=str.casefold)

        for filename in files:
            src = Path(root) / filename
            relative = src.relative_to(source)

            dest = canonical_path(relative)

            if dest is None:
                continue

            # Detect case-insensitive collisions even on Linux.
            key = str(dest).casefold()
            previous = selected.get(key)

            if previous is not None:
                old_priority, old_src, old_dest = previous

                if priority == old_priority:
                    collisions.append(
                        (str(dest), str(old_src), str(src))
                    )
                    continue

                if priority < old_priority:
                    continue

            selected[key] = (priority, src, dest)


# Stage first, then disc.
collect(stage, priority=0)
collect(disc, priority=1)

if collisions:
    print("Ambiguous resource collisions:", file=sys.stderr)

    for dest, first, second in collisions[:30]:
        print(f"  {dest}", file=sys.stderr)
        print(f"    {first}", file=sys.stderr)
        print(f"    {second}", file=sys.stderr)

    sys.exit(1)

for _, src, relative in sorted(
    selected.values(),
    key=lambda item: str(item[2]).casefold(),
):
    dest = game / relative
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src, dest)


def require(name: str) -> Path:
    path = game / name

    if not path.is_file():
        raise RuntimeError(f"Missing required file: {name}")

    return path


def signature(path: Path, expected: bytes):
    with path.open("rb") as handle:
        actual = handle.read(len(expected))

    if actual != expected:
        raise RuntimeError(
            f"Invalid signature in {path.name}: "
            f"{actual!r}, expected {expected!r}"
        )


key = require("chitin.key")
tlk = require("dialog.tlk")

signature(key, b"KEY V1  ")
signature(tlk, b"TLK V1  ")

biffs = list(game.rglob("*.bif"))
biffs += list(game.rglob("*.BIF"))

if not biffs:
    raise RuntimeError("No BIFF archives extracted")

for bif in biffs:
    with bif.open("rb") as handle:
        header = handle.read(8)

    if header not in (b"BIFFV1  ", b"BIFCV1.0"):
        raise RuntimeError(
            f"Unexpected BIFF signature: {bif}: {header!r}"
        )

# KEY header:
#   signature          8 bytes
#   bif_count          uint32 LE
#   resource_count     uint32 LE
with key.open("rb") as handle:
    header = handle.read(16)

bif_count, resource_count = struct.unpack_from(
    "<II", header, 8
)

print()
print("Infinity Engine data root:")
print(f"  KEY:       {key.name}")
print(f"  TLK:       {tlk.name}")
print(f"  BIFFs:     {len(biffs)}")
print(f"  KEY BIFFs: {bif_count}")
print(f"  Resources: {resource_count}")
print(f"  Files:     {len(selected)}")

if bif_count > len(biffs):
    print(
        "WARNING: KEY references more BIFF archives "
        "than were extracted.",
        file=sys.stderr,
    )

PY

log "Publishing game root"

# Replace only after the new game root passes validation.
if [[ -e "$TARGET/game" ]]; then
  [[ -d "$TARGET/game" && ! -L "$TARGET/game" ]] ||
    die "Existing game root is not a normal directory"

  mv "$TARGET/game" "$BACKUP"
fi

mv "$GAME" "$TARGET/game" ||
  die "Unable to publish game root"

rm -rf -- "$BACKUP"

log "Extraction complete"

echo "Game root: $TARGET/game"
du -sh "$TARGET/game"

echo
echo "Use this path with your JavaScript resource loaders."
