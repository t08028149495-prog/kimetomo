"""Generate private thumbnails for the avatars currently referenced by profiles."""
import io
import os
from urllib.parse import quote

import requests
from PIL import Image, ImageOps

BASE = os.environ["SUPABASE_URL"].rstrip("/")
KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
BUCKET = "kimetomo-profile-avatars"
PAGE_SIZE = 100


def active_paths(session):
    offset = 0
    while True:
        response = session.get(
            f"{BASE}/rest/v1/kimetomo_user_profiles",
            params={
                "select": "avatar_path",
                "avatar_path": "not.is.null",
                "order": "user_id",
                "limit": PAGE_SIZE,
                "offset": offset,
            },
            timeout=30,
        )
        response.raise_for_status()
        rows = response.json()
        yield from (row["avatar_path"] for row in rows if row["avatar_path"])
        if len(rows) < PAGE_SIZE:
            return
        offset += len(rows)


def existing_thumbnails(session):
    """List object keys once instead of downloading every existing thumbnail."""
    keys = set()
    options = {"limit": 1000, "with_delimiter": False}
    while True:
        response = session.post(
            f"{BASE}/storage/v1/object/list-v2/{BUCKET}", json=options, timeout=30,
        )
        response.raise_for_status()
        page = response.json()
        for item in page["objects"]:
            key = item.get("key") or item["name"]
            if key.endswith(".small.webp"):
                keys.add(key)
        if not page.get("hasNext"):
            return keys
        cursor = page["nextCursor"]
        if not cursor or cursor == options.get("cursor"):
            raise ValueError("Invalid storage cursor")
        options["cursor"] = cursor


def thumbnail(content):
    with Image.open(io.BytesIO(content)) as image:
        picture = ImageOps.exif_transpose(image).convert("RGB")
        picture.thumbnail((96, 96), Image.Resampling.LANCZOS)
        output = io.BytesIO()
        picture.save(output, format="WEBP", quality=75)
        return output.getvalue()


def object_missing(response):
    if response.status_code == 404:
        return True
    return response.status_code == 400 and str(response.json().get("statusCode")) == "404"


def ensure_thumbnail(session, path, existing):
    if existing is not None and f"{path}.small.webp" in existing:
        return "present"
    object_path = quote(path, safe="/")
    objects = f"{BASE}/storage/v1/object"
    source = f"{objects}/authenticated/{BUCKET}/{object_path}"
    variant = f"{source}.small.webp"
    if existing is None:
        check = session.get(variant, timeout=30)
        if check.ok:
            return "present"
        if not object_missing(check):
            check.raise_for_status()
    original = session.get(source, timeout=30)
    if object_missing(original):
        return "missing"
    original.raise_for_status()
    content = thumbnail(original.content)
    if len(content) >= len(original.content):
        return "small"
    upload = session.post(
        f"{objects}/{BUCKET}/{object_path}.small.webp",
        data=content,
        headers={"Content-Type": "image/webp", "Cache-Control": "max-age=0", "x-upsert": "false"},
        timeout=30,
    )
    if upload.status_code == 409:
        return "present"
    upload.raise_for_status()
    return "created"


def main():
    totals = dict.fromkeys(("created", "present", "small", "missing", "failed"), 0)
    with requests.Session() as session:
        session.headers.update({"apikey": KEY, "Authorization": f"Bearer {KEY}"})
        try:
            existing = existing_thumbnails(session)
        except (KeyError, ValueError, TypeError, requests.RequestException):
            print("Storage listing unavailable, checking thumbnails individually")
            existing = None
        for path in set(active_paths(session)):
            try:
                totals[ensure_thumbnail(session, path, existing)] += 1
            except (OSError, ValueError, requests.RequestException):
                totals["failed"] += 1
    for result, count in totals.items():
        print(f"{result}: {count}")
    if totals["failed"]:
        raise SystemExit("Some thumbnails could not be created; rerun the workflow to retry.")


if __name__ == "__main__":
    main()
