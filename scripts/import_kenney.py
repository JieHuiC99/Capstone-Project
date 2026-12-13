"""Copy chosen Kenney (CC0) models from the zips in mobile/assets into the app, one file each.

Kenney's GLB files point at a shared Textures/colormap.png; this embeds that texture into each
copied .glb (as the café's characters were), so every model is a single file the bundler can
serve. Run from the repo root:  python scripts/import_kenney.py
"""

import json
import struct
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "mobile/assets"
OUT = ASSETS / "world/street"

PICKS = {
    "kenney_mini-characters.zip": (
        "characters",
        [
            "character-female-b",
            "character-female-c",
            "character-female-e",
            "character-male-c",
            "character-male-e",
            "character-worker",
        ],
    ),
    "kenney_car-kit.zip": ("cars", ["delivery", "cone"]),
    "kenney_city-kit-commercial_2.1.zip": ("city", ["detail-parasol-a"]),
    "kenney_nature-kit.zip": (
        "nature",
        ["plant_bushDetailed", "plant_bushLarge", "flower_redA", "flower_yellowA", "pot_large"],
    ),
}


def read_glb(data: bytes) -> tuple[dict, bytes]:
    magic, _version, _length = struct.unpack_from("<4sII", data, 0)
    assert magic == b"glTF", "not a GLB"
    offset, doc, binary = 12, None, b""
    while offset < len(data):
        size, kind = struct.unpack_from("<I4s", data, offset)
        chunk = data[offset + 8 : offset + 8 + size]
        if kind == b"JSON":
            doc = json.loads(chunk.decode("utf-8"))
        elif kind == b"BIN\x00":
            binary = chunk
        offset += 8 + size
    return doc, binary


def pad(b: bytes, fill: bytes) -> bytes:
    return b + fill * ((4 - len(b) % 4) % 4)


def write_glb(doc: dict, binary: bytes) -> bytes:
    js = pad(json.dumps(doc, separators=(",", ":")).encode("utf-8"), b" ")
    bn = pad(binary, b"\x00")
    total = 12 + 8 + len(js) + 8 + len(bn)
    return (
        struct.pack("<4sII", b"glTF", 2, total)
        + struct.pack("<I4s", len(js), b"JSON") + js
        + struct.pack("<I4s", len(bn), b"BIN\x00") + bn
    )


def embed_images(doc: dict, binary: bytes, texture: callable) -> tuple[dict, bytes]:
    for image in doc.get("images", []):
        uri = image.pop("uri", None)
        if not uri:
            continue
        png = texture(uri)
        binary = pad(binary, b"\x00")
        doc.setdefault("bufferViews", []).append(
            {"buffer": 0, "byteOffset": len(binary), "byteLength": len(png)}
        )
        image["bufferView"] = len(doc["bufferViews"]) - 1
        image["mimeType"] = "image/png"
        binary += png
    if doc.get("buffers"):
        doc["buffers"][0].pop("uri", None)
        doc["buffers"][0]["byteLength"] = len(binary)
    return doc, binary


def main() -> None:
    for zip_name, (folder, names) in PICKS.items():
        archive = zipfile.ZipFile(ASSETS / zip_name)
        entries = {n.rsplit("/", 1)[-1]: n for n in archive.namelist() if n.lower().endswith(".glb")}
        (OUT / folder).mkdir(parents=True, exist_ok=True)
        for name in names:
            path = entries[f"{name}.glb"]
            doc, binary = read_glb(archive.read(path))
            base = path.rsplit("/", 1)[0]
            doc, binary = embed_images(doc, binary, lambda uri: archive.read(f"{base}/{uri}"))
            (OUT / folder / f"{name}.glb").write_bytes(write_glb(doc, binary))
            clips = [a.get("name") for a in doc.get("animations", [])]
            print(f"{folder}/{name}.glb", f"clips={clips}" if clips else "")


if __name__ == "__main__":
    sys.exit(main())
