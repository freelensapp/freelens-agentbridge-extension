---
name: freelens-demo-video
description: "Use when recording a demo, social-media video, GIF, or screencast of Freelens or a Freelens extension in the real desktop app: scripted Playwright/CDP capture in hidden Xvfb Freelens, cursor and click overlay, frame-accurate editing, title/outro cards, captions, FFmpeg assembly, verification, and cleanup."
---

# Recording Freelens demo videos

A demo is recorded from an installed Freelens binary in a hidden virtual display, automated with Playwright over CDP, captured as a frame sequence, then edited with FFmpeg and Python. The default deliverable is one captioned 16:9 MP4 (1600×900, 30 fps, H.264, no audio) plus a 1080 px docs GIF and stills; produce a clean cut only when the user asks for it.

## Steps

1. **Prepare a clean take.** Use the `freelens` skill to start the real installed Freelens hidden with a throwaway profile (`start-freelens.sh --hidden --profile /tmp/opencode/<slug>-profile /usr/bin/freelens`), install the extension directory, and open a local kind cluster. Create a synthetic failing resource for the story, prewarm the cluster terminal once so kubectl is cached, close stray dock tabs, and dismiss notifications. If you add read-only workspace permissions for an uninterrupted take, record that fact for the sources doc in step 7.
   Done when: the installed Freelens shows the extension and synthetic resource; the Freelens version, provider version, cluster, namespace, and permission changes are written down.
2. **Script and capture the take.** Write a driver under `/tmp/opencode/<slug>/record.mjs` that imports `connect`, `openCluster`, and other helpers from the `freelens` skill's `scripts/freelens.mjs`, and `createCursor` / `createRecorder` from this skill's [`scripts/capture.mjs`](scripts/capture.mjs). Set the viewport to 1600×900, bring the page to front, start the recorder before the first action, call `mark()` at every beat, wait on DOM signals (dialog, tab, final answer text) rather than fixed delays, then save a final screenshot and `browser.close()`. See the [driver skeleton](reference/recipe.md#driver-skeleton) for the exact shape.
   Done when: `meta.json` holds frames spanning start to finish and a marker for every beat, `final.png` shows the settled end state, and the collected renderer errors are reviewed.
3. **Review the raw take and storyboard it.** Sample frames around each marker, read the terminal transcript in `meta.json`, and pick keep segments that tell the story in about 25–35 seconds: interaction, reveal, payoff. Cut agent thinking time, shell-prompt/temp-path transitions, and dead pauses; keep the final answer in real time. Write a storyboard JSON with raw-time segments, intro/outro cards, captions, and optional GIF output (schema in [`reference/recipe.md`](reference/recipe.md#storyboard)).
   Done when: every segment boundary is a raw time you visually inspected, each caption fits inside its on-screen window, and the total duration matches your target.
4. **Make cards and captions.** Build 1600×900 intro/outro cards as HTML/CSS using the product's icon and brand colors, and render them with headless Google Chrome at `--window-size=1600,900`. Generate each caption pill with [`scripts/make_caption.py`](scripts/make_caption.py) (Pillow, DejaVu Sans Bold, dark translucent pill, teal dot, bottom center). Open every PNG and check it.
   Done when: every card and caption is 1600×900, legible at half size, and the caption overlays sit clear of the screen edges.
5. **Assemble the cut.** Run `python3 <skill dir>/scripts/build_video.py <storyboard.json>`. It builds a constant 30 fps UI clip from the captured frames by timestamp, concatenates intro, UI, and outro, overlays captions, applies fades, encodes H.264 with TV color range, and optionally writes the GIF.
   Done when: the command exits 0 and prints the MP4 and GIF paths.
6. **Verify the cut.** Probe the MP4 with `ffprobe` (1600×900, 30 fps, H.264, yuv420p, `color_range=tv`, expected duration) and the GIF (width, fps, duration). Extract frames at every cut, caption start, and the end; inspect a contact sheet and any questionable full frame for captions, cursor placement, transitions, temp paths, and readability. Rebuild if anything is off.
   Done when: the specs match, every sampled frame has been looked at, and no artifact is left for the viewer to discover.
7. **Clean up and document.** Stop hidden Freelens with `stop-freelens.sh`, delete the synthetic namespace, remove the throwaway profile, frames, work directory, and test processes, and confirm CDP port 9223 no longer answers. Add the GIF, video link, and stills to `README.md`, the feature page, and `docs/guide/configuration.md`; update `docs/images/SOURCES.md` with capture date, Freelens and provider versions, cluster, theme, window size, synthetic-data note, permission accommodation, and the media inventory. Commit the media and doc updates.
   Done when: the synthetic namespace and temp processes are gone, every doc link resolves to a committed file, and `git diff --check` is clean.

## Gotchas

- The cluster UI lives in a cross-origin iframe; the recorder and cursor overlay belong to the root `page`, while locators for cluster content go through the cluster `frame` returned by `openCluster()`. Playwright `boundingBox()` coordinates from a frame locator are already viewport coordinates for the root overlay.
- CDP `Page.screencastFrame` only emits when the page repaints, so `capture.mjs` injects a 100 ms repaint tick. Acknowledge every frame with `Page.screencastFrameAck` or the stream stalls.
- `event.metadata.timestamp` is epoch wall-clock seconds, the same base as `recordingStartWall` and `mark()`, so storyboard raw times map directly to frames.
- The captured cursor is a visual overlay with `pointer-events: none`; still perform the real click through Playwright on the locator. Keep the cursor parked away from terminal text while waiting.
- Use the frame-sequence symlink step in `build_video.py` instead of variable-frame-rate screencast input; it makes the 30 fps timeline exact. The final filter's `scale=in_range=full:out_range=limited` keeps the MP4 in TV range instead of `yuvj420p`.
- Confirm the hidden profile's workspace config before relaxing permissions; keep any relaxation read-only and disclose it in `docs/images/SOURCES.md`. Synthetic resources are marked as synthetic and deleted afterwards.
