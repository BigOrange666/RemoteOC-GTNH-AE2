#!/usr/bin/env python3
"""Merge NESQL item metadata into the GTNH 2.9.2 website asset bundle.

The NESQL export provides item tooltips (and localized names), fluid icons and
fluid temperature/density/luminosity/viscosity.  The gtnh-dataset-exporter
bundle provides broader item coverage and validated 64 px item icons.  This
script keeps the exporter bundle as the item/icon base and enriches it with
NESQL data:

    python website/scripts/merge_nesql_assets.py \
        --nesql-items <nesql-items.jsonl> \
        --nesql-fluids <nesql-fluids.jsonl> \
        --image-zip <image.zip> \
        --output website/public --version 2.9.2

JSONL files are exported from the NESQL HSQLDB database (ITEM,
ITEM_TOOLTIP and FLUID tables).  Each item row must contain:
  id, mod, name, damage, nbt, localized, image, tooltip[]
Each fluid row must contain:
  name, localized, image, temperature, density, luminosity, viscosity
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import os
import re
import sys
import zipfile

CJK = re.compile(r"[\u4e00-\u9fff]")
INVALID = re.compile(r'[<>:"/\\|?*\x00-\x1f]')
TECHNICAL = re.compile(
    r"^(item\.|tile\.|gt\.|ic2\.|fluid\.|specialEffects\.|BW_|binniecore\.|extratrees\.)"
    r"|^[a-z0-9_]+(\.[a-z0-9_]+)+$"
    r"|\.name$",
    re.IGNORECASE,
)


def sanitize(segment: str) -> str:
    return INVALID.sub("", segment)


def fluid_file_name(name: str) -> str:
    # The website must find the same file on Windows and Linux, where ':' is
    # illegal in a Windows file name.
    return INVALID.sub("_", name)


def needs_name(value: str) -> bool:
    if not value:
        return True
    if CJK.search(value):
        return False
    if value.startswith(("Unknown", "Unnamed", "未知", "未命名")):
        return True
    return bool(TECHNICAL.search(value))


def pick(rows):
    # Prefer an NBT-free base stack, then the richest tooltip, then stable id.
    return min(rows, key=lambda row: (0 if not row.get("nbt") else 1, -len(row.get("tooltip") or []), row["id"]))


def load_jsonl(path: str):
    with open(path, "r", encoding="utf-8") as handle:
        for line in handle:
            if line.strip():
                yield json.loads(line)


def write_json(path: str, value) -> None:
    data = json.dumps(value, ensure_ascii=False, indent=4) + "\n"
    with open(path, "w", encoding="utf-8", newline="\n") as handle:
        handle.write(data)
    with open(path + ".gz", "wb") as raw:
        with gzip.GzipFile(fileobj=raw, mode="wb", mtime=0, filename="") as handle:
            handle.write(data.encode("utf-8"))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--nesql-items", required=True)
    parser.add_argument("--nesql-fluids", required=True)
    parser.add_argument("--image-zip", required=True)
    parser.add_argument("--output", default="website/public")
    parser.add_argument("--version", default="2.9.2")
    parser.add_argument("--key", default=None)
    args = parser.parse_args()

    key = args.key
    if not key:
        match = re.match(r"^(\d+)\.(\d+)\.(\d+)", args.version)
        if not match:
            parser.error("--key is required when --version is not x.y.z")
        key = "".join(match.groups())

    output = os.path.abspath(args.output)
    items_path = os.path.join(output, "items_GTNH%s.json" % key)
    with open(items_path, "r", encoding="utf-8") as handle:
        items = json.load(handle)
    # Fallback metadata is added by add_icon_fallback.py after merging.
    items.pop("__fallback__", None)

    rows = list(load_jsonl(args.nesql_items))
    by_pair = {}
    for row in rows:
        by_pair.setdefault((row["mod"] + ":" + row["name"], int(row["damage"])), []).append(row)

    filled_names = 0
    merged_tooltips = 0
    base_pairs = 0
    for name, variants in items.items():
        for damage, entry in variants.items():
            pair = (name, int(damage))
            base_pairs += 1
            candidates = by_pair.get(pair)
            if candidates:
                representative = pick(candidates)
                tooltip = representative.get("tooltip") or []
                if tooltip:
                    entry["tooltip"] = tooltip
                    merged_tooltips += 1
                if needs_name(entry.get("zh", "")):
                    localized = representative.get("localized") or ""
                    if CJK.search(localized):
                        entry["zh"] = localized
                        filled_names += 1
                    else:
                        entry["zh"] = ""
            elif needs_name(entry.get("zh", "")):
                # No NESQL row and no usable name: use the live OC label.
                entry["zh"] = ""

    with zipfile.ZipFile(args.image_zip) as archive:
        names = set(archive.namelist())
        used = {entry.get("img_path", "") for variants in items.values() for entry in variants.values()}
        added_pairs = 0
        added_icons = 0
        missing_icons = 0
        for pair in sorted(set(by_pair) - {(name, int(damage)) for name, variants in items.items() for damage in variants}):
            registry_name, damage = pair
            representative = pick(by_pair[pair])
            localized = representative.get("localized") or ""
            entry = {
                "zh": localized if CJK.search(localized) else "",
                "tooltip": representative.get("tooltip") or [],
            }
            source = representative.get("image")
            if source and source in names and source.endswith(".png"):
                mod, _, internal = registry_name.partition(":")
                if not internal:
                    mod, internal = registry_name, registry_name
                safe_mod = sanitize(mod) or "unknown"
                safe_name = sanitize(internal) or "item"
                relative = f"{safe_mod}/{safe_name}_{damage}.png"
                if f"{key}/{relative}" in used:
                    suffix = hashlib.sha1(registry_name.encode("utf-8")).hexdigest()[:8]
                    relative = f"{safe_mod}/{safe_name}_{damage}_{suffix}.png"
                entry["img_path"] = f"{key}/{relative}"
                destination = os.path.join(output, "img", "items", key, relative.replace("/", os.sep))
                os.makedirs(os.path.dirname(destination), exist_ok=True)
                with open(destination, "wb") as handle:
                    handle.write(archive.read(source))
                used.add(entry["img_path"])
                added_icons += 1
            else:
                missing_icons += 1
            items.setdefault(registry_name, {})[str(damage)] = entry
            added_pairs += 1

        fluids = {}
        copied_fluid_icons = 0
        missing_fluid_icons = 0
        fluid_dir = os.path.join(output, "img", "fluids")
        os.makedirs(fluid_dir, exist_ok=True)
        for row in load_jsonl(args.nesql_fluids):
            name = row["name"]
            fluids[name] = {
                "zh": row.get("localized") or name,
                "Temperature": row.get("temperature", 0),
                "Luminosity": row.get("luminosity", 0),
                "Density": row.get("density", 0),
                "Viscosity": row.get("viscosity", 0),
            }
            source = row.get("image")
            if source and source in names and source.endswith(".png"):
                destination = os.path.join(fluid_dir, fluid_file_name(name) + ".png")
                with open(destination, "wb") as handle:
                    handle.write(archive.read(source))
                copied_fluid_icons += 1
            else:
                missing_fluid_icons += 1

    items = {
        name: {damage: variants[damage] for damage in sorted(variants, key=int)}
        for name, variants in sorted(items.items())
    }
    fluids = {name: fluids[name] for name in sorted(fluids)}

    write_json(items_path, items)
    write_json(os.path.join(output, "fluids_GTNH%s.json" % key), fluids)

    print("base pairs:        ", base_pairs)
    print("names filled:      ", filled_names)
    print("tooltips merged:   ", merged_tooltips)
    print("new NESQL pairs:   ", added_pairs)
    print("new item icons:    ", added_icons, "missing:", missing_icons)
    print("fluids:            ", len(fluids))
    print("fluid icons copied:", copied_fluid_icons, "missing:", missing_fluid_icons)
    print("items JSON:        ", os.path.getsize(items_path), "bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
