# Chapter 2: The same files, anywhere

[Chapter 1, games that stop](1-games-that-stop.md) · [Contents](README.md) · Next: [Chapter 3, small pictures on large screens](3-small-pictures-on-large-screens.md)

_About 6 minutes._

## 1. Which machine will still be there?

If a program has to run on everything, the question is what everything has in common. There is one machine that is already on nearly every device, from a telephone to a television: the **web browser**. Several large companies keep it alive, on old processors and new ones, and they take great care that old pages go on working, since a browser
that breaks old pages is a browser that people leave.

So the engine is written in JavaScript, the language of the browser. It is not the fastest one, but it needs no building for a processor. When Apple changed the processors of its Macs, no page on the web had to be rebuilt.

A page can also be kept. Since 24 December the engine can be installed from the browser, and then it starts without a network. It reads the game from the folder that you point it to, and keeps saves for itself.

**What is true today:** it runs in Chrome and Edge on a computer. Phones and tablets are part of the goal, but nobody has tested them yet. A console lets in only what its maker allows, so there the way leads over its browser, if it has a good one. And only Baldur's Gate II: Enhanced Edition is
the target; its relatives start, but are not finished. It is a preview, not a finished product.

## 2. On the shoulders of others

Nobody has the source code of the original engine, except for those who own it. But for more than twenty years people have taken its files apart, byte by byte, and written down what they found. Out of this grew [GemRB](https://gemrb.org), a free engine written in C++ that plays these games. It is the reason why this
project could exist at all.

GemRB is a program that must be built for each system, too. What it has, and what lasts longer than any program, is **knowledge**: what happens on a hit, when a spell fails, in which order things are drawn. We wanted that knowledge in a form that runs everywhere.

The first commit is from 5 November 2026. On 6 November the first files of a free demo could be read, and out of them came a picture: the floor of one area, 1,600 × 1,152 pixels, without anybody on it. A day later people stood in it, and their scripts ran.

## 3. The wrong turn that looked like the fast way

That speed had a price that we did not see. The first version was a **simulation of our own**: we looked up how GemRB does something, and then wrote it in a structure that seemed nicer to us. In the first week that went splendidly. There was talk, there were spells and swords.

Then every new rule began to hurt. In this engine everything touches everything. A blow depends on the weapon, the armor, the spells on both, the luck, the script that watches, and the order in which all of that is asked. Where our structure was different, each rule had to be bent to fit, and each bend was a place for a mistake.

On 12 November we changed the plan: the same files as GemRB, the same names, the same order of calls. It meant writing the engine a second time. On 16 November the new one drew its first area, and somebody walked across it. On the 17th there was a fight, with a death at the end. The first version went into an archive as a source of
hints, and is still in the history of the project today.

> **Lesson 2. When you rebuild something large that works, copy its shape first and improve it later.** Our nicer structure was nicer only as long as we did not know what the old one was for.

## 4. The list that never ended

The best example of this lesson cost us a few days in the same month.

A browser does not like to wait. If you ask it for a file, it says "I will call you when I have it". The original engine works the other way: a script says "now cast this spell", the engine reads the spell from the disk, and goes on. Our idea was to find out beforehand which files a script could need, and fetch
all of them.

A script names a spell. The spell names a picture, a sound and a creature. The creature carries items and has a script, which names spells. Something was always missing: a table here, a person there. So the list was made more complete. When it was complete, **it never ended**. Held to three steps, it still took minutes, and still missed things.

What does GemRB do? Nothing at all. It reads a file at the moment when it needs it. So the clever list was thrown out on 19 November, and we looked for a way to let a browser do just that. There is one: the page reads small parts of the files in one go, without the promise to call back. Reading a small table took about a thousandth of a second.

> **Lesson 3. Before you build something clever, look how the simple thing does it.** Whoever solved the problem before you may have had less trouble, not less sense.

## 5. When nothing happens

Another lesson of these weeks came from saving a game in the browser. One clicked on "Save", and nothing happened. No message, no error, no saved game. For days.

There were three reasons at once, one behind the other. Each of them had been caught somewhere in the code, by a line that meant well: if this goes wrong, just go on. Since then there is a rule that nothing may fail in silence. Whatever goes wrong writes down what and why.

> **Lesson 4. An error that nobody sees costs more than one that stops everything.** Keep this one in mind. It comes back in Chapter 6, where wrong answers hide among the examples and nobody is told.

A smaller one, for a smile: a single test that failed tried to print the thing it had looked at. That thing was a window of the game, which knew its buttons, which knew their window, which knew its buttons. The error message grew to 120 gigabytes of memory. Since then every test runs with a guard beside it.

## 6. Seven weeks later

By 27 December, after nearly 3,300 commits, about 97 of 100 lines of GemRB that matter for these games had their counterpart. More than 12,000 tests hold it in place. In some 200 places the new engine does it differently on purpose, since the game's own files say so.

So wishes 1 to 3 had come true, on a computer at least: your own files, one program, no installer. Then we opened the game on a large screen.

Next: [Chapter 3, small pictures on large screens](3-small-pictures-on-large-screens.md)
