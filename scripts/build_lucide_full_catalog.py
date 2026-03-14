from __future__ import annotations

import json
import shutil
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import Request, urlopen
from zipfile import ZipFile


REPO_ZIP_URL = "https://codeload.github.com/lucide-icons/lucide/zip/refs/heads/main"

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / "assets" / "icons" / "lucide"
ALL_DIR = TARGET / "all"
CATEGORIES_DIR = TARGET / "categories"


@dataclass(frozen=True)
class Rule:
    category: str
    keywords: tuple[str, ...]


RULES: list[Rule] = [
    Rule("devices", ("pc", "monitor", "laptop", "tablet", "smartphone", "mouse", "keyboard", "usb", "plug", "cable", "hard-drive", "memory-stick", "scan", "printer", "cpu")),
    Rule("infrastructure", ("server", "database", "cloud", "network", "router", "wifi", "ethernet", "terminal", "container", "git-branch")),
    Rule("users_access", ("user", "users", "contact", "shield", "lock", "key", "fingerprint", "badge-check", "badge-alert", "id-card")),
    Rule("files_folders", ("file", "files", "folder", "archive", "clipboard", "book", "receipt")),
    Rule("actions_ui", ("plus", "minus", "x", "check", "menu", "ellipsis", "chevron", "arrow", "search", "funnel", "filter", "sliders", "settings", "wrench", "hammer", "tool", "panel", "layout")),
    Rule("alerts_status", ("alert", "alarm", "warning", "info", "help", "question", "bell", "circle-alert", "triangle-alert", "octagon-alert")),
    Rule("charts_analytics", ("chart", "activity", "gauge", "pie", "line", "bar", "column", "trend", "signal")),
    Rule("media", ("image", "video", "audio", "music", "mic", "camera", "play", "pause", "stop", "volume", "headphone")),
    Rule("communication", ("mail", "message", "phone", "send", "at-sign", "voicemail")),
    Rule("commerce_finance", ("banknote", "wallet", "credit-card", "receipt", "shopping", "cart", "coins", "badge-dollar", "badge-euro", "badge-pound", "badge-russian-ruble", "badge-yen")),
    Rule("time_calendar", ("clock", "calendar", "timer", "hourglass", "watch")),
    Rule("location_travel", ("map", "pin", "navigation", "compass", "earth", "globe", "plane", "train", "car", "bus", "ship")),
    Rule("nature_weather", ("sun", "moon", "cloud", "snow", "rain", "wind", "flower", "leaf", "tree", "flame", "droplet")),
    Rule("security", ("shield", "lock", "key", "fingerprint", "door-closed-locked", "earth-lock", "globe-lock")),
    Rule("development", ("code", "bug", "terminal", "braces", "binary", "bot", "cpu", "github", "git")),
    Rule("objects_misc", ()),
]


def download_repo_zip(path: Path) -> None:
    req = Request(REPO_ZIP_URL, headers={"User-Agent": "admin-ui-framework-icon-sync"})
    with urlopen(req, timeout=90) as response:
        path.write_bytes(response.read())


def classify_icon(icon_name: str) -> str:
    lower = icon_name.lower()
    for rule in RULES:
        if not rule.keywords:
            continue
        if any(keyword in lower for keyword in rule.keywords):
            return rule.category
    return "objects_misc"


def main() -> None:
    with TemporaryDirectory() as temp_dir_raw:
        temp_dir = Path(temp_dir_raw)
        zip_path = temp_dir / "lucide-main.zip"
        extract_dir = temp_dir / "extract"

        download_repo_zip(zip_path)
        with ZipFile(zip_path, "r") as archive:
            archive.extractall(extract_dir)

        icons_dir = extract_dir / "lucide-main" / "icons"
        icon_files = sorted(icons_dir.glob("*.svg"))
        icon_names = [file.stem for file in icon_files]

        if TARGET.exists():
            shutil.rmtree(TARGET)
        ALL_DIR.mkdir(parents=True, exist_ok=True)
        CATEGORIES_DIR.mkdir(parents=True, exist_ok=True)

        categories: dict[str, list[str]] = {}
        for icon_file in icon_files:
            icon_name = icon_file.stem
            shutil.copy2(icon_file, ALL_DIR / icon_file.name)

            category = classify_icon(icon_name)
            categories.setdefault(category, []).append(icon_name)

        for category, names in categories.items():
            category_dir = CATEGORIES_DIR / category
            category_dir.mkdir(parents=True, exist_ok=True)
            for icon_name in names:
                source = ALL_DIR / f"{icon_name}.svg"
                target = category_dir / f"{icon_name}.svg"
                shutil.copy2(source, target)

        manifest = {
            "source": "https://github.com/lucide-icons/lucide/tree/main/icons",
            "raw_base": "https://raw.githubusercontent.com/lucide-icons/lucide/main/icons",
            "pulled_at_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "total_icons": len(icon_names),
            "categories": {
                category: {
                    "count": len(sorted(names)),
                    "icons": sorted(names),
                }
                for category, names in sorted(categories.items(), key=lambda item: item[0])
            },
        }
        (TARGET / "full-icon-set.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

        readme = (
            "# Lucide Full Catalog\n\n"
            "This folder is generated by `scripts/build_lucide_full_catalog.py`.\n\n"
            "- `all/`: full upstream icon set\n"
            "- `categories/`: semantic buckets generated by keyword rules\n"
            "- `full-icon-set.json`: index + counts + category mapping\n"
        )
        (TARGET / "README.md").write_text(readme, encoding="utf-8")

        print(f"Downloaded icons: {len(icon_names)}")
        for category, names in sorted(categories.items(), key=lambda item: item[0]):
            print(f"{category}: {len(names)}")


if __name__ == "__main__":
    main()
