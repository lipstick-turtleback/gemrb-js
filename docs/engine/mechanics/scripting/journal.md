# Journal state

The structural runtime owns a [journal](../../../../packages/engine/src/core/Journal.js)
shared by dialogue transitions and script actions. Records use the core GAM
parser and writer fields. Each entry holds an unsigned string reference,
game time, and four bytes for chapter, the opaque byte at offset 9, section
and group. Sections are Main 0, Unsolved 1, Solved 2, User 3 and UserBit 4.
GAM loading appends records verbatim in file order, including duplicates,
without feedback (`Game.h:109–129`, `Game.cpp:1100–1127`,
`GAMImporter.cpp:553–565,679–693`).

Adding an entry finds the first match by string reference. If it is already
in the same section, the operation leaves its group and timestamps alone.
A move to another section updates group, chapter and time in place, except
when moving to Solved with a nonzero group. That branch deletes the requested
group and appends a new entry. If the old entry belongs to a different group,
it can survive and share the string reference. Adding a Solved entry with
no existing match does not delete its group. Chapter comes from `CHAPTER`
unless `NO_NEW_VARIABLES` is set, in which case it is zero
(`Game.cpp:1029–1066`).

Deleting by reference removes all matching entries, and the invalid
reference clears the journal. Deleting a group removes all matching group
bytes. `SetQuestDone` and `JournalEntryDone` first delete the string reference
and then add it as Solved, so they take the add-without-match path
(`Game.cpp:1009–1027`, `Actions.cpp:3853–3869`).

A dialogue journal transition uses the solved and unsolved bits to select
its section. With journal sections enabled, the four combinations map to
UserBit, Unsolved, Solved and Main. Otherwise they all map to Main. Bits
16–23 carry the group (`DialogHandler.cpp:27–48`).

Only appending a new entry emits feedback. The message uses the JournalChange
heading and the first line of the feedback reference, defaulting to the
entry text. The onscreen variant requests a duration of 120. The JournalChange
sound plays independently of the miscellaneous text feedback setting.
The port emits text and sound separately for the host to render
(`Game.cpp:1068–1097`).
