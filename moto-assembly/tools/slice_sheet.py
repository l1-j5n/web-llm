#!/usr/bin/env python3
"""Slice a flat-lay motorcycle parts photo into individual part sprites.

Pipeline:
  1. Estimate the seamless background colour from the image border.
  2. Mask every pixel that differs from the background (the parts).
  3. Split the mask into connected components (one component == one part).
  4. Crop each component to its bounding box, keep an alpha channel, save PNG.
  5. Emit assets/parts/manifest.json describing every part + its source bbox,
     which the game uses as the "blueprint" target position.

Usage:
  python3 tools/slice_sheet.py assets/source/parts_sheet.jpg
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).resolve().parents[1]

# --- tuning knobs -----------------------------------------------------------
BG_TOLERANCE = 34      # colour distance above this counts as "part"
MIN_AREA_FRAC = 0.0015 # ignore blobs smaller than this fraction of the image
MAX_PARTS = 20         # keep the N largest parts (prototype scope)
PAD = 3                # px of padding around each cropped part
MAX_SPRITE = 640       # downscale sprites so the web build stays light
BORDER_MARGIN = 4      # blobs touching an image edge are background vignette, not parts
FEATHER = 0.8          # gaussian sigma used to soften sprite alpha edges


def estimate_background(rgb: np.ndarray) -> np.ndarray:
    """Median colour of a 12px border frame around the image."""
    h, w, _ = rgb.shape
    b = 12
    border = np.concatenate(
        [
            rgb[:b, :, :].reshape(-1, 3),
            rgb[-b:, :, :].reshape(-1, 3),
            rgb[:, :b, :].reshape(-1, 3),
            rgb[:, -b:, :].reshape(-1, 3),
        ]
    )
    return np.median(border, axis=0)


def slice_sheet(src: Path, out_dir: Path) -> list[dict]:
    img = Image.open(src).convert("RGB")
    rgb = np.asarray(img).astype(np.float32)
    h, w, _ = rgb.shape

    bg = estimate_background(rgb)
    dist = np.sqrt(((rgb - bg) ** 2).sum(axis=2))
    mask = dist > BG_TOLERANCE

    # Drop tiny specks, then close 1px gaps inside a part (crisper edges).
    mask = ndimage.binary_opening(mask, structure=np.ones((3, 3)))
    mask = ndimage.binary_closing(mask, structure=np.ones((3, 3)))

    labels, n = ndimage.label(mask, structure=np.ones((3, 3)))
    if n == 0:
        raise SystemExit("No parts found - check BG_TOLERANCE / source image.")

    min_area = MIN_AREA_FRAC * h * w
    objs = ndimage.find_objects(labels)
    blobs: list[tuple[int, int, tuple[int, int, int, int]]] = []
    for idx, sl in enumerate(objs, start=1):
        if sl is None:
            continue
        area = int((labels[sl] == idx).sum())
        if area < min_area:
            continue
        y0, y1 = sl[0].start, sl[0].stop
        x0, x1 = sl[1].start, sl[1].stop
        # Reject blobs stuck to an image edge (background vignette / watermarks).
        if (
            x0 <= BORDER_MARGIN
            or y0 <= BORDER_MARGIN
            or x1 >= w - BORDER_MARGIN
            or y1 >= h - BORDER_MARGIN
        ):
            continue
        blobs.append((area, idx, (x0, y0, x1, y1)))

    blobs.sort(key=lambda t: t[0], reverse=True)
    blobs = blobs[:MAX_PARTS]

    out_dir.mkdir(parents=True, exist_ok=True)
    for f in out_dir.glob("*.png"):
        f.unlink()

    manifest: list[dict] = []
    for i, (area, idx, (x0, y0, x1, y1)) in enumerate(blobs):
        x0 = max(0, x0 - PAD)
        y0 = max(0, y0 - PAD)
        x1 = min(w, x1 + PAD)
        y1 = min(h, y1 + PAD)

        sub_mask = (labels[y0:y1, x0:x1] == idx).astype(np.float32)
        sub_mask = gaussian_filter(sub_mask, FEATHER)
        sub_mask = np.clip(sub_mask * 255.0, 0, 255).astype(np.uint8)
        sub_rgb = np.asarray(img.crop((x0, y0, x1, y1)), dtype=np.uint8)

        rgba = np.dstack([sub_rgb, sub_mask])
        sprite = Image.fromarray(rgba, mode="RGBA")

        # Downscale oversized sprites.
        sw, sh = sprite.size
        scale = min(1.0, MAX_SPRITE / max(sw, sh))
        if scale < 1.0:
            sprite = sprite.resize(
                (max(1, round(sw * scale)), max(1, round(sh * scale))),
                Image.LANCZOS,
            )
        # Keep the full padded crop so sprite pixels map linearly back onto the
        # source bbox (the game relies on src.w / sprite.w to rescale exactly).
        pid = f"part_{i:02d}"
        file_name = f"{pid}.png"
        sprite.save(out_dir / file_name)

        manifest.append(
            {
                "id": pid,
                "file": file_name,
                "area": area,
                "src": {"x": x0, "y": y0, "w": x1 - x0, "h": y1 - y0},
                "size": {"w": sprite.size[0], "h": sprite.size[1]},
            }
        )

    # Write manifest + a debug overlay showing what was kept.
    meta = {"source": src.name, "image": {"w": w, "h": h}, "parts": manifest}
    (out_dir / "manifest.json").write_text(
        json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    debug = img.copy()
    d = ImageDraw.Draw(debug)
    for p in manifest:
        s = p["src"]
        d.rectangle(
            [s["x"], s["y"], s["x"] + s["w"], s["y"] + s["h"]],
            outline=(232, 70, 58),
            width=3,
        )
    debug.save(out_dir.parent / "source" / "_debug_boxes.jpg", quality=80)

    return manifest


def main() -> None:
    default_src = ROOT / "public/assets/source/parts_sheet.jpg"
    src = Path(sys.argv[1]) if len(sys.argv) > 1 else default_src
    if not src.exists():
        src = default_src
    out = ROOT / "public/assets/parts"
    parts = slice_sheet(src, out)
    print(f"Sliced {len(parts)} parts from {src.name} -> {out}")
    for p in parts[:40]:
        print(f"  {p['id']}  {p['size']['w']}x{p['size']['h']}  area={p['area']}")


if __name__ == "__main__":
    main()
