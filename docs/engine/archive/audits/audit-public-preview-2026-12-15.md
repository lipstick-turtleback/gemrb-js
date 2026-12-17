# Public preview review · 2026-12-15

Baseline `02a18bcb`. Scope covers the current tracked tree, the browser entry point and setup from a Git archive without commercial game data. This review does not cover prior revisions or redistribution rights.

- The introduction buries setup after a long project history. The folder button label and the claim about HTTP do not match the host. A mounted installation uses the loopback server.
- The package declares GPL-2.0-or-later. The root lacks a license file. The pinned upstream archive contains the license text and separate notices.
- Three historical references contain a workstation path. The ignore list names individual installations and leaves other local game folders visible to Git.
- A clean install succeeds. The bundled GemRB demo inspection reports a working resource pipeline. System unzip on this Mac rejected two non-ASCII test paths in the source archive. Python's ZIP reader extracted the archive successfully.
- With no commercial installation, disabling the EE flag still leaves documentation tests reading retail resources. Two save archive tests also assume the temporary directory exists. A contributor needs an explicit check that works with tracked fixtures alone.
- The tracked file inventory includes the upstream archive, GemRB demo fixtures and four gameplay screenshots. No installed commercial game directory was tracked. A simple text search for common private key and token formats found no matches. This is a limited check of the working tree.
