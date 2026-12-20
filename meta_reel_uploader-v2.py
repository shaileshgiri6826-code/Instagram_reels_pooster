import os
import time
import requests

META_GRAPH_VERSION = "v21.0"


def wait_for_container_ready(
    ig_user_id: str,
    access_token: str,
    container_id: str,
    max_wait_seconds: int = 180,
    poll_interval: int = 5,
) -> None:
    status_url = (
        f"https://graph.facebook.com/"
        f"{META_GRAPH_VERSION}/{container_id}"
    )
    deadline = time.time() + max_wait_seconds

    while time.time() < deadline:
        res = requests.get(
            status_url,
            params={
                "fields": "status_code,status",
                "access_token": access_token,
            },
            timeout=30,
        )
        res.raise_for_status()
        payload = res.json()
        code = payload.get("status_code")

        if code == "FINISHED":
            return
        if code == "ERROR":
            raise RuntimeError(
                f"Instagram container failed: {payload}"
            )

        time.sleep(poll_interval)

    raise TimeoutError(
        f"Container {container_id} did not finish within {max_wait_seconds}s"
    )


def publish_reel_from_source_url(
    ig_user_id: str,
    access_token: str,
    source_video_url: str,
    caption: str = "",
) -> dict:
    create_url = (
        f"https://graph.facebook.com/"
        f"{META_GRAPH_VERSION}/{ig_user_id}/media"
    )
    create_res = requests.post(
        create_url,
        data={
            "media_type": "REELS",
            "video_url": source_video_url,
            "caption": caption,
            "access_token": access_token,
        },
        timeout=60,
    )
    create_res.raise_for_status()
    container_id = create_res.json()["id"]

    wait_for_container_ready(ig_user_id, access_token, container_id)

    publish_url = (
        f"https://graph.facebook.com/"
        f"{META_GRAPH_VERSION}/{ig_user_id}/media_publish"
    )
    publish_res = requests.post(
        publish_url,
        data={
            "creation_id": container_id,
            "access_token": access_token,
        },
        timeout=60,
    )
    publish_res.raise_for_status()
    return publish_res.json()


def main() -> None:
    ig_user_id = os.getenv("IG_USER_ID", "").strip()
    access_token = os.getenv("META_ACCESS_TOKEN", "").strip()
    raw_links = os.getenv("VIDEO_URLS", "").strip()

    if not ig_user_id or not access_token:
        raise RuntimeError(
            "Missing IG_USER_ID or META_ACCESS_TOKEN environment variables."
        )

    video_links = [
        link.strip()
        for link in raw_links.split(",")
        if link.strip()
    ]
    if not video_links:
        raise RuntimeError(
            "Missing VIDEO_URLS environment variable (comma-separated public MP4 URLs)."
        )

    caption = os.getenv("REEL_CAPTION", "Auto posted Reel")

    for link in video_links:
        res = publish_reel_from_source_url(
            ig_user_id=ig_user_id,
            access_token=access_token,
            source_video_url=link,
            caption=caption,
        )
        print("Published:", res)


if __name__ == "__main__":
    main()
