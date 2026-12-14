"""YOLOv8n person detector via OpenCV DNN. No PyTorch at runtime."""

from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent
MODEL_PATH = ROOT / "yolov8n.onnx"
IMGSZ = 320


def _letterbox(frame, size: int = IMGSZ):
    h, w = frame.shape[:2]
    scale = min(size / h, size / w)
    nw, nh = int(round(w * scale)), int(round(h * scale))
    resized = cv2.resize(frame, (nw, nh))
    canvas = np.full((size, size, 3), 114, dtype=np.uint8)
    left = (size - nw) // 2
    top = (size - nh) // 2
    canvas[top : top + nh, left : left + nw] = resized
    return canvas, scale, left, top


def _iou(a, b) -> float:
    ax1, ay1, ax2, ay2 = a
    bx1, by1, bx2, by2 = b
    ix1, iy1 = max(ax1, bx1), max(ay1, by1)
    ix2, iy2 = min(ax2, bx2), min(ay2, by2)
    inter = max(0.0, ix2 - ix1) * max(0.0, iy2 - iy1)
    if inter <= 0:
        return 0.0
    area_a = max(0.0, ax2 - ax1) * max(0.0, ay2 - ay1)
    area_b = max(0.0, bx2 - bx1) * max(0.0, by2 - by1)
    return inter / (area_a + area_b - inter + 1e-6)


def _same_person(a, b) -> bool:
    """True when two boxes are the same body, including a torso inside a full-body box."""
    if _iou(a, b) >= 0.35:
        return True
    ax1, ay1, ax2, ay2 = a
    bx1, by1, bx2, by2 = b
    ix1, iy1 = max(ax1, bx1), max(ay1, by1)
    ix2, iy2 = min(ax2, bx2), min(ay2, by2)
    inter = max(0.0, ix2 - ix1) * max(0.0, iy2 - iy1)
    if inter <= 0:
        return False
    area_a = max(0.0, ax2 - ax1) * max(0.0, ay2 - ay1)
    area_b = max(0.0, bx2 - bx1) * max(0.0, by2 - by1)
    return inter / (min(area_a, area_b) + 1e-6) >= 0.60


class OnnxPerson:
    def __init__(self, path: Path = MODEL_PATH):
        if not path.exists():
            raise SystemExit(f"Missing {path.name} — copy it next to counter.py")
        self.net = cv2.dnn.readNetFromONNX(str(path))
        self.net.setPreferableBackend(cv2.dnn.DNN_BACKEND_OPENCV)
        self.net.setPreferableTarget(cv2.dnn.DNN_TARGET_CPU)

    def detect(self, frame, conf: float = 0.22, min_h_frac: float = 0.08):
        """Return (boxes, max_person_score). boxes = (x1,y1,x2,y2,score)."""
        h, w = frame.shape[:2]
        canvas, scale, left, top = _letterbox(frame)
        blob = cv2.dnn.blobFromImage(canvas, 1 / 255.0, (IMGSZ, IMGSZ), swapRB=True, crop=False)
        self.net.setInput(blob)
        out = np.squeeze(self.net.forward())
        if out.ndim != 2:
            return [], 0.0
        if out.shape[0] < out.shape[1]:
            out = out.T

        max_score = float(out[:, 4].max()) if len(out) else 0.0
        boxes = []
        scores = []
        min_h = h * min_h_frac
        for row in out:
            cls = row[4:]
            score = float(cls[0])  # class 0 = person
            other = float(cls[1:].max()) if cls.size > 1 else 0.0
            if score < conf:
                continue
            # A chair or desk often scores as a weak person and as furniture.
            # A real person box is almost only class 0.
            if other >= 0.08 and score < other + 0.20:
                continue
            cx, cy, bw, bh = (float(v) for v in row[:4])
            x1 = (cx - bw / 2 - left) / scale
            y1 = (cy - bh / 2 - top) / scale
            x2 = (cx + bw / 2 - left) / scale
            y2 = (cy + bh / 2 - top) / scale
            x1, y1 = max(0.0, x1), max(0.0, y1)
            x2, y2 = min(float(w - 1), x2), min(float(h - 1), y2)
            box_w, box_h = x2 - x1, y2 - y1
            if box_h < min_h or box_w <= 0:
                continue
            # Bags and bottles along the desk are short, low, and weak.
            if score < 0.40 and y1 > h * 0.62 and box_w < w * 0.18:
                continue
            # A narrow strip cut off by the frame edge is a bezel, doorway, or hanging coat.
            # A real person pressed against the edge scores higher.
            touches_edge = x1 <= 2.0 or x2 >= w - 3.0
            if touches_edge and box_w < w * 0.24 and score < 0.70:
                continue
            boxes.append((x1, y1, x2, y2))
            scores.append(score)

        keep = []
        order = np.argsort(scores)[::-1]
        used = np.zeros(len(order), dtype=bool)
        for i, idx in enumerate(order):
            if used[i]:
                continue
            keep.append(boxes[idx] + (scores[idx],))
            for j in range(i + 1, len(order)):
                if used[j]:
                    continue
                if _same_person(boxes[idx], boxes[order[j]]):
                    used[j] = True
        return keep, max_score
