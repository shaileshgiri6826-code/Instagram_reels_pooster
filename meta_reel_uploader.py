import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

GRAPH_VERSION = os.getenv("GRAPH_VERSION", "v21.0")
CAPTION = os.getenv("CAPTION", "")
SHARE_TO_FEED = os.getenv("SHARE_TO_FEED", "true").lower() in ("1", "true", "yes")


def parse_video_urls() -> list[str]:
    raw = os.getenv("VIDEO_URLS", "").strip()
    if not raw:
        return []
    try:
        data = json.loads(raw)
        if isinstance(data, list):
            return [str(u).strip() for u in data if str(u).strip()]
    except Exception:
        pass
    return [line.strip() for line in raw.replace(",", "\n").splitlines() if line.strip()]


def parse_accounts() -> list[dict]:
    single_uid = (os.getenv("IG_USER_ID") or os.getenv("IG_U") or "").strip()
    single_tok = (os.getenv("ACCESS_TOKEN") or os.getenv("META_ACCESS_TOKEN") or "").strip()
    if single_uid and single_tok:
        return [{"name": "request", "ig_user_id": single_uid, "access_token": single_tok}]

    raw_accounts = os.getenv("IG_ACCOUNTS", "").strip()
    accounts = []
    if raw_accounts:
        try:
            parsed = json.loads(raw_accounts)
            if isinstance(parsed, list):
                for item in parsed:
                    uid = str(item.get("ig_user_id") or item.get("user_id") or "").strip()
                    tok = str(item.get("access_token") or item.get("token") or "").strip()
                    if uid and tok:
                        accounts.append({
                            "name": item.get("name") or uid,
                            "ig_user_id": uid,
                            "access_token": tok,
                        })
        except Exception as e:
            print(f"[WARN] IG_ACCOUNTS parse error: {e}", file=sys.stderr)
    return accounts


def http_post_form(url: str, data: dict) -> dict:
    encoded = urllib.parse.urlencode(data).encode("utf-8")
    req = urllib.request.Request(url, data=encoded, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {e.code}: {body}") from e


def http_get_json(url: str) -> dict:
    req = urllib.request.Request(url, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {e.code}: {body}") from e


def wait_until_ready(creation_id: str, token: str, max_wait_sec: int = 240) -> None:
    deadline = time.time() + max_wait_sec
    status_url = (
        f"https://graph.facebook.com/{GRAPH_VERSION}/{creation_id}"
        f"?fields=status_code,status&access_token={urllib.parse.quote(token)}"
    )
    while time.time() < deadline:
        info = http_get_json(status_url)
        code = info.get("status_code")
        if code == "FINISHED":
            return
        if code == "ERROR":
            raise RuntimeError(f"Media processing failed: {info}")
        time.sleep(5)
    raise TimeoutError(f"Media container {creation_id} timed out")


def publish_reel(account: dict, video_url: str, caption: str) -> str:
    uid = account["ig_user_id"]
    token = account["access_token"]

    create_url = f"https://graph.facebook.com/{GRAPH_VERSION}/{uid}/media"
    created = http_post_form(
        create_url,
        {
            "media_type": "REELS",
            "video_url": video_url,
            "caption": caption,
            "share_to_feed": "true" if SHARE_TO_FEED else "false",
            "access_token": token,
        },
    )
    creation_id = created.get("id")
    if not creation_id:
        raise RuntimeError(f"No creation_id returned: {created}")

    wait_until_ready(creation_id, token)

    publish_url = f"https://graph.facebook.com/{GRAPH_VERSION}/{uid}/media_publish"
    published = http_post_form(
        publish_url,
        {
            "creation_id": creation_id,
            "access_token": token,
        },
    )
    return str(published.get("id", ""))


def main() -> int:
    urls = parse_video_urls()
    accounts = parse_accounts()

    if not urls:
        print("[SKIP] No VIDEO_URLS provided.")
        return 0

    if not accounts:
        print("[ERROR] No Instagram accounts configured.", file=sys.stderr)
        return 1

    failures = 0
    for acc in accounts:
        for url in urls:
            try:
                post_id = publish_reel(acc, url, CAPTION)
                print(f"[OK] account={acc['name']} url={url} post_id={post_id}")
            except Exception as e:
                failures += 1
                print(f"[FAIL] account={acc['name']} url={url} err={e}", file=sys.stderr)

    return 1 if failures and failures == len(accounts) * len(urls) else 0


if __name__ == "__main__":
    sys.exit(main())
