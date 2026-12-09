"""Scan LAN for open RTSP (port 554) and optionally test Tapo credentials."""

from __future__ import annotations

import os
import socket
from concurrent.futures import ThreadPoolExecutor, as_completed
from urllib.parse import quote

import cv2
from dotenv import load_dotenv

load_dotenv()

USER = os.getenv("TAPO_USER", "admin123")
PASS = os.getenv("TAPO_PASS", "QPwoei123!")
SUBNET = os.getenv("SCAN_SUBNET", "192.168.50")


def probe(ip: str) -> str | None:
    s = socket.socket()
    s.settimeout(0.25)
    try:
        s.connect((ip, 554))
        return ip
    except Exception:
        return None
    finally:
        s.close()


def test_rtsp(ip: str) -> list[str]:
    ok_paths = []
    pw = quote(PASS, safe="")
    user = quote(USER, safe="")
    for path in ("/stream1", "/stream2"):
        url = f"rtsp://{user}:{pw}@{ip}:554{path}"
        cap = cv2.VideoCapture(url, cv2.CAP_FFMPEG)
        opened = cap.isOpened()
        read_ok = False
        if opened:
            read_ok, _ = cap.read()
        cap.release()
        if opened and read_ok:
            ok_paths.append(path)
    return ok_paths


def main() -> None:
    print(f"Scanning {SUBNET}.1–254 :554 …")
    found = []
    with ThreadPoolExecutor(64) as ex:
        futs = [ex.submit(probe, f"{SUBNET}.{i}") for i in range(1, 255)]
        for f in as_completed(futs):
            ip = f.result()
            if ip:
                found.append(ip)
    found = sorted(found, key=lambda x: int(x.split(".")[-1]))
    print("Open RTSP ports:", found or "(none)")
    for ip in found:
        paths = test_rtsp(ip)
        print(f"  {ip} working streams: {paths or '(auth/path failed)'}")
        if paths:
            print(f"  → RTSP_URL=rtsp://{USER}:{PASS}@{ip}:554{paths[0]}")


if __name__ == "__main__":
    main()
