# 2027 New Year Countdown

[한국어](README.md) | **English**

A New Year countdown made to be projected on a wall. Happy New Year, and use it however you like.

**Open it now: https://kimsaandev.github.io/countdown2027/**

[![2027 HAPPY NEW YEAR](preview.jpg)](https://kimsaandev.github.io/countdown2027/)

Before midnight, mother-of-pearl numerals float over black water. During the last ten seconds, one more strand turns into *saekdong* (Korean rainbow stripes) every second. At zero a Korean temple bell rings, fireworks burst, and 2027 appears. There is also a [sample video](https://github.com/kimsaandev/countdown2027/releases/latest/download/sample.mp4) with sound.

## How to use

1. Open the address above in a recent version of Chrome or Edge.
2. Press **전체화면으로 시작** (Start full screen). It goes off by itself when your device's clock reaches midnight, in your own time zone.
3. To see it now, press **자정 미리보기** (Preview midnight).

The on-screen buttons and help are in Korean. The texts shown at midnight can be changed to English, as described below.

To use it offline, [download the zip](https://github.com/kimsaandev/countdown2027/releases/latest/download/countdown2027.zip) and open `countdown2027.html`. On Windows, `start.cmd` in the same folder opens it full screen, on the projector if one is connected as an extended display. Quit with Alt+F4.

## Options

Press the **옵션** (Options) button on the start screen, or H. Close it with **닫기** (Close) or H.

![The options panel](options.jpg)

### Change the texts

The three boxes are, from top to bottom:

| Box | Default | When it appears | Address parameter |
|---|---|---|---|
| 큰 글자 (Big text) | 2027 | Right after midnight | `big` |
| 첫 번째 문구 (First line) | HAPPY NEW YEAR | Just above the big text | `top` |
| 두 번째 문구 (Second line) | 새해 복 많이 받으세요 (Happy New Year) | About 17 seconds after midnight, then in turn | `msg` |

- What you type is saved at once and is still there next time.
- An empty box, or the **기본 문구로 되돌리기** (Reset texts) button, brings back the default.
- You can use Latin letters, Korean, digits and `! . , - ~ ♥`. Other characters are left out, and the panel tells you which.
- You can also send a link with your own texts: `https://kimsaandev.github.io/countdown2027/?top=HAPPY NEW YEAR&msg=CHEERS TO 2027!`

### Shortcuts

| Key | What it does |
|---|---|
| T | Rehearse from 20 seconds before midnight (press again to stop) |
| K | Fit the picture to the wall by its four corners |
| F, V | Flip horizontally, vertically |
| [ , ] | Darker, brighter |
| M, ↑, ↓ | Mute, volume |
| `,` and `.` | Delay or advance the clock by 0.1 s |
| Space | Launch a firework |
| S | Call the sheep |
| Enter | Full screen on or off |
| H | Open or close the options |

While fitting the wall (K), pick a corner with `1` to `4` and nudge it with the arrow keys. Hold Shift to move ten times as far. `R` resets, and `K` or Enter saves.

### Status line

The last line of the panel shows the graphics API (WebGPU or WebGL2), resolution, frames per second and clock correction, plus the battery level on devices that have one.

The panel closes by itself 75 seconds before midnight. From then until 20 seconds after midnight, only the volume keys work.

## Before the party

- Sync your computer's clock once. The countdown follows it.
- Keep the screen on and the laptop lid open.
- It contains bright flashes and fast-moving fireworks. If anyone watching is sensitive to light, check the preview first.

## How it is made

One HTML file with no libraries, images or audio files. It draws with WebGPU and falls back to WebGL2. The drum, bell and fireworks are synthesised with WebAudio.

After editing `src/`, run `node build.mjs` to rebuild `countdown2027.html` and `index.html`.

## License

[MIT](LICENSE). Free to use, change and share at home, in shops, at events or on air.
