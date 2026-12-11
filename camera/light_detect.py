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


class OnnxPerson:
    def __init__(self, path: Path = MODEL_PATH):
        if not path.exists():
            raise SystemExit(f"Missing {path.name} — copy it next to counter.py")
        self.net = cv2.dnn.readNetFromONNX(str(path))
        self.net.setPreferableBackend(cv2.dnn.DNN_BACKEND_OPENCV)
        self.net.setPreferableTarget(cv2.dnn.DNN_TARGET_CPU)

    def detect(self, frame, conf: float = 0.45, min_h_frac: float = 0.12):
        """Return person boxes as (x1, y1, x2, y2, score) in the original frame."""
        h, w = frame.shape[:2]
        canvas, scale, left, top = _letterbox(frame)
        blob = cv2.dnn.blobFromImage(canvas, 1 / 255.0, (IMGSZ, IMGSZ), swapRB=True, crop=False)
        self.net.setInput(blob)
        out = np.squeeze(self.net.forward())
        if out.ndim != 2:
            return []
        if out.shape[0] < out.shape[1]:
            out = out.T

        boxes = []
        scores = []
        min_h = h * min_h_frac
        for row in out:
            score = float(row[4])  # class 0 = person
            if score < conf:
                continue
            cx, cy, bw, bh = (float(v) for v in row[:4])
            x1 = (cx - bw / 2 - left) / scale
            y1 = (cy - bh / 2 - top) / scale
            x2 = (cx + bw / 2 - left) / scale
            y2 = (cy + bh / 2 - top) / scale
            x1, y1 = max(0.0, x1), max(0.0, y1)
            x2, y2 = min(float(w - 1), x2), min(float(h - 1), y2)
            if y2 - y1 < min_h or x2 <= x1:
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
                if _iou(boxes[idx], boxes[order[j]]) >= 0.45:
                    used[j] = True
        return keep
