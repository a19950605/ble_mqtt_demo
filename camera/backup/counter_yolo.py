"""
Shop-LAN camera agent:
  Tapo RTSP → YOLOv8 person detect → enter/exit (+ optional age/gender) → bridge.

Live JPEG upload is OFF by default (UPLOAD_FRAMES=0) to reduce AWS load.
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
from ultralytics import YOLO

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


def main() -> None:
    global LINE_Y, ENTER_DIRECTION, COUNT_MODE

    if not RTSP:
        raise SystemExit("Set RTSP_URL in camera/.env — or run: python find_camera.py")

    url = encode_rtsp(RTSP)
    print("=== Camera agent (shop LAN) ===")
    print(f"Bridge: {BRIDGE}")
    print(f"COUNT_MODE={COUNT_MODE}  UPLOAD_FRAMES={UPLOAD_FRAMES}  PREVIEW={SHOW_PREVIEW}")
    print(f"AGE_GENDER={ENABLE_AGE_GENDER} (from .env {os.getenv('ENABLE_AGE_GENDER')!r})")

    age_mod = None
    if ENABLE_AGE_GENDER:
        from age_gender import ensure_loaded, estimate_from_person_box

        if ensure_loaded():
            age_mod = estimate_from_person_box
        else:
            print("[warn] age/gender disabled (model load failed)")

    model = YOLO("yolov8n.pt")
    cap = cv2.VideoCapture(url, cv2.CAP_FFMPEG)
    try:
        cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
    except Exception:
        pass
    if not cap.isOpened():
        raise SystemExit(
            "Cannot open RTSP. Run: python find_camera.py  then update camera/.env RTSP_URL"
        )

    last_y: dict[int, float] = {}
    cool_until: dict[int, float] = defaultdict(float)
    seen_tracks: set[int] = set()
    pending_hits: dict[int, int] = defaultdict(int)
    last_seen: dict[int, float] = {}
    track_demo: dict[int, dict] = {}
    frame_i = 0
    last_hb = 0.0
    enters = 0
    exits = 0
    people_now = 0

    while True:
        ok, frame = cap.read()
        if not ok or frame is None:
            print("[rtsp] read failed, reconnecting…")
            time.sleep(1)
            cap.release()
            cap = cv2.VideoCapture(url, cv2.CAP_FFMPEG)
            try:
                cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
            except Exception:
                pass
            continue

        frame_i += 1
        now = time.time()
        if now - last_hb > 1:
            heartbeat(people_now)
            last_hb = now

        if frame_i % FRAME_STRIDE != 0:
            continue

        h = frame.shape[0]
        line_px = h * LINE_Y
        people_boxes = []
        box_labels = []
        margin = max(12.0, h * 0.03)

        results = model.track(
            frame, persist=True, classes=[0], conf=0.5, imgsz=480, verbose=False
        )
        boxes = results[0].boxes
        if boxes is not None and len(boxes):
            xyxy = boxes.xyxy.cpu().numpy()
            has_ids = boxes.id is not None
            ids = boxes.id.cpu().numpy().astype(int) if has_ids else None
            for i, box in enumerate(xyxy):
                x1, y1, x2, y2 = box
                if float(y2 - y1) < h * 0.12:
                    continue
                people_boxes.append((x1, y1, x2, y2))
                label = "Person"
                tid = int(ids[i]) if has_ids else None
                if tid is not None:
                    last_seen[tid] = now
                    demo = track_demo.get(tid)
                    if demo:
                        label = f"{demo.get('gender', '?')} {demo.get('age_bucket', '')}".strip()

                if tid is None:
                    box_labels.append(label)
                    continue

                if COUNT_MODE == "appear":
                    if tid not in seen_tracks:
                        pending_hits[tid] += 1
                        if pending_hits[tid] >= 3:
                            seen_tracks.add(tid)
                            pending_hits.pop(tid, None)
                            enters += 1
                            gender = age_bucket = None
                            if age_mod:
                                est = age_mod(frame, (x1, y1, x2, y2))
                                if est:
                                    gender, age_bucket = est["gender"], est["age_bucket"]
                                    track_demo[tid] = est
                                    label = f"{gender} {age_bucket}"
                            post_event("in", gender, age_bucket)
                else:
                    fy = float(y2)
                    prev = last_y.get(tid)
                    last_y[tid] = fy
                    if prev is not None and now >= cool_until[tid]:
                        crossed_down = prev < line_px - margin and fy > line_px + margin
                        crossed_up = prev > line_px + margin and fy < line_px - margin
                        direction = None
                        if ENTER_DIRECTION == "down":
                            if crossed_down:
                                direction = "in"
                            elif crossed_up:
                                direction = "out"
                        else:
                            if crossed_up:
                                direction = "in"
                            elif crossed_down:
                                direction = "out"
                        if direction:
                            cool_until[tid] = now + 5.0
                            gender = age_bucket = None
                            if direction == "in":
                                enters += 1
                                if age_mod:
                                    est = age_mod(frame, (x1, y1, x2, y2))
                                    if est:
                                        gender, age_bucket = est["gender"], est["age_bucket"]
                                        track_demo[tid] = est
                                        label = f"{gender} {age_bucket}"
                            else:
                                exits += 1
                            post_event(direction, gender, age_bucket)

                box_labels.append(label)

        prev_people = people_now
        people_now = len(people_boxes)
        if people_now != prev_people:
            print(f"[people] {people_now}")

        if COUNT_MODE == "appear":
            gone = [tid for tid, t in list(last_seen.items()) if now - t >= LOST_SEC]
            for tid in gone:
                last_seen.pop(tid, None)
                pending_hits.pop(tid, None)
                track_demo.pop(tid, None)
                if tid in seen_tracks:
                    seen_tracks.discard(tid)
                    exits += 1
                    post_event("out")

        if UPLOAD_FRAMES or SHOW_PREVIEW:
            annotated = draw_overlay(
                frame.copy(),
                people_boxes,
                box_labels or ["Person"] * len(people_boxes),
                LINE_Y,
                enters,
                exits,
                people_now,
                COUNT_MODE,
                ENTER_DIRECTION,
            )
            queue_upload(annotated, people_now, enters, exits)
            if SHOW_PREVIEW:
                cv2.imshow("Tapo counter", annotated)
                key = cv2.waitKey(1) & 0xFF
                if key == ord("q"):
                    break
                if key == ord("m"):
                    COUNT_MODE = "line" if COUNT_MODE == "appear" else "appear"
                    print(f"[cfg] COUNT_MODE={COUNT_MODE}")
                if key == ord("i"):
                    ENTER_DIRECTION = "up" if ENTER_DIRECTION == "down" else "down"
                    print(f"[cfg] ENTER_DIRECTION={ENTER_DIRECTION}")
                if key in (ord("+"), ord("=")):
                    LINE_Y = min(0.95, LINE_Y + 0.02)
                if key == ord("-"):
                    LINE_Y = max(0.05, LINE_Y - 0.02)

    cap.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
