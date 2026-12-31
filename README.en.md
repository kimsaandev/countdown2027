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

| Key | What it does |
|---|---|
| T | Rehearse from 20 seconds before midnight |
| K | Fit the picture to the wall by dragging its four corners |
| F, V | Flip horizontally, vertically |
| [ , ] | Brightness |
| M, ↑, ↓ | Mute, volume |
| , and . | Delay or advance the clock by 0.1 s |
| Space, S | Launch a firework, call the sheep |
| Enter | Full screen on or off |
| H | Options (change the texts) and all shortcuts |

From 75 seconds before midnight until 20 seconds after, only the volume keys work, so nothing can interrupt the countdown.

## Change the texts

Press **옵션** (Options) or H. The three boxes are, from top to bottom:

| Box | Default | Address parameter |
|---|---|---|
| Big text | 2027 | `big` |
| First line | HAPPY NEW YEAR | `top` |
| Second line | 새해 복 많이 받으세요 (Happy New Year) | `msg` |

You can use Latin letters, Korean, digits and `! . , - ~ ♥`. An empty box brings back the default. The address works too, which is handy for sending a personal link:

`https://kimsaandev.github.io/countdown2027/?top=HAPPY NEW YEAR&msg=CHEERS TO 2027!`

## Before the party

- Sync your computer's clock once. The countdown follows it.
- Keep the screen on and the laptop lid open.
- It contains bright flashes and fast-moving fireworks. If anyone watching is sensitive to light, check the preview first.

## How it is made

One HTML file with no libraries, images or audio files. It draws with WebGPU and falls back to WebGL2. The drum, bell and fireworks are synthesised with WebAudio.

After editing `src/`, run `node build.mjs` to rebuild `countdown2027.html` and `index.html`.

## License

[MIT](LICENSE). Free to use, change and share at home, in shops, at events or on air.
