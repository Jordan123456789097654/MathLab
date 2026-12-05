# Builds store icons (PNG or JPEG, under 48 KB) for the NitroMath games.
# Usage: python tools/nitromath-icons.py <path-to-NitroMath/public/games> <out-dir>
# Each game HTML file is matched to an image with the same name (any image type).
import io
import os
import re
import sys

from PIL import Image

IMG_EXT = (".png", ".jpg", ".jpeg", ".webp", ".avif", ".jfif", ".gif", ".ico")
MAX_BYTES = 48 * 1024


def norm(s):
    return re.sub(r"[^a-z0-9]", "", s.lower())


def encode(img):
    for size in (128, 96, 64):
        small = img.copy()
        small.thumbnail((size, size))
        buf = io.BytesIO()
        small.save(buf, "PNG", optimize=True)
        if buf.tell() <= MAX_BYTES:
            return "png", buf.getvalue()
        rgb = small.convert("RGB")
        for q in (85, 70, 55):
            buf = io.BytesIO()
            rgb.save(buf, "JPEG", quality=q)
            if buf.tell() <= MAX_BYTES:
                return "jpg", buf.getvalue()
    return None, None


def main():
    games_dir, out_dir = sys.argv[1], sys.argv[2]
    os.makedirs(out_dir, exist_ok=True)
    files = os.listdir(games_dir)
    images = {}
    for f in files:
        stem, ext = os.path.splitext(f)
        if ext.lower() in IMG_EXT:
            images.setdefault(norm(stem), f)
    done = 0
    for f in sorted(files):
        stem, ext = os.path.splitext(f)
        if ext.lower() != ".html":
            continue
        src = images.get(norm(stem))
        if not src:
            print("no image:", f)
            continue
        try:
            img = Image.open(os.path.join(games_dir, src)).convert("RGBA")
            kind, data = encode(img)
        except Exception as e:  # unreadable image
            print("image error:", f, e)
            continue
        if not data:
            print("icon too big:", f)
            continue
        # Keep the same stem so the Node script can find it; store the kind in the name.
        with open(os.path.join(out_dir, stem + "." + kind), "wb") as out:
            out.write(data)
        done += 1
    print("icons written:", done)


if __name__ == "__main__":
    main()
