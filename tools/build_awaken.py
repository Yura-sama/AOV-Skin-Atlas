#!/usr/bin/env python3
"""Build data/awaken.js from SkinWakeCondition.json and AwakenCondition.json."""
import argparse
import json
import re
from zipfile import ZipFile
import xml.etree.ElementTree as ET
from pathlib import Path

def build(wake, conditions, actors=None):
    groups = {}
    for row in wake:
        art, tag = row.get("Str01", ""), row.get("Str02", "")
        if (row.get("Int08") != 1 or not re.fullmatch(r"Awake_\d+_Big\d+\.png", art)
                or not re.fullmatch(r"Awake_Label_\d+\.png", tag)):
            continue
        ident, hero = str(row["Int02"]), str(row["Int01"])
        if not art.startswith("Awake_" + ident + "_"):
            raise ValueError("Artwork ID mismatch: " + art)
        group = groups.setdefault(ident, {"heroId": hero, "skinId": ident, "stages": [], "chain": []})
        if group["heroId"] != hero or any(x["level"] == row["Int03"] for x in group["stages"]):
            raise ValueError("Duplicate or inconsistent stage: " + ident)
        group["stages"].append({"level": row["Int03"], "conditionId": row["Int00"],
                                "art": art, "tag": tag, "secondaryTag": row.get("Str05", "")})
    by_id = {}
    for row in conditions:
        if row["CfgID"] in by_id:
            raise ValueError("Duplicate CfgID")
        by_id[row["CfgID"]] = row
    for group in groups.values():
        group["stages"].sort(key=lambda row: row["level"])
        ident, seen = int(group["skinId"]), set()
        while ident:
            row = by_id.get(ident)
            if row is None:
                break
            if ident in seen or str(row["Int01"]) != group["heroId"]:
                raise ValueError("Invalid chain: " + str(ident))
            seen.add(ident)
            group["chain"].append({"skinId": str(ident), "level": row["Byte01"],
                                    "nextId": str(row["Int03"]) if row.get("Int03") else None,
                                    "label": row.get("Str07", "")})
            ident = row.get("Int03")
    for group in groups.values():
        own = [r for r in wake if str(r.get("Int02")) == group["skinId"]]
        changes = {}
        for row in own:
            name = row.get("Str07", "")
            if row.get("Byte10") != 27 or not re.fullmatch(re.escape(group["skinId"]) + r"(?:_\d+)?\.jpg", name):
                continue
            level = row["Int03"] & 255
            if level in changes and changes[level][0] != name:
                raise ValueError("Conflicting splash at level " + str(level))
            changes[level] = (name, row["Int00"])
        group["kind"] = "real" if group["chain"] else "legacy"
        art, source = group["skinId"] + ".jpg", None
        for stage in group["stages"]:
            if stage["level"] in changes:
                art, source = changes[stage["level"]]
            stage["displayLevel"] = int(re.search(r"_(\d+)\.png$", stage["tag"]).group(1))
            stage["splash"] = art if group["kind"] == "legacy" else None
            stage["splashRow"] = source if group["kind"] == "legacy" else None
            stage["effectRefs"] = sorted({
                value for row in own if (row["Int03"] & 255) == stage["level"]
                for key, value in row.items() if key.startswith("Str") and isinstance(value, str)
                and re.fullmatch(re.escape(group["skinId"]) + r"\d{2}", value)
            })
        if actors:
            group["actor"] = actor_evidence(actors, group)
    return dict(sorted(groups.items(), key=lambda item: int(item[0])))

def actor_evidence(actors, group):
    hero, parent = group["heroId"], group["skinId"]
    suffix = int(parent[len(hero):])
    result = {"prefab": None, "show": None, "savedSlots": []}
    with ZipFile(actors) as archive:
        names = [n for n in archive.namelist() if n.rsplit("/", 1)[-1].startswith(hero + "_") and n.endswith("_actorinfo.xml")]
        if len(names) != 1 or archive.getinfo(names[0]).file_size > 16 * 1024 * 1024:
            raise ValueError("Missing/oversized ActorInfo: " + hero)
        root = ET.fromstring(archive.read(names[0]))
    for item in root.findall("SkinPrefab/Item"):
        lod = (item.findtext("ArtSkinPrefabLOD/Item") or "").strip().rsplit("/", 1)[-1]
        show = (item.findtext("ArtSkinLobbyShowLOD/Item") or "").strip().rsplit("/", 1)[-1]
        saved = item.findtext("SavedSkinId")
        prefix = parent if group["kind"] == "real" else hero + str(suffix + 1)
        if lod.startswith(prefix + "_") and "_AW1_" in lod:
            result["prefab"], result["show"] = lod, show
        if group["kind"] == "real" and saved and saved.isdigit() and suffix <= int(saved) <= suffix + len(group["chain"]):
            ident = hero + str(int(saved)).zfill(2)
            result["savedSlots"].append({"skinId": ident, "lod": lod, "show": show,
                                         "inChain": any(step["skinId"] == ident for step in group["chain"])})
    return result

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("wake", type=Path)
    parser.add_argument("conditions", type=Path)
    parser.add_argument("--actors", type=Path, help="ActorInfo ZIP (optional)")
    parser.add_argument("--output", type=Path, default=Path(__file__).resolve().parents[1] / "data/awaken.js")
    args = parser.parse_args()
    groups = build(json.loads(args.wake.read_text(encoding="utf-8-sig")),
                   json.loads(args.conditions.read_text(encoding="utf-8-sig")), args.actors)
    if not groups:
        raise ValueError("No awaken stages found")
    body = "// Generated awaken catalog. See tools/build_awaken.py.\nwindow.ATLAS_AWAKEN = " + json.dumps(groups, ensure_ascii=False, indent=2) + ";\n"
    args.output.parent.mkdir(parents=True, exist_ok=True)
    temp = args.output.with_suffix(".tmp")
    temp.write_text(body, encoding="utf-8")
    temp.replace(args.output)
    print(len(groups), "skins,", sum(len(g["stages"]) for g in groups.values()), "stages")

if __name__ == "__main__":
    main()
