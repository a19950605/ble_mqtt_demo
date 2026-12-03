"""
Shop-LAN camera agent:
  Tapo RTSP → YOLOv8 person boxes → count enter/exit → push JPEG + events to bridge.

COUNT_MODE=appear (default, demo-friendly):
  入店 = new person track appears in frame
  離店 = that track gone for LOST_SEC seconds

COUNT_MODE=line (shop door):
  入店/離店 = feet cross the yellow line
"""

from __future__ import annotations

import os
import time
from collections import defaultdict
from urllib.parse import quote, urlsplit, urlunsplit

import cv2
import numpy as np
import requests
from dotenv import load_dotenv
from ultralytics import YOLO

load_dotenv()

BRIDGE = os.getenv("BRIDGE_URL", "http://127.0.0.1:8787").rstrip("/")
RTSP = os.getenv("RTSP_URL", "")
LINE_Y = float(os.getenv("LINE_Y", "0.55"))
ENTER_DIRECTION = os.getenv("ENTER_DIRECTION", "down").lower()
COUNT_MODE = os.getenv("COUNT_MODE", "appear").lower()  # appear | line
LOST_SEC = float(os.getenv("LOST_SEC", "3"))
FRAME_STRIDE = max(1, int(os.getenv("FRAME_STRIDE", "2")))
SHOW_PREVIEW = os.getenv("SHOW_PREVIEW", "1") == "1"
UPLOAD_EVERY_N = max(1, int(os.getenv("UPLOAD_EVERY_N", "2")))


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


def post_event(direction: str) -> None:
    try:
        requests.post(f"{BRIDGE}/api/camera/event", json={"direction": direction}, timeout=2)
        print(f"[event] {direction}")
    except Exception as e:
        print(f"[event] failed: {e}")


def heartbeat() -> None:
    try:
        requests.post(f"{BRIDGE}/api/camera/heartbeat", json={}, timeout=2)
    except Exception:
        pass


def upload_frame(jpeg: bytes, people: int, enters: int, exits: int) -> None:
    try:
        requests.post(
            f"{BRIDGE}/api/camera/frame",
            data=jpeg,
            headers={
                "Content-Type": "image/jpeg",
                "X-People-Count": str(people),
                "X-Enter-Count": str(enters),
                "X-Exit-Count": str(exits),
            },
            timeout=3,
        )
    except Exception as e:
        print(f"[frame] upload failed: {e}")


def draw_overlay(frame, boxes_xyxy, line_y_frac, enters, exits, people, mode, enter_dir):
    h, w = frame.shape[:2]

    if mode == "line":
        line_px = int(h * line_y_frac)
        band = 18
        cv2.rectangle(frame, (0, max(0, line_px - band)), (w, min(h, line_px + band)), (0, 220, 255), 2)
        cv2.line(frame, (0, line_px), (w, line_px), (0, 180, 255), 2)

    for x1, y1, x2, y2 in boxes_xyxy:
        x1, y1, x2, y2 = map(int, (x1, y1, x2, y2))
        cv2.rectangle(frame, (x1, y1), (x2, y2), (0, 220, 0), 2)
        label = "Person"
        (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.5, 1)
        cv2.rectangle(frame, (x1, max(0, y1 - th - 6)), (x1 + tw + 6, y1), (0, 0, 220), -1)
        cv2.putText(frame, label, (x1 + 3, y1 - 4), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1)

    panel = np.zeros((110, 300, 3), dtype=np.uint8)
    panel[:] = (40, 40, 40)
    mode_txt = "appear=enter/leave view" if mode == "appear" else f"line enter={enter_dir}"
    lines = [
        f"Camera 01 · {mode_txt}",
        f"People in view: {people}",
        f"Enter today: {enters}",
        f"Exit today: {exits}",
        "Green box = person",
    ]
    for i, t in enumerate(lines):
        cv2.putText(panel, t, (10, 22 + i * 18), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (240, 240, 240), 1)
    frame[10 : 10 + panel.shape[0], 10 : 10 + panel.shape[1]] = panel
    return frame


def main() -> None:
    global LINE_Y, ENTER_DIRECTION, COUNT_MODE

    if not RTSP:
        raise SystemExit("Set RTSP_URL in camera/.env")

    url = encode_rtsp(RTSP)
    print("=== Camera agent (shop LAN) ===")
    print(f"Bridge: {BRIDGE}")
    print(f"COUNT_MODE={COUNT_MODE}  (appear: enter when person shows up / exit when gone)")
    if COUNT_MODE == "line":
        print(f"Line y={LINE_Y:.2f} enter={ENTER_DIRECTION}")

    model = YOLO("yolov8n.pt")
    cap = cv2.VideoCapture(url, cv2.CAP_FFMPEG)
    if not cap.isOpened():
        raise SystemExit("Cannot open RTSP. Check IP/user/pass and RTSP enabled.")

    last_y: dict[int, float] = {}
    cool_until: dict[int, float] = defaultdict(float)
    seen_tracks: set[int] = set()
    last_seen: dict[int, float] = {}
    frame_i = 0
    upload_i = 0
    last_hb = 0.0
    enters = 0
    exits = 0

    while True:
        ok, frame = cap.read()
        if not ok or frame is None:
            print("[rtsp] read failed, reconnecting…")
            time.sleep(1)
            cap.release()
            cap = cv2.VideoCapture(url, cv2.CAP_FFMPEG)
            continue

        frame_i += 1
        now = time.time()
        if now - last_hb > 8:
            heartbeat()
            last_hb = now

        if frame_i % FRAME_STRIDE != 0:
            continue

        h = frame.shape[0]
        line_px = h * LINE_Y
        people_boxes = []
        live_ids: set[int] = set()
        margin = max(12.0, h * 0.03)

        results = model.track(frame, persist=True, classes=[0], conf=0.45, verbose=False)
        boxes = results[0].boxes
        if boxes is not None and len(boxes):
            xyxy = boxes.xyxy.cpu().numpy()
            has_ids = boxes.id is not None
            ids = boxes.id.cpu().numpy().astype(int) if has_ids else None
            for i, box in enumerate(xyxy):
                x1, y1, x2, y2 = box
                people_boxes.append((x1, y1, x2, y2))
                if not has_ids:
                    continue
                tid = int(ids[i])
                live_ids.add(tid)
                last_seen[tid] = now

                if COUNT_MODE == "appear":
                    if tid not in seen_tracks:
                        seen_tracks.add(tid)
                        enters += 1
                        post_event("in")
                else:
                    fy = float(y2)
                    prev = last_y.get(tid)
                    last_y[tid] = fy
                    if prev is None or now < cool_until[tid]:
                        continue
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
                        if direction == "in":
                            enters += 1
                        else:
                            exits += 1
                        post_event(direction)

        if COUNT_MODE == "appear":
            gone = [tid for tid, t in list(last_seen.items()) if tid in seen_tracks and now - t >= LOST_SEC]
            for tid in gone:
                seen_tracks.discard(tid)
                last_seen.pop(tid, None)
                exits += 1
                post_event("out")

        annotated = draw_overlay(
            frame.copy(),
            people_boxes,
            LINE_Y,
            enters,
            exits,
            len(people_boxes),
            COUNT_MODE,
            ENTER_DIRECTION,
        )

        upload_i += 1
        if upload_i % UPLOAD_EVERY_N == 0:
            ok_jpg, buf = cv2.imencode(".jpg", annotated, [int(cv2.IMWRITE_JPEG_QUALITY), 70])
            if ok_jpg:
                upload_frame(buf.tobytes(), len(people_boxes), enters, exits)

        if SHOW_PREVIEW:
            cv2.imshow("Tapo counter → web", annotated)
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
