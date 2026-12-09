"""
Optional age / gender estimates from a person crop (demo only — not identity).

Uses OpenCV DNN Caffe models (Gil Levi / LearnOpenCV). Downloaded once into camera/models/.
"""

from __future__ import annotations

import os
import urllib.request
from pathlib import Path

import cv2
import numpy as np

MODELS_DIR = Path(__file__).resolve().parent / "models"

FILES = {
    "age_deploy.prototxt": "https://raw.githubusercontent.com/smahesh29/Gender-and-Age-Detection/master/age_deploy.prototxt",
    "age_net.caffemodel": "https://github.com/smahesh29/Gender-and-Age-Detection/raw/master/age_net.caffemodel",
    "gender_deploy.prototxt": "https://raw.githubusercontent.com/smahesh29/Gender-and-Age-Detection/master/gender_deploy.prototxt",
    "gender_net.caffemodel": "https://github.com/smahesh29/Gender-and-Age-Detection/raw/master/gender_net.caffemodel",
}

AGE_BUCKETS = ["(0-2)", "(4-6)", "(8-12)", "(15-20)", "(25-32)", "(38-43)", "(48-53)", "(60-100)"]
GENDERS = ["Male", "Female"]

_age_net = None
_gender_net = None
_face_cascade = None
_ready = False


def _download_models() -> None:
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    for name, url in FILES.items():
        dest = MODELS_DIR / name
        if dest.exists() and dest.stat().st_size > 1000:
            continue
        print(f"[age_gender] downloading {name} …")
        urllib.request.urlretrieve(url, dest)


def ensure_loaded() -> bool:
    global _age_net, _gender_net, _face_cascade, _ready
    if _ready:
        return True
    try:
        _download_models()
        _age_net = cv2.dnn.readNetFromCaffe(
            str(MODELS_DIR / "age_deploy.prototxt"),
            str(MODELS_DIR / "age_net.caffemodel"),
        )
        _gender_net = cv2.dnn.readNetFromCaffe(
            str(MODELS_DIR / "gender_deploy.prototxt"),
            str(MODELS_DIR / "gender_net.caffemodel"),
        )
        cascade = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
        _face_cascade = cv2.CascadeClassifier(cascade)
        _ready = True
        print("[age_gender] models ready")
        return True
    except Exception as e:
        print(f"[age_gender] load failed: {e}")
        return False


def estimate_from_person_box(frame_bgr, box_xyxy) -> dict | None:
    """
    Returns {gender, age_bucket} or None if face not found / models missing.
    Estimates only — for demo dashboards, not stored as identity.
    """
    if not ensure_loaded():
        return None
    h, w = frame_bgr.shape[:2]
    x1, y1, x2, y2 = map(int, box_xyxy)
    x1, y1 = max(0, x1), max(0, y1)
    x2, y2 = min(w - 1, x2), min(h - 1, y2)
    if x2 <= x1 or y2 <= y1:
        return None

    # Prefer upper body / head region inside the person box
    head_y2 = y1 + max(20, int((y2 - y1) * 0.45))
    roi = frame_bgr[y1:head_y2, x1:x2]
    if roi.size == 0:
        return None

    gray = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY)
    faces = _face_cascade.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=4, minSize=(24, 24))
    if len(faces) == 0:
        # Fallback: use whole head crop
        face_img = roi
    else:
        fx, fy, fw, fh = max(faces, key=lambda f: f[2] * f[3])
        face_img = roi[fy : fy + fh, fx : fx + fw]

    if face_img.size == 0 or face_img.shape[0] < 16 or face_img.shape[1] < 16:
        return None

    blob = cv2.dnn.blobFromImage(
        face_img, 1.0, (227, 227), (78.4263377603, 87.7689143744, 114.895847746), swapRB=False
    )
    _gender_net.setInput(blob)
    gender_preds = _gender_net.forward()
    gender = GENDERS[int(gender_preds[0].argmax())]

    _age_net.setInput(blob)
    age_preds = _age_net.forward()
    age_bucket = AGE_BUCKETS[int(age_preds[0].argmax())]

    return {"gender": gender, "age_bucket": age_bucket}
