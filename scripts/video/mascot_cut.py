"""Cut the mascot out of her blue background and build her talking and blinking versions.
  ~/.cache/onlyhiring-video/img/bin/python scripts/video/mascot_cut.py SRC_DIR OUT_DIR
SRC_DIR has POSE.png for each pose, sincere-open.png and neutral-blink.png, all on flat #0000FF. Her head is in the same
place in every pose, so mouths and closed eyes are borrowed from another pose and the rest of the picture never changes."""
import sys
from pathlib import Path
import cv2
import numpy as np
from scipy import ndimage

POSES = ["neutral", "smug", "excited", "shocked", "unimpressed", "sincere", "wave"]
HEIGHT = 1344  # half of the generated size, still larger than she is on screen
OUTLINE = 9  # white sticker edge, so the green hoodie stands out on green scenes


def cutout(bgr):
    f = bgr.astype(np.float32)
    b, g, r = f[..., 0], f[..., 1], f[..., 2]
    # Nothing on her is blue, so any blue above the other channels is background.
    alpha = 1 - np.clip((b - np.maximum(g, r) - 12) / 200, 0, 1)
    alpha[alpha < 0.06] = 0
    a = np.maximum(alpha, 0.05)[..., None]
    f = (f - (1 - a) * np.array([255, 0, 0], np.float32)) / a
    f[..., 0] = np.minimum(f[..., 0], np.maximum(f[..., 1], f[..., 2]) + 6)
    # Drop stray specks: keep only the biggest piece.
    lab, n = ndimage.label(alpha > 0.1)
    keep = lab == 1 + np.argmax(ndimage.sum(np.ones_like(lab), lab, range(1, n + 1)))
    alpha = alpha * ndimage.binary_dilation(keep, iterations=2)
    return np.dstack([np.clip(f, 0, 255), alpha * 255]).astype(np.uint8)


# Centre and radii of each area, as shares of the image's width and height.
MOUTH = (0.507, 0.348, 0.066, 0.026)
SCREAM = (0.507, 0.3505, 0.068, 0.0285)
LIPS = (0.507, 0.3495, 0.044, 0.0165)  # just the mouth, for when it is shrunk and the chin has to stay
LEFT_EYE, RIGHT_EYE = (0.418, 0.297, 0.074, 0.033), (0.580, 0.287, 0.074, 0.033)
CLIPS = (0.636, 0.2285, 0.036, 0.024)
# version: (picture it is taken from, area, size)
BORROW = {
    "neutral-open": ("sincere-open", MOUTH, 1), "smug-open": ("sincere-open", MOUTH, 0.9), "unimpressed-open": ("sincere-open", LIPS, 0.75),
    "sincere-open": ("sincere-open", MOUTH, 1), "wave-open": ("excited", MOUTH, 1), "excited-closed": ("neutral", MOUTH, 1),
    "shocked-closed": ("sincere-open", SCREAM, 1),
    **{f"{p}-blink": ("neutral-blink", LEFT_EYE, 1) for p in POSES if p != "shocked"},
}


def borrow(base, donor, area, size):
    """Paste one area of the donor onto the pose, shifted to line up and matched to its skin colour."""
    h, w = base.shape[:2]
    donor = cv2.resize(donor, (w, h))
    # Line up on the nose and cheeks, which every expression shares.
    x0, x1, y0, y1 = int(0.44 * w), int(0.58 * w), int(0.296 * h), int(0.33 * h)
    pad = 24
    found = cv2.matchTemplate(donor[y0 - pad:y1 + pad, x0 - pad:x1 + pad], base[y0:y1, x0:x1], cv2.TM_CCOEFF_NORMED)
    _, score, _, (dx, dy) = cv2.minMaxLoc(found)
    dx, dy = (dx - pad, dy - pad) if score > 0.8 else (0, 0)
    cx, cy, rx, ry = area[0] * w, area[1] * h, area[2] * w, area[3] * h
    m = np.float32([[size, 0, cx - size * (cx + dx)], [0, size, cy - size * (cy + dy)]])
    moved = cv2.warpAffine(donor, m, (w, h), flags=cv2.INTER_AREA if size < 1 else cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
    yy, xx = np.mgrid[0:h, 0:w]
    if area is LIPS:
        rx, ry = rx * size, ry * size
    r = np.sqrt(((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2)
    if area is not CLIPS:
        ring = (r > 0.85) & (r < 1.0)
        moved += np.median(base[ring].astype(np.float32) - moved[ring], axis=0)
    mask = np.clip((1 - r) / 0.12, 0, 1)[..., None].astype(np.float32)
    return np.clip(moved * mask + base * (1 - mask), 0, 255).astype(np.uint8), (dx, dy, round(score, 2))


src, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
art = {p.stem: cv2.imread(str(p)) for p in src.glob("*.png")}
# The wave came back without the thin bar above her check mark.
art["wave"], _ = borrow(art["wave"], art["neutral"], CLIPS, 1)
for pose in POSES:
    todo = {pose: art[pose]}
    for name, (donor, area, size) in BORROW.items():
        if name.split("-")[0] == pose and donor in art:
            todo[name], info = borrow(art[pose], art[donor], area, size)
            if area is LEFT_EYE:
                todo[name], _ = borrow(todo[name], art[donor], RIGHT_EYE, size)
            print(name, "from", donor, info)
    for name, img in todo.items():
        rgba = cutout(img)
        # Premultiply while shrinking so the edges stay clean.
        f = rgba.astype(np.float32)
        f[..., :3] *= f[..., 3:] / 255
        f = cv2.resize(f, (round(img.shape[1] * HEIGHT / img.shape[0]), HEIGHT), interpolation=cv2.INTER_AREA)
        a = f[..., 3] / 255
        # The edge runs off the bottom of the picture instead of closing under her.
        dist = ndimage.distance_transform_edt(np.pad(a, ((0, 40), (0, 0)), mode="edge") < 0.5)[:HEIGHT]
        edge = np.maximum(np.clip(OUTLINE + 0.5 - dist, 0, 1), a)
        f[..., :3] += 255 * (edge - a)[..., None]
        f[..., 3] = edge * 255
        f[..., :3] /= np.maximum(edge, 1 / 255)[..., None]
        cv2.imwrite(str(out / f"{name}.webp"), np.clip(f, 0, 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 92])
