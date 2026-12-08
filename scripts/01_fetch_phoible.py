#!/usr/bin/env python3
"""
Step 1: Fetch open-access phonological inventory datasets (PHOIBLE 2.0 + Glottolog metadata)
for the NAD_AccStack project and record SHA-256 checksums for reproducibility.
"""

import hashlib
import json
import pathlib
import urllib.request
from datetime import datetime, timezone

BASE_DIR = pathlib.Path(__file__).resolve().parent.parent
RAW_DIR = BASE_DIR / "data_raw"
RAW_DIR.mkdir(parents=True, exist_ok=True)

SOURCES = {
    "phoible.csv.zip": "https://raw.githubusercontent.com/phoible/dev/master/data/phoible.csv.zip",
    "InventoryID-Bibtex.csv": "https://raw.githubusercontent.com/phoible/dev/master/mappings/InventoryID-Bibtex.csv",
    "cldf_languages.csv": "https://raw.githubusercontent.com/cldf-datasets/phoible/master/cldf/languages.csv",
    "phoible_sources.bib": "https://raw.githubusercontent.com/cldf-datasets/phoible/master/cldf/sources.bib",
}


def sha256_file(path: pathlib.Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def main() -> None:
    manifest = {
        "fetched_at_utc": datetime.now(timezone.utc).isoformat(),
        "license_note": "PHOIBLE 2.0 (Moran & McCloy 2019) is licensed under CC BY-SA 3.0; Glottolog under CC BY 4.0.",
        "files": {},
    }
    for filename, url in SOURCES.items():
        dest = RAW_DIR / filename
        if not dest.exists() or dest.stat().st_size < 100:
            print(f"Downloading {filename} from {url} ...")
            req = urllib.request.Request(url, headers={"User-Agent": "NAD_AccStack/1.0"})
            with urllib.request.urlopen(req, timeout=60) as resp:
                dest.write_bytes(resp.read())
        digest = sha256_file(dest)
        size = dest.stat().st_size
        manifest["files"][filename] = {"url": url, "bytes": size, "sha256": digest}
        print(f"  [OK] {filename:26s} {size:10d} bytes  sha256={digest[:16]}...")

    manifest_path = RAW_DIR / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"Manifest written to {manifest_path}")


if __name__ == "__main__":
    main()
