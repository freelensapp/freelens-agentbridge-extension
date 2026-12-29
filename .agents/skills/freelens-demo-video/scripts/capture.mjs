// Recording helpers for Freelens demo takes.
//
// Usage inside a driver:
//   import { connect, openCluster } from "<freelens skill>/scripts/freelens.mjs";
//   import { createCursor, createRecorder } from "<this skill>/scripts/capture.mjs";
//
//   const { browser, page } = await connect();
//   await page.setViewportSize({ width: 1600, height: 900 });
//   await page.bringToFront();
//   const cursor = await createCursor(page);
//   const rec = await createRecorder(page, { dir: "/tmp/opencode/demo" });
//   rec.mark("recording-start");
//   await cursor.click(locator);
//   ...
//   const meta = await rec.stop({ transcript });
//   await browser.close();
//
// The cursor and click ring are injected into the root document, on top of the
// cluster iframe. The screencast is captured from the root page at 1600x900.

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export async function createCursor(page, { startX = 1380, startY = 420 } = {}) {
  await page.evaluate(
    ({ startX, startY }) => {
      const style = document.createElement("style");
      style.id = "__rec-style";
      style.textContent = `
        #__rec-cursor { position: fixed; left: 0; top: 0; width: 24px; height: 24px; z-index: 2147483647; pointer-events: none; will-change: transform; }
        #__rec-cursor svg { display: block; width: 24px; height: 24px; filter: drop-shadow(0 1px 2px rgba(0,0,0,.55)); }
        #__rec-ring { position: fixed; left: 0; top: 0; width: 28px; height: 28px; margin-left: -14px; margin-top: -14px; z-index: 2147483646; pointer-events: none; border-radius: 50%; border: 2px solid rgba(0, 214, 198, .95); background: rgba(0, 214, 198, .18); opacity: 0; }
        #__rec-ring.pulse { animation: __rec-click 480ms ease-out; }
        @keyframes __rec-click { 0% { opacity: .95; transform: scale(.35); } 100% { opacity: 0; transform: scale(1.45); } }
        #__rec-tick { position: fixed; left: 0; top: 0; width: 2px; height: 2px; z-index: 1; pointer-events: none; background: rgba(0,0,0,.01); }
      `;
      document.head.appendChild(style);
      const cursor = document.createElement("div");
      cursor.id = "__rec-cursor";
      cursor.innerHTML =
        '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M3.2 2.2 L20.2 12.6 L12.6 14.2 L16.9 21.4 L14 22.9 L9.8 15.7 L3.2 20.4 Z" fill="#ffffff" stroke="#111111" stroke-width="1.3" stroke-linejoin="round"/></svg>';
      const ring = document.createElement("div");
      ring.id = "__rec-ring";
      const tick = document.createElement("div");
      tick.id = "__rec-tick";
      document.documentElement.append(cursor, ring, tick);
      const state = {
        x: startX,
        y: startY,
        cursor,
        ring,
        render() {
          cursor.style.transform = `translate(${this.x - 3.2}px, ${this.y - 2.2}px)`;
          ring.style.left = `${this.x}px`;
          ring.style.top = `${this.y}px`;
        },
      };
      state.render();
      window.__recCursor = state;
      let on = false;
      setInterval(() => {
        on = !on;
        tick.style.backgroundColor = on ? "rgba(0,0,0,.02)" : "rgba(0,0,0,.01)";
      }, 100);
    },
    { startX, startY },
  );

  async function moveTo(x, y, duration = 500) {
    await page.evaluate(
      async ([x, y, duration]) => {
        const st = window.__recCursor;
        const x0 = st.x;
        const y0 = st.y;
        const start = performance.now();
        const ease = (t) => 1 - Math.pow(1 - t, 3);
        await new Promise((resolve) => {
          function step(now) {
            const t = Math.min(1, (now - start) / duration);
            const e = ease(t);
            st.x = x0 + (x - x0) * e;
            st.y = y0 + (y - y0) * e;
            st.render();
            if (t < 1) requestAnimationFrame(step);
            else resolve();
          }
          requestAnimationFrame(step);
        });
      },
      [x, y, duration],
    );
  }

  async function boxOf(locator) {
    const box = await locator.boundingBox();
    if (!box) throw new Error("no bounding box for target");
    return box;
  }

  async function moveToLocator(locator, duration = 500, fx = 0.5, fy = 0.5) {
    const box = await boxOf(locator);
    await moveTo(box.x + box.width * fx, box.y + box.height * fy, duration);
  }

  async function pulse() {
    await page.evaluate(() => {
      const ring = window.__recCursor.ring;
      ring.classList.remove("pulse");
      void ring.offsetWidth;
      ring.classList.add("pulse");
    });
  }

  async function click(locator, { duration = 450, fx = 0.5, fy = 0.5, settle = 120, dom = false } = {}) {
    await moveToLocator(locator, duration, fx, fy);
    await page.waitForTimeout(settle);
    await pulse();
    if (dom) await locator.dispatchEvent("click");
    else await locator.click();
  }

  return { moveTo, moveToLocator, pulse, click };
}

export async function createRecorder(
  page,
  { dir, width = 1600, height = 900, quality = 88, framesDirName = "frames" } = {},
) {
  if (!dir) throw new Error("createRecorder needs a dir under /tmp/opencode");
  const framesDir = join(dir, framesDirName);
  rmSync(framesDir, { recursive: true, force: true });
  mkdirSync(framesDir, { recursive: true });

  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  const markers = [];
  let firstFrameWall;
  let frameIndex = 0;

  cdp.on("Page.screencastFrame", (event) => {
    if (firstFrameWall === undefined) firstFrameWall = Date.now() / 1000;
    const file = `frame-${String(frameIndex).padStart(5, "0")}.jpg`;
    writeFileSync(join(framesDir, file), Buffer.from(event.data, "base64"));
    frames.push({ file, timestamp: event.metadata.timestamp });
    frameIndex++;
    cdp.send("Page.screencastFrameAck", { sessionId: event.sessionId }).catch(() => {});
  });

  const recordingStartWall = Date.now() / 1000;
  await cdp.send("Page.startScreencast", {
    format: "jpeg",
    quality,
    maxWidth: width,
    maxHeight: height,
    everyNthFrame: 1,
  });

  function mark(name) {
    const wall = Date.now() / 1000;
    const entry = { name, wall, rel: wall - recordingStartWall };
    markers.push(entry);
    console.log(`[${entry.rel.toFixed(2)}s] ${name}`);
    return entry;
  }

  async function stop(extra = {}) {
    await page.waitForTimeout(400);
    await cdp.send("Page.stopScreencast").catch(() => {});
    await page.waitForTimeout(400);
    const meta = {
      width,
      height,
      recordingStartWall,
      firstFrameWall,
      markers,
      frames,
      ...extra,
    };
    const metaPath = join(dir, "meta.json");
    writeFileSync(metaPath, JSON.stringify(meta, null, 2));
    await cdp.detach().catch(() => {});
    return { ...meta, metaPath, framesDir };
  }

  return {
    mark,
    stop,
    recordingStartWall,
    framesDir,
    metaPath: join(dir, "meta.json"),
    get frameCount() {
      return frameIndex;
    },
  };
}
