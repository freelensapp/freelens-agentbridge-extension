# Recording recipe reference

## Driver skeleton

Write the driver under `/tmp/opencode/<slug>/record.mjs`. Find the `freelens` skill directory in the workspace and import its helpers by absolute path; `playwright-core` resolves from that directory, not from `/tmp`. Import `capture.mjs` from this skill by absolute path too.

```js
import { mkdirSync } from "node:fs";
import {
  connect, openCluster, clickSidebarItem, dismissNotifications, collectErrors,
} from "<freelens-skill>/scripts/freelens.mjs";
import { createCursor, createRecorder } from "<freelens-demo-video-skill>/scripts/capture.mjs";

const dir = "/tmp/opencode/demo";
mkdirSync(dir, { recursive: true });
const { browser, page } = await connect();
const errors = collectErrors(page);
await page.setViewportSize({ width: 1600, height: 900 });
await page.bringToFront();
const { frame } = await openCluster(page, "<cluster>");
await dismissNotifications(page);

// Navigate to the starting view, filter tables, wait for rows to render, and
// clear stray dock tabs BEFORE recording starts.

const cursor = await createCursor(page);
const rec = await createRecorder(page, { dir });
rec.mark("recording-start");

// Beats: move the overlay cursor to a target, click it, wait for a DOM signal,
// and mark the beat. Example:
//   const dialog = frame.getByRole("dialog", { name: "Ask AgentBridge" });
//   await cursor.click(menuButton, { duration: 650 });
//   await cursor.click(askItem);
//   await dialog.waitFor({ timeout: 10000 });
//   rec.mark("dialog-open");

// For a terminal answer, poll the xterm rows until the expected text arrives
// and stays stable for a few seconds:
const terminalText = () =>
  frame.evaluate(() =>
    [...document.querySelectorAll(".xterm-rows")].map((node) => node.textContent ?? "").join("\n"),
  );

await page.screenshot({ path: `${dir}/final.png` });
rec.mark("end");
const meta = await rec.stop({ transcript: [], errors });
console.log("frames:", meta.frames.length, "errors:", errors);
await browser.close();
```

`createCursor(page)` returns `moveTo(x, y, duration)`, `moveToLocator(locator, duration, fx, fy)`, `pulse()`, and `click(locator, { duration, fx, fy, settle, dom })`. Use `dom: true` only where Playwright's actionability check is intercepted. `createRecorder(page, { dir, width, height, quality })` clears `dir/frames`, starts `Page.startScreencast`, logs each `mark()`, and `stop(extra)` writes `dir/meta.json` containing `recordingStartWall`, `markers`, `frames`, and whatever `extra` you pass (`transcript`, `errors`, `podName`, ...). `firstFrameWall` and each frame's `timestamp` are epoch seconds.

## Storyboard

Times are in seconds. Segment `start`/`end` are raw take times relative to `recordingStartWall`, so read them from `meta.json` markers and sample frames around them. Caption `start`/`end` are on the final timeline, after the intro.

```json
{
  "meta": "/tmp/opencode/demo/meta.json",
  "frames_dir": "/tmp/opencode/demo/frames",
  "work_dir": "/tmp/opencode/demo/work",
  "output": "docs/videos/demo.mp4",
  "width": 1600,
  "height": 900,
  "fps": 30,
  "segments": [
    { "name": "interaction", "start": 0.0, "end": 5.5 },
    { "name": "answer", "start": 23.2, "end": 30.9 }
  ],
  "intro": { "image": "/tmp/opencode/demo/intro.png", "duration": 1.5 },
  "outro": { "image": "/tmp/opencode/demo/outro.png", "duration": 2.2 },
  "captions": [
    { "image": "/tmp/opencode/demo/captions/cap1.png", "start": 2.0, "end": 4.2 },
    { "image": "/tmp/opencode/demo/captions/cap2.png", "start": 4.4, "end": 8.5 }
  ],
  "fade": { "in": 0.35, "out": 0.4 },
  "gif": { "output": "docs/images/demo.gif", "width": 1080, "fps": 10 }
}
```

- `meta` is required. `frames_dir` defaults to `<meta dir>/frames`; `work_dir` defaults to `<meta dir>/work`.
- `segments` keep only the ranges you want; cuts jump instantly between raw times. Agent thinking time and shell transitions belong outside the segments.
- `intro`, `outro`, `captions`, `fade`, and `gif` are optional. Caption PNGs are full-frame transparent overlays from `make_caption.py`.
- The total video duration is intro duration + rounded kept frames / fps + outro duration. A 26.5 s UI clip with 1.5 s intro and 2.2 s outro yields 30.2 s.

## Cards and captions

Intro/outro cards are fixed 1600×900 HTML pages rendered by headless Chrome, using the product's inline SVG icon and brand palette on a dark background. Keep copy short: a product or feature name, one sentence, and a small accent. Use `DejaVu Sans` so the cards match the caption pills.

```sh
google-chrome --headless=new --no-sandbox --disable-gpu --hide-scrollbars \
  --window-size=1600,900 --screenshot=/tmp/opencode/demo/intro.png \
  file:///tmp/opencode/demo/intro.html
```

The page CSS must pin `html, body { margin: 0; width: 1600px; height: 900px; overflow: hidden; }`, otherwise the screenshot picks up default margins.

Caption pills:

```sh
python3 <skill dir>/scripts/make_caption.py \
  --text "Switch provider right in the dialog" \
  --out /tmp/opencode/demo/captions/cap2.png
```

One short line per caption, about five captions for a 30-second cut, each visible long enough to read (2.5–4 s). Avoid covering text the viewer needs to read in the UI.

## Verification

Probe the MP4 and GIF:

```sh
ffprobe -v error -show_entries format=duration,size \
  -show_entries stream=codec_name,width,height,r_frame_rate,pix_fmt,color_range \
  -of default=nw=1 docs/videos/demo.mp4
ffprobe -v error -show_entries stream=width,height,r_frame_rate -show_entries format=duration \
  -of default=nw=1 docs/images/demo.gif
```

Extract frames at each cut, caption window, and the end, then inspect a contact sheet and any full-size frame that looks questionable:

```sh
mkdir -p /tmp/opencode/demo/samples
for t in 0.5 2.5 4.8 6.5 13.0 17.5 22.0 29.4; do
  ffmpeg -y -loglevel error -ss "$t" -i docs/videos/demo.mp4 \
    -frames:v 1 "/tmp/opencode/demo/samples/t$t.jpg"
done
python3 - <<'PY'
from pathlib import Path
from PIL import Image, ImageDraw
files = sorted(Path("/tmp/opencode/demo/samples").glob("*.jpg"))
cols, w, h = 4, 400, 225
rows = (len(files) + cols - 1) // cols
sheet = Image.new("RGB", (cols * w, rows * h), (20, 20, 20))
draw = ImageDraw.Draw(sheet)
for i, path in enumerate(files):
    x, y = (i % cols) * w, (i // cols) * h
    sheet.paste(Image.open(path).resize((w, h), Image.Resampling.LANCZOS), (x, y))
    draw.text((x + 4, y + 4), path.stem, fill=(255, 255, 0))
sheet.save("/tmp/opencode/demo/sheet.jpg", quality=90)
PY
```

Check filenames match content, captions are readable and inside their windows, no cursor is stranded over terminal text, and no prompt, temp path, or secret is visible. For a docs still, copy the exact full-resolution frame that shows the claimed state.

## Cleanup and docs

Stop the hidden app with the `freelens` skill's `stop-freelens.sh`, delete the synthetic namespace with `kubectl --context <cluster> delete namespace <ns> --wait=true`, and remove `/tmp/opencode/<slug>-profile` and `/tmp/opencode/<slug>`. Confirm `curl -s 127.0.0.1:9223/json/version` prints nothing.

In `docs/images/SOURCES.md`, record the capture date, Freelens and provider versions, extension branch, cluster, theme, window size, synthetic resources and that they were deleted, the read-only permission changes if any, and each media file with its dimensions, fps, and duration. The repo's default is a single captioned MP4; add a clean cut only on request.
