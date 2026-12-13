#!/usr/bin/env python3
"""Build the GTNH item/fluid lookup bundle from a gtnh-dataset-exporter export.

The website expects:

    items_GTNH<key>.json      { "mod:item": { "<damage>": { "zh", "tooltip", "img_path" } } }
    fluids_GTNH<key>.json     { "<fluid name>": { "zh" } }
    img/items/<key>/...       item icons referenced by img_path

The exporter emits one record per observed item variant (including NBT states).
The website can only address an item by registry name + damage, so this script
picks one representative variant per (registry name, damage), preferring a
renderable icon, then a variant without NBT, then a non-fallback name.

Icons are written under a version sub-directory so the older bundled dataset
can keep its own icons at the same time.  Example:

    python website/scripts/build_gtnh_assets.py <export-dir> \
        --output website/public --version 2.9.2

Use --no-icons to only regenerate the JSON files.
"""

from __future__ import annotations

import argparse
import collections
import gzip
import hashlib
import json
import os
import re
import shutil
import sys

INVALID_FILENAME = re.compile(r'[<>:"/\\|?*\x00-\x1f]')
# Some mods return a generic "unknown ..." name when GT material data is absent.
# Leaving zh empty makes the website use the live label reported by OpenComputers.
GENERIC_NAME = re.compile(r"^(未知|未命名|Unknown|Unnamed)", re.IGNORECASE)


def sanitize(segment: str) -> str:
    """Match the historical icon naming: drop characters illegal on Windows."""
    return INVALID_FILENAME.sub("", segment)


def iter_records(export_dir: str, prefix: str):
    for name in sorted(os.listdir(export_dir)):
        if not (name.startswith(prefix) and name.endswith(".jsonl.gz")):
            continue
        path = os.path.join(export_dir, name)
        with gzip.open(path, "rt", encoding="utf-8") as handle:
            for line in handle:
                if line.strip():
                    yield json.loads(line)


def pick_representative(candidates, icons):
    """Pick one variant for a registry name + damage pair."""

    def sort_key(item):
        icon = icons.get(item["id"], {})
        return (
            0 if icon.get("status") == "rendered" else 1,
            0 if item.get("nbt") is None else 1,
            0 if item.get("nameStatus") == "present" else 1,
            item["id"],
        )

    return min(candidates, key=sort_key)


def write_json(path: str, value) -> None:
    data = json.dumps(value, ensure_ascii=False, indent=4) + "\n"
    with open(path, "w", encoding="utf-8", newline="\n") as handle:
        handle.write(data)
    with open(path + ".gz", "wb") as raw:
        with gzip.GzipFile(fileobj=raw, mode="wb", mtime=0, filename="") as handle:
            handle.write(data.encode("utf-8"))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("export_dir", help="gtnh-dataset-exporter export directory")
    parser.add_argument("--output", default="website/public", help="website public directory")
    parser.add_argument("--version", default="2.9.2", help="GTNH version used in file names")
    parser.add_argument("--key", default=None, help="asset key (default: digits of --version)")
    parser.add_argument("--no-icons", action="store_true", help="do not copy item icons")
    args = parser.parse_args()

    key = args.key
    if not key:
        match = re.match(r"^(\d+)\.(\d+)\.(\d+)", args.version)
        if not match:
            parser.error("--key is required when --version is not x.y.z")
        key = "".join(match.groups())

    export_dir = os.path.abspath(args.export_dir)
    output_dir = os.path.abspath(args.output)
    icons_dir = os.path.join(export_dir, "icons")
    item_icon_root = os.path.join(output_dir, "img", "items", key)

    icons = {}
    for record in iter_records(export_dir, "icons-"):
        icons[record["itemId"]] = record

    grouped = collections.defaultdict(list)
    item_count = 0
    for record in iter_records(export_dir, "items-"):
        item_count += 1
        if record.get("metadata") is None:
            continue
        grouped[(record["registryName"], record["metadata"])].append(record)

    entries = {}
    by_name = collections.defaultdict(dict)
    selected = {}
    for pair in sorted(grouped, key=lambda value: (value[0], value[1])):
        representative = pick_representative(grouped[pair], icons)
        selected[pair] = representative
        registry_name, damage = pair
        name = representative.get("displayName") or ""
        if representative.get("nameStatus") != "present" or GENERIC_NAME.match(name):
            name = ""
        by_name[registry_name][str(damage)] = {
            "zh": name,
            "tooltip": [],
            "img_path": "",
        }
        entries[pair] = by_name[registry_name][str(damage)]

    used_paths = {}
    copied = 0
    copied_bytes = 0
    missing_icon = 0
    empty_icon = 0
    collisions = 0
    created_dirs = set()

    for pair in sorted(selected):
        registry_name, damage = pair
        representative = selected[pair]
        icon = icons.get(representative["id"], {})
        entry = entries[pair]
        if not icon.get("path"):
            entry.pop("img_path", None)
            missing_icon += 1
            continue
        if icon.get("status") == "empty":
            empty_icon += 1
        mod, _, name = registry_name.partition(":")
        if not name:
            mod, name = registry_name, registry_name
        safe_mod = sanitize(mod) or "unknown"
        safe_name = sanitize(name) or "item"
        # "_" rather than "~": names like "planks~1.png" collide with NTFS 8.3 aliases.
        relative = f"{safe_mod}/{safe_name}_{damage}.png"
        folded = relative.casefold()
        if folded in used_paths and used_paths[folded] != registry_name:
            suffix = hashlib.sha1(registry_name.encode("utf-8")).hexdigest()[:8]
            relative = f"{safe_mod}/{safe_name}_{damage}_{suffix}.png"
            folded = relative.casefold()
            collisions += 1
        used_paths[folded] = registry_name
        entry["img_path"] = f"{key}/{relative}"
        if not args.no_icons:
            source = os.path.join(export_dir, icon["path"].replace("/", os.sep))
            destination = os.path.join(item_icon_root, relative.replace("/", os.sep))
            parent = os.path.dirname(destination)
            if parent not in created_dirs:
                os.makedirs(parent, exist_ok=True)
                created_dirs.add(parent)
            shutil.copyfile(source, destination)
            copied += 1
            copied_bytes += os.path.getsize(destination)

    items = {}
    for registry_name in sorted(by_name):
        items[registry_name] = {
            damage: by_name[registry_name][damage]
            for damage in sorted(by_name[registry_name], key=lambda value: int(value))
        }

    os.makedirs(output_dir, exist_ok=True)
    write_json(os.path.join(output_dir, f"items_GTNH{key}.json"), items)

    fluids = {}
    for record in iter_records(export_dir, "fluids-"):
        name = record.get("name")
        if not name:
            continue
        fluids[name] = {"zh": record.get("displayName") or name}
    fluids = {name: fluids[name] for name in sorted(fluids)}
    write_json(os.path.join(output_dir, f"fluids_GTNH{key}.json"), fluids)

    print(f"export:      {export_dir}")
    print(f"item records:{item_count}")
    print(f"pairs:       {len(entries)}")
    print(f"names:       {len(items)}")
    print(f"fluids:      {len(fluids)}")
    print(f"icons:       {copied} copied ({copied_bytes / 1024 / 1024:.1f} MiB)")
    print(f"no icon path:{missing_icon}")
    print(f"empty icon:  {empty_icon}")
    print(f"collisions:  {collisions}")
    print(f"output:      {output_dir}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
