#!/usr/bin/env python3
"""Add safe icon fallbacks for stateful items.

Durability/charge items and registered fluid containers do not change their
item identity when their damage value changes, so showing the nearest known
variant (durability) or the base variant (fluid containers) is safe and much
better than a placeholder icon.

This script adds a top-level ``__fallback__`` map to items_GTNH<key>.json:

    { "mod:item": "nearest", "mod:container": "0" }

The website only consults this map when the exact damage lookup misses, so
subtype items such as GT metaitems keep exact matching.

Inputs are TSV files produced from the NESQL HSQLDB export:

  max-damage.tsv          MOD_ID<TAB>INTERNAL_NAME<TAB>MAX_DAMAGE
  fluid-containers.tsv    MOD_ID<TAB>INTERNAL_NAME<TAB>ITEM_DAMAGE<TAB>MAX_DAMAGE
"""

from __future__ import annotations

import argparse
import gzip
import json
import os
import re
import sys


def read_tsv(path: str):
    with open(path, "r", encoding="utf-8") as handle:
        for line in handle:
            if line.strip():
                yield line.rstrip("\n").split("\t")


def write_json(path: str, value) -> None:
    data = json.dumps(value, ensure_ascii=False, indent=4) + "\n"
    with open(path, "w", encoding="utf-8", newline="\n") as handle:
        handle.write(data)
    with open(path + ".gz", "wb") as raw:
        with gzip.GzipFile(fileobj=raw, mode="wb", mtime=0, filename="") as handle:
            handle.write(data.encode("utf-8"))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--items", default="website/public/items_GTNH292.json")
    parser.add_argument("--max-damage-tsv", required=True)
    parser.add_argument("--fluid-containers-tsv", required=True)
    args = parser.parse_args()

    with open(args.items, "r", encoding="utf-8") as handle:
        items = json.load(handle)
    items.pop("__fallback__", None)

    fallback = {}
    for row in read_tsv(args.max_damage_tsv):
        mod, internal, max_damage = row[0], row[1], int(row[2])
        key = mod + ":" + internal
        if key not in items or max_damage <= 0:
            continue
        variants = items[key]
        # Do not apply durability fallback to metadata subtypes such as GT
        # metaitems: their known damages have different display names and many
        # registered metadata values.
        if len(variants) > 32:
            continue
        names = {
            entry.get("zh")
            for entry in variants.values()
            if isinstance(entry, dict) and entry.get("zh")
        }
        if len(names) > 1:
            continue
        fallback[key] = "nearest"

    container_keys = set()
    for row in read_tsv(args.fluid_containers_tsv):
        container_keys.add(row[0] + ":" + row[1])
    for key in sorted(container_keys):
        if key in fallback or key not in items:
            continue
        variants = items[key]
        if not isinstance(variants, dict):
            continue
        # GT metaitem containers use metadata for the cell type; do not collapse
        # those to one base icon.
        if len(variants) > 32:
            continue
        if "0" in variants:
            fallback[key] = "0"
            continue
        damages = sorted((int(d) for d in variants if re.fullmatch(r"\d+", d)))
        if damages:
            fallback[key] = str(damages[0])

    # Finite metadata subtypes whose icons are generic enough to fall back to
    # the base entry when a rarely-used damage was not exported. GT metaitems
    # and other subtype items are intentionally not listed here.
    generic_subtypes = (
        "minecraft:potion",
        "minecraft:spawn_egg",
        "minecraft:monster_egg",
        "minecraft:skull",
    )
    for key in generic_subtypes:
        if key in fallback or key not in items:
            continue
        variants = items[key]
        if not isinstance(variants, dict):
            continue
        if "0" in variants:
            fallback[key] = "0"
            continue
        damages = sorted((int(d) for d in variants if re.fullmatch(r"\d+", d)))
        if damages:
            fallback[key] = str(damages[0])

    items["__fallback__"] = fallback
    write_json(args.items, items)
    base_count = sum(1 for value in fallback.values() if value != "nearest")
    subtype_count = sum(1 for key, value in fallback.items() if value != "nearest" and key in generic_subtypes)
    print("items:          ", len(items) - 1)
    print("fallback keys:  ", len(fallback))
    print("  durability:   ", sum(1 for value in fallback.values() if value == "nearest"))
    print("  base/container:", base_count - subtype_count)
    print("  subtypes:     ", subtype_count)
    print("max-damage keys:", len(list(read_tsv(args.max_damage_tsv))))
    print("container keys: ", len(container_keys))
    return 0


if __name__ == "__main__":
    sys.exit(main())
