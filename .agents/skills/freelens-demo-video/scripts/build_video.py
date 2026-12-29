#!/usr/bin/env python3
"""Assemble a captioned Freelens demo video from captured frames.

Usage:
  python3 build_video.py storyboard.json

The storyboard schema and an example are in ../reference/recipe.md#storyboard.
Segment times are relative to the recorder's recordingStartWall; caption times
are on the final timeline. intro, outro, captions, fade, and gif are optional.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
from bisect import bisect_right
from pathlib import Path

FFMPEG = os.environ.get("FFMPEG", "ffmpeg")


def fmt(value: float) -> str:
    return f"{value:.6f}".rstrip("0").rstrip(".")


def run(cmd: list[str]) -> None:
    print("$", " ".join(cmd))
    subprocess.run(cmd, check=True)


def build_ui_clip(storyboard: dict, meta: dict, work_dir: Path) -> tuple[Path, float, list[dict]]:
    fps = int(storyboard.get("fps", 30))
    frames_dir = Path(storyboard.get("frames_dir") or Path(storyboard["meta"]).parent / "frames")
    base = meta["recordingStartWall"]
    frames = sorted(
        (frame["timestamp"] - base, frames_dir / frame["file"])
        for frame in meta["frames"]
    )
    if not frames:
        raise SystemExit("meta.json has no frames")
    missing = [str(path) for _, path in frames if not path.exists()]
    if missing:
        raise SystemExit(f"missing captured frames, first: {missing[0]}")
    times = [timestamp for timestamp, _ in frames]

    segments = storyboard.get("segments") or []
    if not segments:
        raise SystemExit("storyboard has no segments")

    seq_dir = work_dir / "ui-seq"
    shutil.rmtree(seq_dir, ignore_errors=True)
    seq_dir.mkdir(parents=True)
    ui_path = work_dir / "ui.mp4"

    index = 0
    for segment in segments:
        start = float(segment["start"])
        end = float(segment["end"])
        if end <= start:
            raise SystemExit(f"segment {segment.get('name', index)} has end <= start")
        count = int(round((end - start) * fps))
        for offset in range(count):
            raw_t = start + offset / fps
            picked = max(bisect_right(times, raw_t + 1e-6) - 1, 0)
            src = frames[picked][1]
            dst = seq_dir / f"frame-{index:05d}.jpg"
            try:
                os.symlink(src.resolve(), dst)
            except OSError:
                shutil.copy2(src, dst)
            index += 1
        print(f"segment {segment.get('name', '?')}: {count} frames, cumulative {index}")
    if index == 0:
        raise SystemExit("segments produced no frames")

    run([
        FFMPEG, "-y", "-loglevel", "error",
        "-framerate", str(fps), "-start_number", "0",
        "-i", str(seq_dir / "frame-%05d.jpg"),
        "-vf", "format=yuv420p",
        "-c:v", "libx264", "-preset", "medium", "-crf", "18",
        "-r", str(fps), "-movflags", "+faststart",
        str(ui_path),
    ])
    print(f"UI clip: {index} frames, {index / fps:.2f}s -> {ui_path}")
    return ui_path, index / fps, frames


def build_final(storyboard: dict, ui_path: Path, ui_duration: float) -> tuple[Path, float]:
    fps = int(storyboard.get("fps", 30))
    width = int(storyboard.get("width", 1600))
    height = int(storyboard.get("height", 900))
    intro = storyboard.get("intro")
    outro = storyboard.get("outro")
    captions = storyboard.get("captions") or []
    fade = storyboard.get("fade") or {}
    fade_in = float(fade.get("in", 0))
    fade_out = float(fade.get("out", 0))

    intro_duration = float(intro["duration"]) if intro else 0.0
    outro_duration = float(outro["duration"]) if outro else 0.0
    total = intro_duration + ui_duration + outro_duration
    if fade_out > total:
        raise SystemExit("fade.out is longer than the video")

    output = Path(storyboard["output"])
    output.parent.mkdir(parents=True, exist_ok=True)

    inputs: list[str] = []
    filters: list[str] = []
    parts: list[str] = []
    next_input = 0

    def add_loop_image(path: str, duration: float, label: str) -> None:
        nonlocal next_input
        if not Path(path).exists():
            raise SystemExit(f"missing image: {path}")
        inputs.extend(["-loop", "1", "-framerate", str(fps), "-t", fmt(duration), "-i", path])
        filters.append(
            f"[{next_input}:v]fps={fps},format=yuv420p,trim=duration={fmt(duration)},setpts=PTS-STARTPTS[{label}]"
        )
        parts.append(f"[{label}]")
        next_input += 1

    if intro:
        add_loop_image(intro["image"], intro_duration, "intro")
    inputs.extend(["-i", str(ui_path)])
    filters.append(f"[{next_input}:v]fps={fps},format=yuv420p,setpts=PTS-STARTPTS[ui]")
    parts.append("[ui]")
    next_input += 1
    if outro:
        add_loop_image(outro["image"], outro_duration, "outro")

    filters.append("".join(parts) + f"concat=n={len(parts)}:v=1:a=0[base]")
    current = "base"
    for number, caption in enumerate(captions, start=1):
        path = caption["image"]
        if not Path(path).exists():
            raise SystemExit(f"missing caption image: {path}")
        start = float(caption["start"])
        end = float(caption["end"])
        if end <= start:
            raise SystemExit(f"caption {path} has end <= start")
        inputs.extend(["-loop", "1", "-framerate", str(fps), "-t", fmt(total), "-i", path])
        filters.append(
            f"[{current}][{next_input}:v]overlay=enable='between(t,{fmt(start)},{fmt(end)})'[v{number}]"
        )
        current = f"v{number}"
        next_input += 1

    tail = []
    if fade_in > 0:
        tail.append(f"fade=t=in:st=0:d={fmt(fade_in)}")
    if fade_out > 0:
        tail.append(f"fade=t=out:st={fmt(total - fade_out)}:d={fmt(fade_out)}")
    tail.extend(["scale=in_range=full:out_range=limited", "format=yuv420p"])
    filters.append(f"[{current}]" + ",".join(tail) + "[v]")

    run([
        FFMPEG, "-y", "-loglevel", "error",
        *inputs,
        "-filter_complex", ";".join(filters),
        "-map", "[v]",
        "-r", str(fps), "-t", fmt(total),
        "-c:v", "libx264", "-preset", "slow", "-crf", "20",
        "-pix_fmt", "yuv420p", "-color_range", "tv",
        "-movflags", "+faststart",
        str(output),
    ])
    print(f"video: {total:.2f}s, {width}x{height}, {fps} fps -> {output}")
    return output, total


def build_gif(storyboard: dict, video: Path) -> Path | None:
    gif = storyboard.get("gif")
    if not gif:
        return None
    gif_width = int(gif.get("width", 1080))
    gif_fps = int(gif.get("fps", 10))
    colors = int(gif.get("colors", 128))
    output = Path(gif["output"])
    output.parent.mkdir(parents=True, exist_ok=True)
    run([
        FFMPEG, "-y", "-loglevel", "error",
        "-i", str(video),
        "-vf",
        (
            f"fps={gif_fps},scale={gif_width}:-1:flags=lanczos,split[s0][s1];"
            f"[s0]palettegen=max_colors={colors}:stats_mode=diff[p];"
            "[s1][p]paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle"
        ),
        "-loop", "0", str(output),
    ])
    print(f"gif: {gif_width}px wide, {gif_fps} fps -> {output}")
    return output


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("storyboard", type=Path)
    args = parser.parse_args()
    storyboard = json.loads(args.storyboard.read_text())
    meta = json.loads(Path(storyboard["meta"]).read_text())
    if not meta.get("recordingStartWall") or not meta.get("frames"):
        raise SystemExit("meta.json needs recordingStartWall and frames")
    work_dir = Path(storyboard.get("work_dir") or Path(storyboard["meta"]).parent / "work")
    work_dir.mkdir(parents=True, exist_ok=True)

    ui_path, ui_duration, _ = build_ui_clip(storyboard, meta, work_dir)
    video, _ = build_final(storyboard, ui_path, ui_duration)
    build_gif(storyboard, video)


if __name__ == "__main__":
    main()
