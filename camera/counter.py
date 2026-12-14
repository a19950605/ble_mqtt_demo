"""
Shop-LAN camera agent for a slow CPU (Atom):
  Open RTSP, run YOLOv8n ONNX once, close the stream, wait, repeat.
  No PyTorch. The previous YOLO+torch agent is camera/backup/counter_yolo.py.
"""

from __future__ import annotations

import os
import threading
import time
from collections import defaultdict
from urllib.parse import quote, urlsplit, urlunsplit

import cv2
import numpy as np
import requests
from dotenv import load_dotenv

from light_detect import OnnxPerson

load_dotenv(override=True)

BRIDGE = os.getenv("BRIDGE_URL", "http://127.0.0.1:8787").rstrip("/")
RTSP = os.getenv("RTSP_URL", "")
LINE_Y = float(os.getenv("LINE_Y", "0.55"))
ENTER_DIRECTION = os.getenv("ENTER_DIRECTION", "down").lower()
COUNT_MODE = os.getenv("COUNT_MODE", "appear").lower()
LOST_SEC = float(os.getenv("LOST_SEC", "3"))
FRAME_STRIDE = max(1, int(os.getenv("FRAME_STRIDE", "2")))
SHOW_PREVIEW = os.getenv("SHOW_PREVIEW", "0") == "1"
UPLOAD_FRAMES = os.getenv("UPLOAD_FRAMES", "0") == "1"
UPLOAD_MIN_INTERVAL = float(os.getenv("UPLOAD_MIN_INTERVAL", "1.0"))
UPLOAD_MAX_WIDTH = int(os.getenv("UPLOAD_MAX_WIDTH", "480"))
JPEG_QUALITY = int(os.getenv("JPEG_QUALITY", "35"))
UPLOAD_TIMEOUT = float(os.getenv("UPLOAD_TIMEOUT", "8"))
ENABLE_AGE_GENDER = os.getenv("ENABLE_AGE_GENDER", "0").strip().lower() in ("1", "true", "yes", "on")
# ONNX @320 often scores people ~0.22–0.35 — 0.45 was why [raw] stayed 0
SAMPLE_SEC = float(os.getenv("SAMPLE_SEC", "1.5"))
CONFIRM_SAMPLES = max(1, int(os.getenv("CONFIRM_SAMPLES", "1")))
DETECT_CONF = float(os.getenv("DETECT_CONF", "0.22"))

_upload_lock = threading.Lock()
_upload_busy = False
_last_upload_at = 0.0


def encode_rtsp(url: str) -> str:
    parts = urlsplit(url)
    if not parts.username:
        return url
    user = quote(parts.username, safe="")
    password = quote(parts.password or "", safe="")
    host = parts.hostname or ""
    port = f":{parts.port}" if parts.port else ""
    netloc = f"{user}:{password}@{host}{port}"
    return urlunsplit((parts.scheme, netloc, parts.path, parts.query, parts.fragment))


def post_event(direction: str, gender: str | None = None, age_bucket: str | None = None) -> None:
    body: dict = {"direction": direction}
    if gender:
        body["gender"] = gender
    if age_bucket:
        body["ageBucket"] = age_bucket
    try:
        requests.post(f"{BRIDGE}/api/camera/event", json=body, timeout=2)
        extra = f" {gender or ''} {age_bucket or ''}".rstrip()
        print(f"[event] {direction}{extra}")
    except Exception as e:
        print(f"[event] failed: {e}")


def heartbeat(people: int = 0) -> None:
    try:
        requests.post(
            f"{BRIDGE}/api/camera/heartbeat",
            json={"people": people},
            timeout=2,
        )
    except Exception:
        pass


def _upload_worker(jpeg: bytes, people: int, enters: int, exits: int) -> None:
    global _upload_busy
    try:
        r = requests.post(
            f"{BRIDGE}/api/camera/frame",
            data=jpeg,
            headers={
                "Content-Type": "image/jpeg",
                "X-People-Count": str(people),
                "X-Enter-Count": str(enters),
                "X-Exit-Count": str(exits),
            },
            timeout=UPLOAD_TIMEOUT,
        )
        if r.status_code >= 400:
            print(f"[frame] upload HTTP {r.status_code}")
    except Exception as e:
        print(f"[frame] upload failed: {e}")
    finally:
        with _upload_lock:
            _upload_busy = False


def queue_upload(frame_bgr, people: int, enters: int, exits: int) -> None:
    if not UPLOAD_FRAMES:
        return
    global _upload_busy, _last_upload_at
    now = time.time()
    if now - _last_upload_at < UPLOAD_MIN_INTERVAL:
        return
    with _upload_lock:
        if _upload_busy:
            return
        _upload_busy = True
        _last_upload_at = now

    h, w = frame_bgr.shape[:2]
    if w > UPLOAD_MAX_WIDTH:
        scale = UPLOAD_MAX_WIDTH / float(w)
        frame_bgr = cv2.resize(
            frame_bgr, (UPLOAD_MAX_WIDTH, max(1, int(h * scale))), interpolation=cv2.INTER_AREA
        )
    ok_jpg, buf = cv2.imencode(".jpg", frame_bgr, [int(cv2.IMWRITE_JPEG_QUALITY), JPEG_QUALITY])
    if not ok_jpg:
        with _upload_lock:
            _upload_busy = False
        return
    threading.Thread(
        target=_upload_worker,
        args=(buf.tobytes(), people, enters, exits),
        daemon=True,
    ).start()


def draw_overlay(frame, boxes_xyxy, labels, line_y_frac, enters, exits, people, mode, enter_dir):
    h, w = frame.shape[:2]
    if mode == "line":
        line_px = int(h * line_y_frac)
        band = 18
        cv2.rectangle(frame, (0, max(0, line_px - band)), (w, min(h, line_px + band)), (0, 220, 255), 2)
        cv2.line(frame, (0, line_px), (w, line_px), (0, 180, 255), 2)

    for (x1, y1, x2, y2), label in zip(boxes_xyxy, labels):
        x1, y1, x2, y2 = map(int, (x1, y1, x2, y2))
        cv2.rectangle(frame, (x1, y1), (x2, y2), (0, 220, 0), 2)
        (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.5, 1)
        cv2.rectangle(frame, (x1, max(0, y1 - th - 6)), (x1 + tw + 6, y1), (0, 0, 220), -1)
        cv2.putText(frame, label, (x1 + 3, y1 - 4), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1)

    panel = np.zeros((110, 320, 3), dtype=np.uint8)
    panel[:] = (40, 40, 40)
    mode_txt = "appear" if mode == "appear" else f"line/{enter_dir}"
    lines = [
        f"Camera · {mode_txt} · upload={'on' if UPLOAD_FRAMES else 'off'}",
        f"People in view: {people}",
        f"Enter today: {enters}",
        f"Exit today: {exits}",
        "Age/sex = estimate only",
    ]
    for i, t in enumerate(lines):
        cv2.putText(panel, t, (10, 22 + i * 18), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (240, 240, 240), 1)
    frame[10 : 10 + panel.shape[0], 10 : 10 + panel.shape[1]] = panel
    return frame


def fetch_camera_settings() -> None:
    """Website settings: sample interval and age/gender only."""
    global SAMPLE_SEC, ENABLE_AGE_GENDER
    try:
        r = requests.get(f"{BRIDGE}/api/camera/settings", timeout=3)
        if r.status_code != 200:
            return
        s = r.json().get("settings") or {}
        if "sampleIntervalSec" in s:
            SAMPLE_SEC = max(1.0, float(s.get("sampleIntervalSec") or SAMPLE_SEC))
        if "enableAgeGender" in s:
            ENABLE_AGE_GENDER = bool(s.get("enableAgeGender"))
    except Exception as e:
        print(f"[settings] {e}")


def grab_frame(url: str):
    """Open the stream, take one fresh frame, close it. Avoids a backed-up decoder."""
    cap = cv2.VideoCapture(url, cv2.CAP_FFMPEG)
    try:
        cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
    except Exception:
        pass
    if not cap.isOpened():
        cap.release()
        return None
    frame = None
    for _ in range(2):
        ok, got = cap.read()
        if ok and got is not None:
            frame = got
    cap.release()
    return frame


def main() -> None:
    global LINE_Y, ENTER_DIRECTION, COUNT_MODE, ENABLE_AGE_GENDER, SAMPLE_SEC

    if not RTSP:
        raise SystemExit("Set RTSP_URL in camera/.env — or run: python find_camera.py")

    url = encode_rtsp(RTSP)
    print("=== Camera agent (shop LAN) ===")
    print(f"Bridge: {BRIDGE}")
    print(f"COUNT_MODE={COUNT_MODE}  UPLOAD_FRAMES={UPLOAD_FRAMES}  PREVIEW={SHOW_PREVIEW}")
    print(f"AGE_GENDER={ENABLE_AGE_GENDER} (from .env {os.getenv('ENABLE_AGE_GENDER')!r})")
    print(f"detector=onnx sample={SAMPLE_SEC}s confirm={CONFIRM_SAMPLES}")

    age_mod = None
    if ENABLE_AGE_GENDER:
        from age_gender import ensure_loaded, estimate_from_person_box

        if ensure_loaded():
            age_mod = estimate_from_person_box
        else:
            print("[warn] age/gender disabled (model load failed)")

    detector = OnnxPerson()
    enters = 0
    exits = 0
    people_now = 0
    pending_n = None
    pending_hits = 0
    last_settings = 0.0

    while True:
        now = time.time()
        if now - last_settings > 15:
            last_settings = now
            prev_age = ENABLE_AGE_GENDER
            fetch_camera_settings()
            if ENABLE_AGE_GENDER and not prev_age:
                from age_gender import ensure_loaded, estimate_from_person_box

                age_mod = estimate_from_person_box if ensure_loaded() else None
                print(f"[settings] age={ENABLE_AGE_GENDER} sample={SAMPLE_SEC}s")
            elif not ENABLE_AGE_GENDER and prev_age:
                age_mod = None
                print("[settings] age=False")

        t0 = time.time()
        frame = grab_frame(url)
        if frame is None:
            print("[rtsp] no frame, skip")
            time.sleep(1)
            continue

        found, max_score = detector.detect(frame, conf=DETECT_CONF)
        raw_n = len(found)
        dt = time.time() - t0
        where = " ".join(f"{s:.2f}@({x1:.0f},{y1:.0f})" for x1, y1, _x2, _y2, s in found)
        print(f"[raw] {raw_n} in {dt:.1f}s (max={max_score:.2f}) {where}")

        # 畫面人數 = what this frame sees (multi-person = multiple body boxes)
        if raw_n != people_now:
            if pending_n != raw_n:
                pending_n = raw_n
                pending_hits = 1
            else:
                pending_hits += 1
            if pending_hits >= CONFIRM_SAMPLES:
                delta = raw_n - people_now
                if delta > 0:
                    gender = age_bucket = None
                    if age_mod and found:
                        est = age_mod(frame, found[0][:4])
                        if est:
                            gender, age_bucket = est["gender"], est["age_bucket"]
                        else:
                            print("[age] skip — no clear face / low conf")
                    for _ in range(delta):
                        enters += 1
                        post_event("in", gender, age_bucket)
                elif delta < 0:
                    for _ in range(-delta):
                        exits += 1
                        post_event("out")
                people_now = raw_n
                pending_hits = 0
                pending_n = None
                print(f"[people] {people_now}")
        else:
            pending_hits = 0
            pending_n = None

        # Push live frame count so web 畫面人數 is not stuck at 0 while waiting
        heartbeat(raw_n if pending_hits == 0 else max(people_now, raw_n))
        time.sleep(SAMPLE_SEC)


if __name__ == "__main__":
    main()
