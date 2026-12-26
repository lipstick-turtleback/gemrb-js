// SPDX-License-Identifier: GPL-2.0-or-later
/**
 * The game's settings in every scene: those of a player who has changed nothing, but the game never pauses by itself.
 * They are the check's own, so that a new default of the web page changes no picture. The engine takes every other value
 * from GemRB's `defaults.ini`.
 */
export const SETTINGS = `[Program Options]
Display Movie Subtitles = 1
Display Subtitles = 1
Tooltips = 20
Volume Ambients = 50
Volume Movie = 70
Volume Music = 50
Volume SFX = 50
[Game Options]
Always Dither = 1
Auto Pause State = 0
Bored Timeout = 3000
Cheats = 0
Difficulty Level = 1
Gore = 1
Subtitles = 1
[Graphics]
Zoom Lock = 0
`;
