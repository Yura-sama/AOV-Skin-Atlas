#!/usr/bin/env python3
"""Build the browser catalog from an AoV configuration ZIP or directory.
Python 3.9+; standard library only. Never extracts or modifies input files.
"""
import argparse
import hashlib
import json
import re
import sys
import tempfile
from pathlib import Path, PurePosixPath
from zipfile import ZipFile

MAX_MEMBER = 64 * 1024 * 1024
LANG_FILES = ("languageMap.txt", "languageMap_Newbie.txt",
              "languageMap_WorldConcept.txt", "languageMap_Xls.txt",
              "lanMapIncremental.txt")
NEW_IDS = {"566", "582", "584", "589", "593"}
HERO_SUFFIX = {"582": " (Pháp sư)", "584": " (Xạ thủ)"}

def key(value):
    return str(value or "").strip().lower().removesuffix("_##")

def clean(value):
    value = re.sub(r"<[^>]+>", "", value or "").strip()
    return "" if value.lower().startswith("[ex]") else value

def filename(value, ext):
    return value if isinstance(value, str) and re.fullmatch(
        r"[A-Za-z0-9_.-]+\." + ext, value, re.I
    ) and ".." not in value else ""

class Input:
    def __init__(self, path):
        self.path = path
        self.zip = ZipFile(path) if path.is_file() else None
        self.entries = {}
        if self.zip:
            names = (x.filename for x in self.zip.infolist() if not x.is_dir())
        else:
            names = (x.relative_to(path).as_posix() for x in path.rglob("*")
                     if x.is_file() and not x.is_symlink())
        for name in names:
            normalized = name.replace("\\", "/")
            if normalized in self.entries:
                raise ValueError("Duplicate input path: " + normalized)
            self.entries[normalized] = name

    def read(self, suffix, optional=False):
        matches = [v for k, v in self.entries.items()
                   if k == suffix or k.endswith("/" + suffix)]
        if not matches and optional:
            return None
        if len(matches) != 1:
            raise ValueError(f"Expected one {suffix}, found {len(matches)}")
        name = matches[0]
        if self.zip:
            if self.zip.getinfo(name).file_size > MAX_MEMBER:
                raise ValueError("Oversized input member: " + name)
            return self.zip.read(name).decode("utf-8-sig")
        source = self.path / name
        if source.stat().st_size > MAX_MEMBER:
            raise ValueError("Oversized input file: " + name)
        return source.read_text(encoding="utf-8-sig")

    def close(self):
        if self.zip:
            self.zip.close()

def records(source, name):
    rows = json.loads(source.read(name))
    if not isinstance(rows, list):
        raise ValueError(name + " must contain an array")
    result = {}
    for row in rows:
        if not isinstance(row, dict) or type(row.get("CfgID")) is not int:
            raise ValueError(name + ": missing/incompatible CfgID")
        ident = row["CfgID"]
        if ident in result:
            raise ValueError(f"{name}: duplicate CfgID {ident}")
        result[ident] = row
    return result

def build(source, locale="VN_Garena_VN"):
    heroes = records(source, "hero.json")
    skins = records(source, "heroSkin.json")
    shop = records(source, "HeroSkinShop.json")
    translations = {}
    files_read = []
    for name in LANG_FILES:
        raw = source.read("Languages/" + locale + "/" + name, optional=True)
        if raw is None:
            continue
        files_read.append(name)
        for line in raw.splitlines():
            if " = " in line:
                k, v = line.split(" = ", 1)
                translations[key(k)] = v.strip()
    if not translations:
        raise ValueError("No language mappings found for " + locale)
    def resolve(value):
        return clean(translations.get(key(value), ""))
    catalog = {}
    for ident, row in sorted(heroes.items()):
        name = resolve(row.get("Str00"))
        if 100 <= ident <= 599 and name:
            catalog[str(ident)] = {"name": name, "skins": []}
    if not catalog:
        raise ValueError("No named hero records; check schema and language")
    for ident, row in sorted(skins.items()):
        hero = str(row.get("Int01", ""))
        if hero not in catalog or not re.fullmatch(r"\d{5,7}", str(ident)):
            continue
        purchase = shop.get(ident, {})
        if purchase and purchase.get("Int01") not in (None, row.get("Int01")):
            raise ValueError(f"Shop/skin hero mismatch: {ident}")
        name = resolve(row.get("Str01")) or resolve(purchase.get("Str01"))
        image = filename(row.get("Str06"), "jpg")
        tag = filename(purchase.get("Str05"), "png")
        label = purchase.get("Str04", "")
        label = label if isinstance(label, str) and re.fullmatch(r"[A-Za-z0-9_.-]+", label) else ""
        if not name and not (image or purchase):
            continue
        if image == str(ident) + ".jpg":
            image = ""
        item = [str(ident), name, image, tag, label]
        while len(item) > 2 and not item[-1]:
            item.pop()
        catalog[hero]["skins"].append(item)
    # A hero with no usable skin remains visible; the browser offers manual lookup.
    flat = [item for h in catalog.values() for item in h["skins"]]
    if not flat:
        raise ValueError("No usable skin records; refusing to overwrite catalog")
    stats = {"heroes": len(catalog), "skins": len(flat),
             "named_skins": sum(bool(x[1]) for x in flat),
             "tag_filenames": sum(len(x) > 3 and bool(x[3]) for x in flat),
             "raw_heroes": len(heroes), "raw_skins": len(skins),
             "raw_shop": len(shop), "locale": locale,
             "language_files": files_read}
    return catalog, stats

def render(catalog):
    roster = [{"id": ident, "name": entry["name"] + HERO_SUFFIX.get(ident, ""),
               "new": ident in NEW_IDS, "unverified": ident == "566"}
              for ident, entry in catalog.items()]
    payload = {"heroes": roster, "skins": catalog}
    return ("// Generated by tools/build_catalog.py; do not edit manually.\n"
            "window.ATLAS_DATA = " + json.dumps(payload, ensure_ascii=False,
                                                separators=(",", ":")) + ";\n")

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="ZIP or extracted directory")
    parser.add_argument("--output", type=Path,
                        default=Path(__file__).resolve().parents[1] / "data/catalog.js")
    parser.add_argument("--locale", default="VN_Garena_VN")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    source = Input(args.source)
    try:
        catalog, stats = build(source, args.locale)
    finally:
        source.close()
    body = render(catalog)
    stats["catalog_sha256"] = hashlib.sha256(body.encode("utf-8")).hexdigest()
    if not args.dry_run:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        # Atomic replace; a bad input cannot truncate a previously working catalog.
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", newline="\n",
                                         dir=args.output.parent, delete=False) as temp:
            temp.write(body)
            temporary = Path(temp.name)
        try:
            temporary.replace(args.output)
        finally:
            temporary.unlink(missing_ok=True)
    print(json.dumps(stats, ensure_ascii=False, indent=2))

if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, UnicodeError) as error:
        sys.exit("Catalog build failed: " + str(error))
