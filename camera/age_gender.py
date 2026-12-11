"""
Optional age / gender estimates from a person crop (demo only — not identity).

Strict mode: only estimate when a real face is detected with enough size +
gender confidence margin. Avoids "always Female" from torso fallback crops.
"""

from __future__ import annotations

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

# Require clear winner; CCTV blur often biases Female on non-face crops
GENDER_MARGIN = 0.12
MIN_FACE = 40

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
        print("[age_gender] models ready (face required, gender margin)")
        return True
    except Exception as e:
        print(f"[age_gender] load failed: {e}")
        return False


def _find_face(roi_bgr):
    if roi_bgr is None or roi_bgr.size == 0:
        return None
    gray = cv2.cvtColor(roi_bgr, cv2.COLOR_BGR2GRAY)
    gray = cv2.equalizeHist(gray)
    faces = _face_cascade.detectMultiScale(
        gray, scaleFactor=1.1, minNeighbors=4, minSize=(MIN_FACE, MIN_FACE)
    )
    if len(faces) == 0:
        return None
    fx, fy, fw, fh = max(faces, key=lambda f: f[2] * f[3])
    if fw < MIN_FACE or fh < MIN_FACE:
        return None
    # pad a bit
    pad = int(0.12 * max(fw, fh))
    h, w = roi_bgr.shape[:2]
    x1 = max(0, fx - pad)
    y1 = max(0, fy - pad)
    x2 = min(w, fx + fw + pad)
    y2 = min(h, fy + fh + pad)
    face = roi_bgr[y1:y2, x1:x2]
    if face.shape[0] < MIN_FACE or face.shape[1] < MIN_FACE:
        return None
    return face


def estimate_from_person_box(frame_bgr, box_xyxy) -> dict | None:
    """
    Returns {gender, age_bucket, gender_conf} or None.
    Skips estimate when no face / low gender confidence (reduces Female bias).
    """
    if not ensure_loaded():
        return None
    h, w = frame_bgr.shape[:2]
    x1, y1, x2, y2 = map(int, box_xyxy)
    x1, y1 = max(0, x1), max(0, y1)
    x2, y2 = min(w - 1, x2), min(h - 1, y2)
    if x2 <= x1 or y2 <= y1:
        return None

    # Search face in upper 55% of person box (and slightly wider)
    pad_x = int((x2 - x1) * 0.08)
    hx1, hx2 = max(0, x1 - pad_x), min(w - 1, x2 + pad_x)
    head_y2 = y1 + max(MIN_FACE, int((y2 - y1) * 0.55))
    roi = frame_bgr[y1:head_y2, hx1:hx2]
    face_img = _find_face(roi)
    if face_img is None:
        # Second try: full person box (still require face — no torso fallback)
        face_img = _find_face(frame_bgr[y1:y2, x1:x2])
    if face_img is None:
        return None

    blob = cv2.dnn.blobFromImage(
        face_img, 1.0, (227, 227), (78.4263377603, 87.7689143744, 114.895847746), swapRB=False
    )
    _gender_net.setInput(blob)
    gender_preds = _gender_net.forward()[0]
    gi = int(gender_preds.argmax())
    g_sorted = np.sort(gender_preds)
    margin = float(g_sorted[-1] - g_sorted[-2]) if len(g_sorted) > 1 else float(g_sorted[-1])
    if margin < GENDER_MARGIN:
        # Uncertain → don't record gender/age (better than wrong Female)
        return None

    gender = GENDERS[gi]
    _age_net.setInput(blob)
    age_preds = _age_net.forward()[0]
    age_bucket = AGE_BUCKETS[int(age_preds.argmax())]

    return {
        "gender": gender,
        "age_bucket": age_bucket,
        "gender_conf": float(gender_preds[gi]),
    }
