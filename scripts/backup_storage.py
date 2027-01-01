import hashlib
import json
import os
import pathlib
import tarfile
from contextlib import ExitStack
from urllib.parse import quote

import requests

url = os.environ["SUPABASE_URL"].rstrip("/")
key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
root = pathlib.Path("backup/storage")
root.mkdir(parents=True, exist_ok=True)

session = requests.Session()
session.headers.update({
    "apikey": key,
    "Authorization": f"Bearer {key}",
})

def request(method, path, **kwargs):
    response = session.request(
        method, f"{url}/storage/v1{path}",
        timeout=120, **kwargs
    )
    response.raise_for_status()
    return response

buckets = request("GET", "/bucket").json()
manifest = []
count = 0
reused = 0


def previous_storage(stack):
    """Read only the manifest and regular files from the previous full backup."""
    if not os.getenv("RUNNER_TEMP"):
        return None, {}
    archive = pathlib.Path(os.environ["RUNNER_TEMP"]) / "previous-storage.tar"
    if not archive.is_file():
        return None, {}
    try:
        previous = stack.enter_context(tarfile.open(archive, "r:"))
        member = previous.getmember("backup/storage/manifest.json")
        if not member.isfile():
            raise ValueError("Invalid manifest")
        with previous.extractfile(member) as stream:
            rows = json.load(stream)
        return previous, {(row["bucket"], row["path"]): row for row in rows}
    except (OSError, ValueError, TypeError, KeyError, EOFError, tarfile.TarError):
        print("Previous backup unavailable, downloading all objects")
        return None, {}


def reuse_file(destination, bucket, path, version):
    if not version:
        return False
    old = previous_rows.get((bucket, path))
    if not old or old.get("version") != version or not old.get("sha256"):
        return False
    try:
        member = archive.getmember(f"backup/storage/{bucket}/{path}")
        if not member.isfile() or member.size != version["size"]:
            return False
        with archive.extractfile(member) as source, destination.open("wb") as output:
            for chunk in iter(lambda: source.read(1024 * 1024), b""):
                output.write(chunk)
        return file_digest(destination) == old["sha256"]
    except (OSError, KeyError, EOFError, tarfile.TarError):
        return False


def file_digest(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def walk(bucket, prefix=""):
    global count, reused
    offset = 0

    while True:
        items = request(
            "POST",
            f"/object/list/{quote(bucket, safe='')}",
            json={
                "prefix": prefix,
                "limit": 100,
                "offset": offset,
                "sortBy": {
                    "column": "name",
                    "order": "asc"
                }
            }
        ).json()

        if not isinstance(items, list):
            raise RuntimeError("Unexpected Storage response")

        for item in items:
            name = item["name"]
            path = f"{prefix}/{name}" if prefix else name

            if item.get("id") is None:
                walk(bucket, path)
                continue

            destination = root / bucket / path
            destination.parent.mkdir(
                parents=True, exist_ok=True
            )

            encoded_bucket = quote(bucket, safe="")
            encoded_path = quote(path, safe="/")

            metadata = item.get("metadata") or {}
            version = None
            if metadata.get("eTag") and item.get("updated_at") and isinstance(metadata.get("size"), int):
                version = {
                    "id": item["id"], "updated_at": item["updated_at"],
                    "etag": metadata["eTag"], "size": metadata["size"]
                }
            if reuse_file(destination, bucket, path, version):
                reused += 1
            else:
                with request(
                    "GET",
                    f"/object/authenticated/{encoded_bucket}/{encoded_path}",
                    stream=True
                ) as response:
                    with destination.open("wb") as f:
                        for chunk in response.iter_content(chunk_size=1024 * 1024):
                            if chunk:
                                f.write(chunk)
                if version and (destination.stat().st_size != version["size"] or
                                response.headers.get("ETag") != version["etag"]):
                    version = None

            manifest.append({
                "bucket": bucket,
                "path": path,
                "size": destination.stat().st_size,
                "version": version,
                "sha256": file_digest(destination)
            })
            count += 1

        if len(items) < 100:
            break
        offset += len(items)

with ExitStack() as stack:
    archive, previous_rows = previous_storage(stack)
    for bucket in buckets:
        walk(bucket["id"])

(root / "manifest.json").write_text(
    json.dumps(
        manifest,
        ensure_ascii=False,
        indent=2
    ),
    encoding="utf-8"
)

print(f"Storage backup completed: {count} objects, {reused} reused")
