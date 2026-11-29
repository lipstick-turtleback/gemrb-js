# GemRB unit-test oracle fixtures

Vendored verbatim from the GemRB upstream checkout
(`_blobs_/gemrb-master/gemrb/tests/resources/{2DAImporter,IDSImporter,streams}/`,
commit-time snapshot), where they serve GemRB's own C++ unit tests
`tests/{2DAImporter,IDSImporter}/Test_*.cpp` and
`tests/core/Streams/Test_DataStream.cpp`. The `*.bin` files are the stream
fixtures: `file_le.bin` (the scalar/string/geometry layout the read laws are
pinned against), `file_encrypted.bin` (an `0xFFFF` XOR-encrypted 0…63 sequence)
and `write_check_le.bin` (the exact 35 bytes the write laws must produce).

License: GPL-2.0-or-later (GemRB project) — same license as this repository,
so they may be committed here as test fixtures (AGENTS.md rule 2). The suites
that consume them (`packages/engine/test/gemrb-oracle-*.test.js`,
`upstream-stream-pins.test.js`) port those
C++ expectations 1:1; decision record: `docs/engine/decisions.md`
("GemRB unit-test oracle", 2026-11-08).

Do not "fix" the files — they are upstream's ground truth, including the
quirky ones (`sample.2da`'s tab-padded `MADNESS` row, `sample.ids`'
duplicate symbols and bare-value line).
