#!/usr/bin/env python3
"""Repair the December 2026 catalog layout; preview by default. No data deletions."""
import argparse
import collections
import datetime
import pathlib
import sqlite3
import uuid

DEVICE = "nagrevateli-tabaka"
STICK = "stiki-dlya-nagrevatelej"
LEGACY_DEVICE = {"sistemy-nagrevaniya-tabaka", "ustrojstva-dlya-nagreva-tabaka"}
LEGACY_STICK = "stiki-dlya-nagreva-tabaka"
MODELS = {
    "iqos": [
        ("iqos iluma i prime", "iqos-iluma-i-prime"), ("iqos iluma i one", "iqos-iluma-i-one"),
        ("iqos iluma i", "iqos-iluma-i"), ("iqos iluma prime", "iqos-iluma-prime"),
        ("iqos iluma one", "iqos-iluma-one"), ("iqos iluma", "iqos-iluma"),
        ("iqos 3 duo", "iqos-3-duos"),
    ],
    "lil": [
        ("iqos lil solid 4.0", "lil-solid-4-0"), ("lil solid 4.0", "lil-solid-4-0"),
        ("lil solid 2.0 plus", "lil-solid-2-0-plus"), ("lil solid 2.0", "lil-solid-2-0"),
        ("lil solid 3.0", "lil-solid-3-0"), ("lil solid dual", "lil-solid-dual"),
        ("lil solid ez", "lil-solid-ez"),
    ],
    "mok": [("mok fwrd", "mok-fwrd"), ("mok sensio", "mok-sensio")],
    "glo": [("glo prime", "glo-prime"), ("glo ultra", "glo-ultra"), ("glo air 2", "glo-air-2")],
    "teo": [("teo", "teo")],
}
BRANDS = {"iqos": "IQOS", "lil": "lil SOLID", "mok": "MOK", "glo": "Glo", "teo": "TEO"}
NEW_MODELS = {"lil-solid-4-0": "lil SOLID 4.0", "glo-prime": "Glo Prime",
              "glo-ultra": "Glo Ultra", "glo-air-2": "Glo Air 2"}

def classify_device(name):
    name = " ".join(name.casefold().split())
    if name.startswith("glo hyper pro"):
        if "польша" in name:
            return "glo", "glo-hyper-pro-pol-sha"
        if "россия" in name:
            return "glo", "glo-hyper-pro-rossiya"
        return None
    for brand, rules in MODELS.items():
        for prefix, model in rules:
            if name.startswith(prefix):
                return brand, model
    return None

def repair(db, verbose=True):
    db.row_factory = sqlite3.Row
    cats = {r["slug"]: dict(r) for r in db.execute('SELECT * FROM "Category"')}
    byid = {r["id"]: r for r in cats.values()}
    changes = collections.Counter()
    def root(cat):
        seen = set()
        while cat["parentId"]:
            if cat["id"] in seen or cat["parentId"] not in byid:
                raise ValueError("Invalid category tree")
            seen.add(cat["id"])
            cat = byid[cat["parentId"]]
        return cat["slug"]
    def ensure(slug, name, parent):
        if slug not in cats:
            row = {"id": str(uuid.uuid4()), "slug": slug, "name": name, "parentId": parent}
            db.execute('INSERT INTO "Category" (id, slug, name, parentId) VALUES (?, ?, ?, ?)',
                       (row["id"], slug, name, parent))
            cats[slug] = row
            byid[row["id"]] = row
            changes["created categories"] += 1
        elif cats[slug]["name"].casefold() != name.casefold():
            raise ValueError(f"Unexpected category name for {slug}")
        return cats[slug]
    def move(slug, parent):
        cat = cats[slug]
        if cat["parentId"] != parent:
            db.execute('UPDATE "Category" SET parentId=? WHERE id=?', (parent, cat["id"]))
            cat["parentId"] = parent
            changes["moved categories"] += 1

    # Refuse to guess when the expected database layout is absent.
    for slug in [DEVICE, STICK, "stiki-terea", "stiki-nexe", "nexe-plus", "bez-cveta-22", *LEGACY_DEVICE, LEGACY_STICK]:
        if slug not in cats:
            raise ValueError(f"Expected category missing: {slug}")
    if cats[DEVICE]["parentId"] or cats[STICK]["parentId"]:
        raise ValueError("Canonical roots must be top-level")
    for cat in cats.values():
        root(cat)
    device_id, stick_id = cats[DEVICE]["id"], cats[STICK]["id"]
    for brand, label in BRANDS.items():
        if brand == "teo":
            continue
        brand_cat = ensure(brand, label, device_id)
        if brand_cat["parentId"] != device_id:
            raise ValueError(f"Unexpected brand parent: {brand}")
        for _, model in MODELS[brand]:
            if model in NEW_MODELS:
                ensure(model, NEW_MODELS[model], brand_cat["id"])
            if root(cats[model]) != DEVICE:
                raise ValueError(f"Unexpected model root: {model}")
            move(model, brand_cat["id"])
        if brand == "glo":
            for model in ["glo-hyper-pro-pol-sha", "glo-hyper-pro-rossiya"]:
                if root(cats[model]) != DEVICE:
                    raise ValueError(f"Unexpected model root: {model}")
                move(model, brand_cat["id"])
    move("stiki-terea", stick_id)

    products = [dict(r) for r in db.execute('SELECT * FROM "Product"')]
    for p in products:
        cat = byid[p["categoryId"]]
        branch = root(cat)
        name = " ".join(p["name"].casefold().split())
        target, kind, brand = cat, None, p["brand"]
        if branch in ({DEVICE} | LEGACY_DEVICE):
            match = classify_device(p["name"])
            if not match:
                raise ValueError(f"Unmapped device {p['slug']}; review manually")
            brand_key, model = match
            target, kind, brand = cats[model], "device", BRANDS[brand_key]
            # Preserve a valid color category if it already belongs to this model.
            ancestor = cat
            while ancestor["parentId"] and ancestor["id"] != target["id"]:
                ancestor = byid[ancestor["parentId"]]
            if ancestor["id"] == target["id"]:
                target = cat
        elif branch in {STICK, LEGACY_STICK}:
            kind = "stick"
            if name.startswith("nexe plus"):
                target, brand = cats["stiki-nexe"], "NEXE Plus"
            elif branch == LEGACY_STICK:
                if not name.startswith("sentic"):
                    raise ValueError(f"Unmapped legacy product {p['slug']}")
                target, brand = cats["bez-cveta-22"], "Sentic"
            # Other stick categories already have a valid descendant assignment.
        if kind is None:
            raise ValueError(f"Unexpected product outside catalog roots: {p['slug']}")
        values = (target["id"], kind, brand)
        if values != (p["categoryId"], p["productType"], p["brand"]):
            if verbose:
                print(f"{p['slug']}: {cat['slug']} -> {target['slug']}; {p['productType']} -> {kind}; {p['brand']} -> {brand}")
            db.execute('UPDATE "Product" SET categoryId=?, productType=?, brand=? WHERE id=?', (*values, p["id"]))
            changes["updated products"] += 1

    totals = collections.Counter()
    for p in db.execute('SELECT categoryId, productType FROM "Product"'):
        branch = root(byid[p["categoryId"]])
        totals[branch] += 1
        if (branch, p["productType"]) not in {(DEVICE, "device"), (STICK, "stick")}:
            raise ValueError("Classification invariant failed")
    if sum(totals.values()) != len(products):
        raise ValueError("Product count changed")
    for table in ["Category", "Product"]:
        if db.execute(f'PRAGMA foreign_key_check("{table}")').fetchone():
            raise ValueError(f"Invalid foreign keys: {table}")
    print("Changes:", dict(changes), "Totals:", dict(totals))
    return changes, totals

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", required=True, type=pathlib.Path)
    parser.add_argument("--apply", action="store_true", help="Write changes after backup; stop application first")
    args = parser.parse_args()
    file = args.db.resolve(strict=True)
    source = sqlite3.connect(file.as_uri() + ("?mode=rw" if args.apply else "?mode=ro"), uri=True)
    try:
        # Use SQLite backup, not file copying: WAL contents are included.
        if args.apply:
            backup = file.with_name(file.name + ".catalog-backup-" + datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%S%fZ"))
            backup.touch(mode=0o600, exist_ok=False)
            with sqlite3.connect(backup) as copy:
                source.backup(copy)
            print("Backup:", backup)
            db = source
        else:
            db = sqlite3.connect(":memory:")
            source.backup(db)
        try:
            db.execute("PRAGMA foreign_keys=ON")
            db.execute("BEGIN IMMEDIATE")
            repair(db)
            db.commit() if args.apply else db.rollback()
            print("APPLIED" if args.apply else "DRY RUN — original database unchanged")
        except BaseException:
            db.rollback()
            raise
        finally:
            if db is not source:
                db.close()
    finally:
        source.close()

if __name__ == "__main__":
    main()
