# Fir Loop

A 3D Christmas tree you program with one line of code, then wrap up and send to someone.

```
hsl(y*1.5 + a - t*0.12, 0.95, 0.5)
```

That line runs once for each of the 600 lights, on every frame.

## The three pages

- **Home.** Santa's sleigh crosses the moon, circles the dark tree and lights it. Scroll down for the story.
- **Decorate** (`#studio`). The editor, music, gift links and code for real lights.
- **Advent doors** (`#doors`). A house with 24 windows. One opens each day in December, with a new trick for the lights. Outside 1 to 23 December they can all be opened.

## What it does

- **Live code.** Type an expression and the tree changes as you type. If a line is broken, the last working one keeps running and the mistake is underlined.
- **Sliders from your code.** The numbers in your line (up to eight) become sliders.
- **Twelve starting programs**, and a button that invents new ones.
- **Four carols** played by a small built-in synth. Programs can use `beat`, `hit` and `note` to follow the music.
- **Gift links.** The program, names, message and song are stored in the link, so no server or account is needed. A gift can stay sealed until 25 December.
- **Real lights.** Any program can be exported as a FastLED sketch for an ESP32 and a WS2812B string.

## Put it online with GitHub Pages

There is no build step. Push these files to the top level of a repository, then go to **Settings → Pages**, choose **Deploy from a branch**, pick `main` and `/ (root)`, and save. After a minute or so it is live at `https://YOUR-USERNAME.github.io/YOUR-REPO/`.

To run it on your computer, open `index.html`.

## How it works

| File | Job |
| --- | --- |
| `js/lang.js` | The language: tokeniser, typed parser, and output as JavaScript closures or C++ |
| `js/scene.js` | The WebGL 2 scene, with no libraries. About 50,000 needles are each lit by their three nearest bulbs |
| `js/audio.js` | The bell synth, scores and beat timing |
| `js/doors.js` | The 24 Advent lessons |
| `js/app.js` | The three pages, editor, gifts and the frame loop |

Gift links contain code written by other people, so programs are parsed and never passed to `eval`.

## Good to know

- Anyone with a gift link can read what is inside it. The 25 December seal is for fun and is not a lock.
- Programs that use `rand`, `rnd` or `noise` may place some lights differently on real hardware.
- The exported sketch has no music input. `beat` and `hit` keep a steady 100 beats a minute.

## Licence

MIT. The fonts in `fonts/` (Berkshire Swash, Familjen Grotesk, Martian Mono) are under the SIL Open Font License. The carols are all in the public domain.
