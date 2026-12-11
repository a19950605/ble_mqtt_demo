"""Person detection backends: YOLOv8n (default) or OpenVINO retail-0013 if models exist."""

from __future__ import annotations

from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
RETAIL_DIR = ROOT / "models" / "intel" / "person-detection-retail-0013" / "FP16"


class YoloBackend:
    def __init__(self):
        from ultralytics import YOLO

        self.model = YOLO("yolov8n.pt")

    def track(self, frame):
        # imgsz 480 = faster on CPU; conf 0.5 cuts empty-room flicker ghosts
        results = self.model.track(
            frame,
            persist=True,
            classes=[0],
            conf=0.5,
            imgsz=480,
            verbose=False,
        )
        boxes = results[0].boxes
        if boxes is None or len(boxes) == 0:
            return [], None
        xyxy = boxes.xyxy.cpu().numpy()
        ids = boxes.id.cpu().numpy().astype(int) if boxes.id is not None else None
        return xyxy, ids


class RetailOpenVinoBackend:
    """Intel person-detection-retail-0013 — no native track IDs (uses simple IoU assign)."""

    def __init__(self):
        from openvino import Core

        xml = RETAIL_DIR / "person-detection-retail-0013.xml"
        bin_path = RETAIL_DIR / "person-detection-retail-0013.bin"
        if not xml.exists() or not bin_path.exists():
            raise FileNotFoundError(f"Missing OpenVINO model under {RETAIL_DIR}")
        core = Core()
        model = core.read_model(str(xml))
        self.compiled = core.compile_model(model, "CPU")
        self.input = self.compiled.input(0)
        self.output = self.compiled.output(0)
        self._next_id = 1
        self._tracks: dict[int, tuple] = {}

    def track(self, frame):
        import cv2

        h, w = frame.shape[:2]
        blob = cv2.resize(frame, (544, 320))
        blob = blob.transpose(2, 0, 1)[None].astype(np.float32)
        out = self.compiled([blob])[self.output]
        # out shape typically [1, 1, N, 7] : image_id, label, conf, xmin, ymin, xmax, ymax (normalized)
        dets = []
        for row in out.reshape(-1, 7):
            conf = float(row[2])
            if conf < 0.45:
                continue
            x1, y1, x2, y2 = row[3] * w, row[4] * h, row[5] * w, row[6] * h
            dets.append((x1, y1, x2, y2, conf))

        # Greedy IoU match to previous tracks
        assigned = {}
        used = set()
        for tid, (px1, py1, px2, py2) in list(self._tracks.items()):
            best_i, best_iou = -1, 0.3
            for i, (x1, y1, x2, y2, _) in enumerate(dets):
                if i in used:
                    continue
                iou = _iou((px1, py1, px2, py2), (x1, y1, x2, y2))
                if iou > best_iou:
                    best_iou, best_i = iou, i
            if best_i >= 0:
                assigned[tid] = dets[best_i][:4]
                used.add(best_i)

        for i, (x1, y1, x2, y2, _) in enumerate(dets):
            if i in used:
                continue
            tid = self._next_id
            self._next_id += 1
            assigned[tid] = (x1, y1, x2, y2)

        self._tracks = {tid: box for tid, box in assigned.items()}
        if not assigned:
            return [], None
        ids = np.array(list(assigned.keys()), dtype=int)
        xyxy = np.array(list(assigned.values()), dtype=float)
        return xyxy, ids


def _iou(a, b):
    ax1, ay1, ax2, ay2 = a
    bx1, by1, bx2, by2 = b
    ix1, iy1 = max(ax1, bx1), max(ay1, by1)
    ix2, iy2 = min(ax2, bx2), min(ay2, by2)
    iw, ih = max(0, ix2 - ix1), max(0, iy2 - iy1)
    inter = iw * ih
    if inter <= 0:
        return 0.0
    area_a = max(0, ax2 - ax1) * max(0, ay2 - ay1)
    area_b = max(0, bx2 - bx1) * max(0, by2 - by1)
    return inter / (area_a + area_b - inter + 1e-6)


def create_backend(name: str):
    if name == "retail-0013":
        try:
            backend = RetailOpenVinoBackend()
            print("[detect] using person-detection-retail-0013 (OpenVINO)")
            return backend
        except Exception as e:
            print(f"[detect] retail-0013 unavailable ({e}); fallback YOLOv8n")
    print("[detect] using YOLOv8n")
    return YoloBackend()
