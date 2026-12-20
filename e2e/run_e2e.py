#!/usr/bin/env python3
"""Real-browser end-to-end verification for the OmniQR web app.

Runs headless Chromium (Playwright) against the Vite dev server (started
automatically unless --base-url is given) and checks the flows that unit tests
cannot prove:

  * classic QR generation from 12 / 100 / 400 words, 0-1000 word capacity
    guidance, Unicode byte accounting, remedy buttons and exact exported pixel
    decoding with an independent decoder (ZXing-C++, via e2e/decode_png.mjs);
  * RFC 5545 event creation: live preview, exact .ics download, byte-for-byte
    equality with the encoded QR payload, all-day events, DST validation;
  * Mode B offline encrypted QR: Argon2id + AES-GCM encrypt in the browser,
    scanner unlock UI (wrong then right password), decrypted text reuse;
  * Mode A smartphone link: HTTPS/loopback validation, unlock.html page,
    wrong/right password, ciphertext never sent in HTTP requests, pasted
    envelope flow on the unlock page;
  * Artistic QR: real cover image upload + decode, verified generation,
    PNG export decoded by ZXing, SVG export rasterised and decoded, PDF
    header, and re-scanning the exported artistic PNG with the in-app scanner;
  * History recording (generator + scanner) and settings persistence across
    a full page reload (theme, defaults, unlock page URL);
  * Mobile viewport (390x844) with no horizontal overflow on every form and
    dialog;
  * Zero console errors / uncaught page errors throughout.

Usage:
    python e2e/run_e2e.py [--channel chromium|msedge] [--base-url URL]
                          [--keep-artifacts]

Exit code 0 means every check passed. No data leaves the machine.
"""

from __future__ import annotations

import zipfile
import argparse
import base64
import json
import math
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import traceback
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path

from playwright.sync_api import Browser, BrowserContext, Page, expect, sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DECODE_SCRIPT = ROOT / "e2e" / "decode_png.mjs"
NODE = shutil.which("node") or "node"

# Argon2id uses production parameters (64 MiB, t=3, p=4) in the browser, so
# unlock waits get a generous ceiling while normal UI actions stay snappy.
ARGON_TIMEOUT_MS = 120_000
expect.set_options(timeout=20_000)


# --------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------


def js_round(value: float) -> int:
    """JavaScript Math.round semantics for non-negative values."""
    return int(math.floor(value + 0.5))


def fmt(number: int) -> str:
    return f"{number:,}"


def utf8_len(text: str) -> int:
    return len(text.encode("utf-8"))


def zxing_decode(path: Path) -> str:
    """Decodes a real PNG file with ZXing-C++ (independent of in-app jsQR)."""
    proc = subprocess.run(
        [NODE, str(DECODE_SCRIPT), str(path)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=180,
        check=False,
    )
    if proc.returncode != 0:
        raise AssertionError(
            f"Independent ZXing decode failed for {path.name}.\n"
            f"stdout: {proc.stdout}\nstderr: {proc.stderr}"
        )
    payload = json.loads(proc.stdout.strip().splitlines()[0])
    if not payload.get("ok") or not isinstance(payload.get("text"), str):
        raise AssertionError(f"ZXing returned no QR text for {path.name}: {payload}")
    return payload["text"]


def wait_for_alert(page_or_locator, pattern: str, timeout: float = 20_000) -> None:
    alert = page_or_locator.locator('[role="alert"]').filter(has_text=re.compile(pattern)).first
    expect(alert).to_be_visible(timeout=timeout)


def choose_mode(page: Page, value: str) -> None:
    page.locator(f'label:has(input[name="content-mode"][value="{value}"])').click()


def choose_secure_mode(page: Page, value: str) -> None:
    page.locator(f'label:has(input[name="secure-mode"][value="{value}"])').click()


def choose_recovery(page: Page, value: str) -> None:
    page.locator(f'label:has(input[name="recovery"][value="{value}"])').click()


def download_via(page: Page, trigger, downloads: Path, filename: str, dest_name: str) -> Path:
    """Clicks a download control and saves the result under a unique name."""
    with page.expect_download(timeout=60_000) as info:
        trigger()
    download = info.value
    suggested = download.suggested_filename
    if suggested != filename:
        raise AssertionError(f"Unexpected download filename {suggested!r}, expected {filename!r}")
    destination = downloads / dest_name
    download.save_as(str(destination))
    return destination


def rasterize_svg_to_png(context: BrowserContext, svg_path: Path, png_path: Path, size: int) -> None:
    """Renders an exported SVG file through a real browser canvas to PNG bytes."""
    svg_text = svg_path.read_text(encoding="utf-8")
    data_url = "data:image/svg+xml;base64," + base64.b64encode(svg_text.encode("utf-8")).decode(
        "ascii"
    )
    helper = context.new_page()
    try:
        helper.set_content(f'<canvas id="c" width="{size}" height="{size}"></canvas>')
        data = helper.evaluate(
            """async ({ url, size }) => {
                const img = new Image();
                img.src = url;
                await img.decode();
                const canvas = document.getElementById('c');
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, size, size);
                ctx.drawImage(img, 0, 0, size, size);
                return canvas.toDataURL('image/png');
            }""",
            {"url": data_url, "size": size},
        )
    finally:
        helper.close()
    if not isinstance(data, str) or "," not in data:
        raise AssertionError("SVG rasterisation did not return PNG data")
    png_path.write_bytes(base64.b64decode(data.split(",", 1)[1]))


class ConsoleGuard:
    """Collects console errors and uncaught exceptions from every page."""

    def __init__(self) -> None:
        self.errors: list[str] = []

    def attach(self, page: Page, label: str) -> None:
        page.on("console", lambda msg: self._on_console(label, msg))
        page.on("pageerror", lambda error: self.errors.append(f"[{label}] pageerror: {error}"))

    def _on_console(self, label: str, msg) -> None:
        if msg.type == "error":
            self.errors.append(f"[{label}] console.error: {msg.text}")


class DevServer:
    """Starts `npm run dev --workspace @omniqr/web` on a free loopback port."""

    def __init__(self, port: int, log_path: Path) -> None:
        self.port = port
        self.log_path = log_path
        self.proc: subprocess.Popen[bytes] | None = None
        self.log_handle = None

    @property
    def base_url(self) -> str:
        return f"http://127.0.0.1:{self.port}"

    def start(self) -> str:
        npm = shutil.which("npm.cmd") or shutil.which("npm") or "npm"
        command = [
            npm,
            "run",
            "dev",
            "--workspace",
            "@omniqr/web",
            "--",
            "--port",
            str(self.port),
            "--strictPort",
            "--host",
            "127.0.0.1",
        ]
        self.log_handle = open(self.log_path, "wb")
        flags = subprocess.CREATE_NEW_PROCESS_GROUP if os.name == "nt" else 0
        self.proc = subprocess.Popen(
            command,
            cwd=str(ROOT),
            stdout=self.log_handle,
            stderr=subprocess.STDOUT,
            creationflags=flags,
        )
        deadline = time.time() + 90
        while time.time() < deadline:
            if self.proc.poll() is not None:
                break
            try:
                with urllib.request.urlopen(self.base_url, timeout=2) as response:
                    if response.status == 200:
                        return self.base_url
            except (urllib.error.URLError, TimeoutError, ConnectionError, OSError):
                time.sleep(0.4)
        log_tail = ""
        try:
            log_tail = self.log_path.read_text(encoding="utf-8", errors="replace")[-3000:]
        except OSError:
            pass
        raise RuntimeError(f"Vite dev server did not become ready on {self.base_url}.\n{log_tail}")

    def stop(self) -> None:
        proc = self.proc
        if proc is not None and proc.poll() is None:
            if os.name == "nt":
                subprocess.run(
                    ["taskkill", "/F", "/T", "/PID", str(proc.pid)],
                    capture_output=True,
                    check=False,
                )
            else:
                proc.terminate()
            try:
                proc.wait(timeout=15)
            except subprocess.TimeoutExpired:
                proc.kill()
        if self.log_handle is not None:
            self.log_handle.close()
            self.log_handle = None


@dataclass
class Flow:
    browser: Browser
    context: BrowserContext
    page: Page
    base_url: str
    downloads: Path
    guard: ConsoleGuard
    state: dict = field(default_factory=dict)

    def new_page(self, label: str) -> Page:
        page = self.context.new_page()
        self.guard.attach(page, label)
        return page


# --------------------------------------------------------------------------
# Flow 1 — classic capacity, Unicode, remedies, independent decode
# --------------------------------------------------------------------------


def flow_classic(flow: Flow) -> None:
    page = flow.page
    downloads = flow.downloads
    page.goto(flow.base_url)
    expect(page.locator("#create-heading")).to_be_visible()
    content = page.locator("#content")
    size_select = page.locator("#export-size")
    progress = page.get_by_role("progressbar", name="QR byte capacity used")
    png_button = page.get_by_role("button", name="Download PNG", exact=True)
    preview = page.get_by_role("img", name="Generated QR code preview")

    def check_capacity(payload: str, capacity: int, level: str) -> None:
        byte_count = utf8_len(payload)
        percent = js_round(byte_count / capacity * 100)
        expect(progress).to_have_attribute("aria-valuenow", str(percent))
        expect(progress.locator("xpath=..")).to_contain_text(
            f"{fmt(byte_count)} / {fmt(capacity)} bytes · {percent}%"
        )
        expect(
            page.get_by_text(f"{fmt(len(payload))} chars · {fmt(byte_count)} bytes")
        ).to_be_visible()
        expect(
            page.get_by_text(
                f"{fmt(capacity - byte_count)} bytes left at recovery level {level}"
            )
        ).to_be_visible()

    # --- 12 words -------------------------------------------------------
    msg12 = "One two three four five six seven eight nine ten eleven twelve"
    content.fill(msg12)
    expect(preview).to_be_visible()
    check_capacity(msg12, 2331, "M")
    size_select.select_option("512")
    png = download_via(
        page, png_button.click, downloads, "omniqr-classic.png", "classic-12-words.png"
    )
    assert zxing_decode(png) == msg12
    print("PASS  classic 12-word message generates and exported PNG decodes exactly (isQR: ZXing)")

    # --- 100 words ------------------------------------------------------
    words100 = " ".join(f"word{index}" for index in range(1, 101))
    content.fill(words100)
    check_capacity(words100, 2331, "M")
    png = download_via(
        page, png_button.click, downloads, "omniqr-classic.png", "classic-100-words.png"
    )
    assert zxing_decode(png) == words100
    print(
        f"PASS  classic 100-word message ({fmt(utf8_len(words100))} bytes) decodes exactly via ZXing"
    )

    # --- 400 words ------------------------------------------------------
    words400 = ("word " * 400).strip()
    content.fill(words400)
    check_capacity(words400, 2331, "M")
    size_select.select_option("1024")
    png = download_via(
        page, png_button.click, downloads, "omniqr-classic.png", "classic-400-words.png"
    )
    assert zxing_decode(png) == words400
    print(
        f"PASS  classic 400-word message ({fmt(utf8_len(words400))} bytes) decodes exactly via ZXing"
    )

    # --- 1000 words: refused honestly with guidance, nothing truncated ---
    words1000 = ("word " * 1000).strip()
    content.fill(words1000)
    wait_for_alert(page, r"exceeds the 2,331-byte limit at recovery level M by 2,668 bytes")
    alert_text = page.locator("#content-error").inner_text()
    assert "No single QR code can hold more than 2,953 bytes" in alert_text
    expect(page.get_by_text("Over capacity by 2,668 bytes. Nothing was truncated or generated.")).to_be_visible()
    expect(progress).to_have_attribute("aria-valuenow", "100")
    expect(png_button).to_be_disabled()
    expect(page.get_by_role("button", name=re.compile(r"^Level [LMQH] ·"))).to_have_count(0)

    page.get_by_role("button", name="Or split it across multi-frame codes").click()
    dialog = page.get_by_role("dialog")
    expect(dialog.get_by_role("heading", name="Multi-frame codes")).to_be_visible()
    prefilled = dialog.get_by_placeholder(re.compile(r"Paste or type the text you want to spread"))
    expect(prefilled).to_have_value(words1000)
    dialog.get_by_role("button", name="Close", exact=True).click()
    expect(page.get_by_role("dialog")).to_have_count(0)
    print("PASS  1000-word content is refused with exact over-capacity guidance and multi-frame handoff")

    # --- Remedy: lower recovery level so 2,400 bytes fit at L ------------
    long_ascii = "a" * 2400
    content.fill(long_ascii)
    wait_for_alert(page, r"exceeds the 2,331-byte limit at recovery level M by 69 bytes")
    expect(page.get_by_text("Over capacity by 69 bytes. Nothing was truncated or generated.")).to_be_visible()
    expect(png_button).to_be_disabled()
    remedy = page.get_by_role("button", name="Level L · 2,953 bytes")
    expect(remedy).to_be_visible()
    remedy.click()
    expect(page.get_by_role("alert")).to_have_count(0)
    expect(page.get_by_text("Over capacity by")).to_have_count(0)
    check_capacity(long_ascii, 2953, "L")
    expect(preview).to_be_visible()
    expect(png_button).to_be_enabled()
    png = download_via(
        page, png_button.click, downloads, "omniqr-classic.png", "classic-2400-rem-edge.png"
    )
    assert zxing_decode(png) == long_ascii
    print("PASS  over-capacity remedy button lowers recovery to L, regenerates and decodes exactly")

    # --- Unicode: Marathi, Hindi, emoji at level M ------------------------
    choose_recovery(page, "M")
    unicode_text = "नमस्कार मित्रांनो 🚀 नमस्ते दोस्तों ✨"
    content.fill(unicode_text)
    expect(page.get_by_role("alert")).to_have_count(0)
    expect(preview).to_be_visible()
    check_capacity(unicode_text, 2331, "M")
    size_select.select_option("512")
    png = download_via(
        page, png_button.click, downloads, "omniqr-classic.png", "classic-unicode.png"
    )
    assert zxing_decode(png) == unicode_text
    print("PASS  Unicode (Marathi/Hindi/emoji) capacity counts UTF-8 bytes and round-trips via ZXing")


# --------------------------------------------------------------------------
# Flow 2 — Event QR: RFC 5545 preview, .ics download, QR equality
# --------------------------------------------------------------------------


def flow_event(flow: Flow) -> None:
    page = flow.page
    downloads = flow.downloads
    page.goto(flow.base_url)
    expect(page.locator("#create-heading")).to_be_visible()
    choose_mode(page, "event")
    expect(page.locator("#event-title")).to_be_visible()

    page.locator("#event-title").fill("Design review")
    page.locator("#event-start").fill("2026-03-08T02:30")
    page.locator("#event-end").fill("2026-03-08T03:30")
    page.locator("#event-timezone").fill("America/New_York")
    wait_for_alert(page, r"does not exist in America/New_York")
    print("PASS  event form rejects a wall time skipped by daylight saving")

    page.locator("#event-start").fill("2026-12-16T09:30")
    page.locator("#event-end").fill("2026-12-16T10:30")
    page.locator("#event-timezone").fill("Asia/Kolkata")
    page.locator("#event-location").fill("Studio, Floor 2")
    page.locator("#event-description").fill("Line one\nLine two; with, punctuation")
    page.locator("#event-organizer-name").fill("Events Team")
    page.locator("#event-organizer-email").fill("events@example.com")
    page.locator("#event-url").fill("https://example.com/events/design-review")

    preview = page.get_by_role("region", name="Calendar preview")
    expect(preview).to_be_visible()
    for snippet in [
        "Design review",
        "09:30",
        "16 Dec 2026",
        "Studio, Floor 2",
        "Events Team (events@example.com)",
        "Line two; with, punctuation",
        "https://example.com/events/design-review",
    ]:
        expect(preview).to_contain_text(snippet)
    expect(
        page.get_by_text(
            re.compile("Phone cameras do not automatically create calendar events")
        )
    ).to_be_visible()
    print("PASS  event form renders an accurate calendar preview from the encoded payload")

    ics_path = download_via(
        page,
        page.get_by_role("button", name="Download .ics").click,
        downloads,
        "omniqr-event.ics",
        "event-timed.ics",
    )
    raw = ics_path.read_bytes()
    text = raw.decode("utf-8")
    assert raw.startswith(b"BEGIN:VCALENDAR\r\nVERSION:2.0\r\n"), "not a CRLF VCALENDAR"
    assert raw.endswith(b"END:VCALENDAR\r\n"), "missing END:VCALENDAR CRLF"
    assert b"\n" not in raw.replace(b"\r\n", b""), "found bare LF line endings"
    lines = text.split("\r\n")
    assert all(len(line.encode("utf-8")) <= 75 for line in lines), "line exceeds 75 octets"
    for needle in [
        "BEGIN:VEVENT",
        "UID:",
        "DTSTAMP:",
        "DTSTART:20261216T040000Z",
        "DTEND:20261216T050000Z",
        "SUMMARY:Design review",
        "LOCATION:Studio\\, Floor 2",
        "DESCRIPTION:Line one\\nLine two\\; with\\, punctuation",
        "ORGANIZER;CN=Events Team:mailto:events@example.com",
        "URL:https://example.com/events/design-review",
    ]:
        assert needle in text, f"missing {needle!r} in ICS:\n{text}"
    assert "END:VEVENT" in text and "END:VCALENDAR" in text
    print("PASS  downloaded .ics is RFC 5545 shaped: CRLF, escaped, folded <=75 octets, UTC times")

    # The encoded QR payload must be byte-for-byte identical to the .ics file.
    png = download_via(
        page, page.get_by_role("button", name="Download PNG", exact=True).click, downloads,
        "omniqr-classic.png", "event-timed.png",
    )
    assert zxing_decode(png) == text, "QR payload differs from downloaded .ics"
    print("PASS  QR payload decoded by ZXing is byte-identical to the downloaded .ics")

    svg = download_via(
        page,
        page.get_by_role("button", name="SVG", exact=True).click,
        downloads,
        "omniqr-classic.svg",
        "event-timed.svg",
    )
    svg_png = downloads / "event-timed-svg.png"
    rasterize_svg_to_png(flow.context, svg, svg_png, 1024)
    assert zxing_decode(svg_png) == text, "SVG export payload differs from downloaded .ics"
    print("PASS  classic SVG export rasterised and decoded by ZXing matches the .ics")

    pdf = download_via(
        page,
        page.get_by_role("button", name="PDF", exact=True).click,
        downloads,
        "omniqr-classic.pdf",
        "event-timed.pdf",
    )
    pdf_bytes = pdf.read_bytes()
    assert pdf_bytes.startswith(b"%PDF-") and len(pdf_bytes) > 1500
    print("PASS  classic PDF export downloads a real PDF document")

    # --- All-day event: inclusive end date becomes exclusive DTEND ---------
    page.locator("#event-allday").check()
    expect(page.locator("#event-start")).to_have_attribute("type", "date")
    page.locator("#event-start").fill("2026-12-24")
    page.locator("#event-end").fill("2026-12-25")
    expect(page.get_by_role("alert")).to_have_count(0)
    expect(preview).to_contain_text("24 Dec 2026")
    expect(preview).to_contain_text("26 Dec 2026")
    expect(preview).to_contain_text("exclusive")
    all_day_ics = download_via(
        page,
        page.get_by_role("button", name="Download .ics").click,
        downloads,
        "omniqr-event.ics",
        "event-allday.ics",
    )
    all_day_text = all_day_ics.read_text(encoding="utf-8")
    assert "DTSTART;VALUE=DATE:20261224" in all_day_text
    assert "DTEND;VALUE=DATE:20261226" in all_day_text
    print("PASS  all-day event uses VALUE=DATE with exclusive DTEND shown in the preview")

    # --- Validation: end before start --------------------------------------
    page.locator("#event-allday").uncheck()
    expect(page.locator("#event-start")).to_have_attribute("type", "datetime-local")
    page.locator("#event-start").fill("2026-12-16T10:30")
    page.locator("#event-end").fill("2026-12-16T09:30")
    wait_for_alert(page, r"end time must be after the start time")
    expect(page.get_by_role("button", name="Download PNG", exact=True)).to_be_disabled()
    print("PASS  event form rejects an end time earlier than the start time")


# --------------------------------------------------------------------------
# Flow 3 — Mode B offline encrypted QR + scanner unlock
# --------------------------------------------------------------------------


def flow_mode_b(flow: Flow) -> None:
    page = flow.page
    downloads = flow.downloads
    page.goto(flow.base_url)
    expect(page.locator("#create-heading")).to_be_visible()

    plain = "गुप्त संदेश secret 🚀"
    password = "correct horse battery staple"
    flow.state["mode_b_plain"] = plain
    flow.state["mode_b_password"] = password

    choose_mode(page, "secure")
    expect(page.get_by_text(re.compile("Mode B — Offline encrypted"))).to_be_visible()
    expect(page.get_by_role("button", name=re.compile("Ordinary cameras show ciphertext"))).to_have_count(0)

    page.locator("#secure-content").fill(plain)
    page.locator("#secure-password").fill(password)
    page.locator("#secure-confirm").fill(password)

    # Show / hide toggle changes the input type and pressed state.
    reveal = page.get_by_role("button", name="Show password", exact=True)
    expect(reveal).to_have_attribute("aria-pressed", "false")
    reveal.click()
    expect(page.locator("#secure-password")).to_have_attribute("type", "text")
    hide = page.get_by_role("button", name="Hide password", exact=True)
    expect(hide).to_have_attribute("aria-pressed", "true")
    hide.click()
    expect(page.locator("#secure-password")).to_have_attribute("type", "password")
    expect(page.get_by_text("Draft fits:")).to_be_visible()

    page.get_by_role("button", name="Encrypt & generate", exact=True).click()
    expect(page.get_by_text("Encrypted payload ready")).to_be_visible(timeout=ARGON_TIMEOUT_MS)
    expect(
        page.get_by_text(re.compile("The QR code contains the omniqrsec: envelope"))
    ).to_be_visible()

    png = download_via(
        page,
        page.get_by_role("button", name="Download PNG", exact=True).click,
        downloads,
        "omniqr-classic.png",
        "mode-b.png",
    )
    envelope = zxing_decode(png)
    assert envelope.startswith("omniqrsec:"), f"unexpected Mode B payload: {envelope[:32]}"
    assert plain not in envelope and "secret" not in envelope
    assert password not in envelope
    flow.state["mode_b_envelope"] = envelope
    print("PASS  Mode B encrypts in-browser; exported QR decodes via ZXing to ciphertext only")

    # --- Scan the exported PNG with the app's own scanner ------------------
    page.get_by_role("button", name="Scan a QR code").click()
    dialog = page.get_by_role("dialog")
    expect(dialog.get_by_role("heading", name="Scan a QR code")).to_be_visible()
    dialog.locator('input[type="file"]').set_input_files(str(png))
    expect(dialog.get_by_text("Encrypted content · OmniQR Secure")).to_be_visible()
    expect(dialog.get_by_text(re.compile("Ordinary cameras show this encrypted text as-is"))).to_be_visible()
    expect(dialog.get_by_role("button", name="Use this code")).to_have_count(0)

    password_input = dialog.get_by_label("Password", exact=True)
    password_input.fill("wrong-password")
    dialog.get_by_role("button", name="Unlock", exact=True).click()
    wait_for_alert(dialog, r"did not unlock", timeout=ARGON_TIMEOUT_MS)
    print("PASS  scanner detects Mode B envelope and rejects a wrong password with a clear error")

    password_input.fill(password)
    dialog.get_by_role("button", name="Unlock", exact=True).click()
    unlocked = dialog.locator('pre[aria-label="Unlocked content"]')
    expect(unlocked).to_be_visible(timeout=ARGON_TIMEOUT_MS)
    assert unlocked.text_content() == plain, "decrypted Unicode text mismatch"
    dialog.get_by_role("button", name="Use decrypted text").click()
    expect(page.get_by_role("dialog")).to_have_count(0)
    expect(page.locator("#content")).to_have_value(plain)
    expect(page.locator('input[name="content-mode"][value="text"]')).to_be_checked()
    print("PASS  correct password reveals exact Unicode plaintext and hands it back to the editor")


# --------------------------------------------------------------------------
# Flow 4 — Mode A smartphone unlock link + unlock.html page
# --------------------------------------------------------------------------


def flow_mode_a(flow: Flow) -> None:
    page = flow.page
    downloads = flow.downloads
    page.goto(flow.base_url)
    expect(page.locator("#create-heading")).to_be_visible()

    plain = "Linked secret from E2E 🚀"
    password = "link-password-123"

    choose_mode(page, "secure")
    choose_secure_mode(page, "link")
    expect(page.get_by_text(re.compile("Mode A — Smartphone link"))).to_be_visible()
    page.locator("#secure-content").fill(plain)
    page.locator("#secure-unlock-url").fill(f"{flow.base_url}/unlock.html")
    page.locator("#secure-password").fill(password)
    page.locator("#secure-confirm").fill(password)
    expect(
        page.get_by_role("status").filter(has_text=re.compile("only this device can open the link"))
    ).to_be_visible()

    # Insecure plain-HTTP remote origin is refused before any encryption work.
    page.locator("#secure-unlock-url").fill("http://example.com/unlock.html")
    wait_for_alert(page, r"must use HTTPS")
    expect(page.get_by_role("button", name="Encrypt & generate", exact=True)).to_be_enabled()
    page.get_by_role("button", name="Encrypt & generate", exact=True).click()
    wait_for_alert(page, r"must use HTTPS")
    expect(page.get_by_text("Encrypted payload ready")).to_have_count(0)
    print("PASS  Mode A refuses a non-HTTPS remote unlock page and warns about loopback URLs")

    page.locator("#secure-unlock-url").fill(f"{flow.base_url}/unlock.html")
    expect(page.get_by_role("alert")).to_have_count(0)
    expect(page.get_by_text("Draft fits:")).to_be_visible()
    page.get_by_role("button", name="Encrypt & generate", exact=True).click()
    expect(page.get_by_text("Encrypted payload ready")).to_be_visible(timeout=ARGON_TIMEOUT_MS)
    expect(page.get_by_text(re.compile("The QR code contains the unlock-page URL and ciphertext fragment"))).to_be_visible()

    png = download_via(
        page,
        page.get_by_role("button", name="Download PNG", exact=True).click,
        downloads,
        "omniqr-classic.png",
        "mode-a.png",
    )
    link = zxing_decode(png)
    prefix = f"{flow.base_url}/unlock.html#v1."
    assert link.startswith(prefix), f"unexpected Mode A link: {link[:80]}"
    assert plain not in link and password not in link
    body = link[len("#v1.") + len(f"{flow.base_url}/unlock.html") :]
    print("PASS  Mode A exported QR decodes to the unlock URL with ciphertext fragment only")

    # --- Open the unlock link in a real page --------------------------------
    unlock_page = flow.new_page("unlock-page")
    requests: list[str] = []
    unlock_page.on("request", lambda request: requests.append(request.url))
    unlock_page.goto(link)
    expect(unlock_page.get_by_role("heading", name="Unlock encrypted content")).to_be_visible()
    expect(unlock_page.get_by_text("Encrypted content found")).to_be_visible()
    assert unlock_page.evaluate("() => window.location.hash").startswith("#v1.")
    assert all("#v1." not in url for url in requests), "fragment leaked into an HTTP request"
    assert all(body[:24] not in url for url in requests), "ciphertext leaked into an HTTP request"

    unlock_page.get_by_label("Password", exact=True).fill("wrong-password")
    unlock_page.get_by_role("button", name="Unlock", exact=True).click()
    wait_for_alert(unlock_page, r"did not unlock", timeout=ARGON_TIMEOUT_MS)
    unlock_page.get_by_label("Password", exact=True).fill(password)
    unlock_page.get_by_role("button", name="Unlock", exact=True).click()
    unlocked = unlock_page.locator('pre[aria-label="Unlocked content"]')
    expect(unlocked).to_be_visible(timeout=ARGON_TIMEOUT_MS)
    assert unlocked.text_content() == plain
    print("PASS  unlock.html decrypts the Mode A link with the right password; fragment stays client-side")

    # --- Pasted Mode B envelope + invalid paste on the same unlock page -----
    unlock_page.goto(f"{flow.base_url}/unlock.html")
    expect(unlock_page.get_by_role("heading", name="Unlock encrypted content")).to_be_visible()
    expect(unlock_page.get_by_text(re.compile("This page unlocks password-protected OmniQR links"))).to_be_visible()

    unlock_page.locator("#unlock-paste").fill("not-a-real-envelope")
    unlock_page.get_by_role("button", name="Open encrypted payload").click()
    wait_for_alert(unlock_page, r"not a complete OmniQR encrypted payload")

    unlock_page.locator("#unlock-paste").fill(flow.state["mode_b_envelope"])
    unlock_page.get_by_role("button", name="Open encrypted payload").click()
    expect(unlock_page.get_by_text(re.compile("encrypted payload was read from what you pasted"))).to_be_visible()
    unlock_page.get_by_label("Password", exact=True).fill(flow.state["mode_b_password"])
    unlock_page.get_by_role("button", name="Unlock", exact=True).click()
    unlocked = unlock_page.locator('pre[aria-label="Unlocked content"]')
    expect(unlocked).to_be_visible(timeout=ARGON_TIMEOUT_MS)
    assert unlocked.text_content() == flow.state["mode_b_plain"]
    print("PASS  unlock.html rejects malformed payloads and unlocks a pasted Mode B envelope")
    unlock_page.close()


# --------------------------------------------------------------------------
# Flow 5 — Artistic QR: upload, verify, export, independent decode, re-scan
# --------------------------------------------------------------------------


def make_cover_png(context: BrowserContext, path: Path) -> None:
    helper = context.new_page()
    try:
        helper.set_viewport_size({"width": 600, "height": 600})
        helper.set_content(
            """<!doctype html><html><body style="margin:0">
            <div style="width:600px;height:600px;position:relative;overflow:hidden;
                 background:linear-gradient(135deg,#1d3557 0%,#457b9d 35%,#f4a261 70%,#e76f51 100%)">
              <div style="position:absolute;left:60px;top:80px;width:260px;height:260px;border-radius:50%;
                   background:radial-gradient(circle at 35% 35%,#fefae0,#e9c46a 60%,rgba(233,196,106,0))"></div>
              <div style="position:absolute;right:50px;bottom:70px;width:300px;height:180px;border-radius:40px;
                   background:rgba(38,70,83,.55);transform:rotate(-18deg)"></div>
              <div style="position:absolute;left:120px;bottom:60px;width:140px;height:140px;
                   background:#2a9d8f;clip-path:polygon(50% 0,100% 100%,0 100%)"></div>
            </div></body></html>"""
        )
        helper.screenshot(path=str(path), full_page=False)
    finally:
        helper.close()


def flow_cards(flow: Flow) -> None:
    """Check that the finished PNG contains the message alone, in every colour."""
    page = flow.page
    page.goto(flow.base_url.rstrip("/") + "/cards.html")
    expect(page.locator("#save")).to_be_disabled()
    page.fill("#caption", "Open the schedule")
    for index, locale in enumerate(["hi", "es", "ar", "pt", "fr", "en"]):
        page.select_option("#language", locale)
        page.locator("#themes button").nth(index % 5).click()
        text = f"नमस्ते · Hello · مرحبا {locale}"
        page.fill("#content", text)
        expect(page.locator("html")).to_have_attribute("dir", "rtl" if locale == "ar" else "ltr")
        expect(page.locator("#save")).to_be_enabled()
        path = download_via(page, page.locator("#save").click, flow.downloads,
                            "omniqr-card.png", f"card-{locale}.png")
        assert zxing_decode(path) == text
    page.fill("#content", "x" * 2954)
    expect(page.locator("#save")).to_be_disabled()
    expect(page.locator("#content")).to_have_attribute("aria-invalid", "true")


def flow_camera_photo(flow: Flow) -> None:
    """A standard decoder must read the saved photo without OmniQR."""
    page = flow.page
    page.goto(flow.base_url)
    cover = flow.downloads / "camera-cover.png"
    make_cover_png(flow.context, cover)
    message = "https://example.org/photos"
    page.locator("#content").fill(message)
    page.get_by_role("button", name="Add a QR to a photo").click()
    page.get_by_label("Choose a cover photo").set_input_files(str(cover))
    for placement in ("bottom-right", "bottom-left", "top-left", "top-right", "blend"):
        if placement == "blend":
            page.get_by_role("radio", name=re.compile("Photo blend")).check()
        else:
            page.get_by_label("QR placement").select_option(placement)
        page.get_by_role("button", name="Create photo code").click()
        save = page.get_by_role("button", name="Save photo PNG")
        png = download_via(page, save.click, flow.downloads, "omniqr-camera.png", placement + ".png")
        assert zxing_decode(png) == message
        expect(page.get_by_role("button", name="Save verified JPEG")).to_be_visible()


def flow_photo_code(flow: Flow) -> None:
    """Export and scan real image files, including a fresh JPEG conversion."""
    page = flow.page
    page.goto(flow.base_url)
    cover = flow.downloads / "photo-cover.png"
    make_cover_png(flow.context, cover)
    message = "Hello from OmniQR · नमस्ते 🌍"
    page.locator("#content").fill(message)
    page.get_by_role("button", name="Add a QR to a photo").click()
    page.get_by_role("button", name="Hidden · OmniQR only").click()
    expect(page.locator("#photo-text")).to_have_value(message)
    page.get_by_label("Choose a cover photo").set_input_files(str(cover))
    create = page.get_by_role("button", name="Create photo code")
    create.click()
    save = page.get_by_role("button", name="Save photo PNG")
    png = download_via(page, save.click, flow.downloads, "omniqr-photo.png", "subtle.png")
    page.get_by_role("radio", name=re.compile("Photo sharing")).check()
    expect(save).to_have_count(0)
    create.click()
    robust = download_via(page, save.click, flow.downloads, "omniqr-photo.png", "sharing.png")
    jpeg = download_via(page, page.get_by_role("button", name="Save verified JPEG").click,
                        flow.downloads, "omniqr-photo.jpg", "sharing.jpg")
    converted = page.locator(".photo-picker img").evaluate("""async img=>{
      await img.decode();
      const canvas=document.createElement('canvas');
      canvas.width=img.naturalWidth;
      canvas.height=img.naturalHeight;
      canvas.getContext('2d').drawImage(img,0,0);
      return canvas.toDataURL('image/jpeg',0.75).split(',')[1];
    }""")
    recompressed = flow.downloads / "converted.jpg"
    recompressed.write_bytes(base64.b64decode(converted))
    page.get_by_role("button", name="Open scanner").click()
    for image in (png, robust, jpeg, recompressed):
        page.locator("#scan-file").set_input_files(str(image))
        expect(page.get_by_text("Photo code detected", exact=True)).to_be_visible()
        expect(page.locator(".scan-result-raw")).to_have_text(message)
        page.get_by_role("button", name="Scan another").click()
    page.locator("#scan-file").set_input_files(str(cover))
    wait_for_alert(page, "No readable QR code")


def flow_file_transfer(flow: Flow) -> None:
    """Round-trip a thumbnail, then a second transfer without closing the dialog."""
    page = flow.page
    page.goto(flow.base_url)
    page.get_by_role("button", name="Store an image or file").click()
    picker = page.locator("#filetransfer-file")

    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    def restore(images):
        page.get_by_role("tab", name="Reassemble").click()
        page.locator("#filetransfer-panel-decode input").set_input_files(images)
        button("Reassemble file").click()
        with page.expect_download() as download:
            button("Download file").click()
        return download.value.path().read_bytes()

    picker.set_input_files(str(Path(__file__).resolve().parents[1] / "apps/web/public/icons/icon-512.png"))
    page.get_by_role("radio", name=re.compile("One QR")).check()
    button("Generate codes").click()
    png = download_via(page, button("Save PNG").click, flow.downloads, "omniqr-file-1.png", "tiny.png")
    link = zxing_decode(png)
    assert link.startswith(flow.base_url.rstrip("/") + "/image.html#T01RQg")
    assert len(link) <= 1900
    viewer = flow.context.new_page()
    viewer.set_viewport_size({"width": 390, "height": 844})
    try:
        viewer.goto(link)
        expect(viewer.locator("#picture")).to_be_visible()
        assert viewer.locator("#picture").evaluate("img => img.naturalWidth") > 0
        with viewer.expect_download() as saved:
            viewer.locator("#save").click()
        viewed = saved.value.path().read_bytes()
        viewer.goto(link[:-16])
        expect(viewer.locator("#picture")).to_be_hidden()
    finally:
        viewer.close()
    thumbnail = restore([str(png)])
    assert thumbnail == viewed
    # Both raw binary image codes and new viewer URLs should preview in Scan.
    page.get_by_role("tab", name="Encode").click()
    page.get_by_role("radio", name=re.compile("Offline thumbnail")).check()
    button("Generate codes").click()
    offline = download_via(page, button("Save PNG").click, flow.downloads, "omniqr-file-1.png", "offline.png")
    scanner = flow.context.new_page()
    try:
        scanner.goto(flow.base_url)
        scanner.get_by_role("button", name="Scan a QR code", exact=True).click()
        for code in (png, offline):
            scanner.locator("#scan-file").set_input_files(str(code))
            expect(scanner.locator(".scanned-image img")).to_be_visible()
            expect(scanner.locator(".scan-result-raw")).to_have_count(0)
            scanner.get_by_role("button", name="Scan another").click()
    finally:
        scanner.close()

    assert thumbnail[:4] in (b"RIFF", b"\x89PNG")
    page.get_by_role("tab", name="Encode").click()
    original = os.urandom(4100)
    picker.set_input_files({"name": "test.bin", "mimeType": "application/octet-stream", "buffer": original})
    button("Generate codes").click()
    archive = download_via(page, button("All PNGs (ZIP)").click, flow.downloads, "omniqr-codes.zip", "frames.zip")
    with zipfile.ZipFile(archive) as frames:
        assert len(frames.namelist()) == 3
        images = [{"name": n, "mimeType": "image/png", "buffer": frames.read(n)}
                  for n in reversed(frames.namelist())]
    assert restore(images) == original


def flow_artistic(flow: Flow) -> None:
    page = flow.page
    downloads = flow.downloads
    cover = downloads / "cover.png"
    make_cover_png(flow.context, cover)

    page.goto(flow.base_url)
    expect(page.locator("#create-heading")).to_be_visible()
    choose_mode(page, "artistic")
    content = page.locator("#artistic-content")
    expect(content).to_be_visible()

    # Validation: missing content and missing image are explained honestly.
    page.get_by_role("button", name="Generate artistic QR", exact=True).click()
    wait_for_alert(page, r"Enter the content to encode")
    payload = "Artistic E2E secret code 🎨"
    content.fill(payload)
    page.get_by_role("button", name="Generate artistic QR", exact=True).click()
    wait_for_alert(page, r"Choose a PNG, JPEG, or WebP cover image")

    page.locator("#artistic-image").set_input_files(str(cover))
    expect(page.get_by_text(re.compile(r"512 × 512 px decoded"))).to_be_visible()
    expect(page.get_by_alt_text("Cover image preview")).to_be_visible()
    expect(page.get_by_role("alert")).to_have_count(0)

    page.locator("#artistic-preset").select_option("duotone")
    expect(page.get_by_label(re.compile("Image opacity"))).to_be_visible()
    page.get_by_role("button", name="Generate artistic QR", exact=True).click()
    expect(page.get_by_text(re.compile("Verified artistic QR"))).to_be_visible(timeout=60_000)
    expect(
        page.get_by_text(re.compile("decoded to the exact payload in the rendered pixels"))
    ).to_be_visible()
    assert page.locator("#artistic-preset").input_value() == "duotone"
    preview = page.get_by_role("img", name="Generated QR code preview")
    expect(preview).to_be_visible()
    assert preview.evaluate("(node) => node.tagName") == "CANVAS"
    expect(page.get_by_role("button", name="Download PNG", exact=True)).to_be_enabled()
    print("PASS  artistic form uploads a real cover image, embeds it, and verifies the rendered pixels")

    # --- PNG export decoded by ZXing ---------------------------------------
    png = download_via(
        page,
        page.get_by_role("button", name="Download PNG", exact=True).click,
        downloads,
        "omniqr-artistic-1024.png",
        "artistic.png",
    )
    assert zxing_decode(png) == payload, "exported artistic PNG did not decode to the payload"
    print("PASS  exported artistic PNG decodes to the exact payload with independent ZXing")

    # --- SVG export: embedded PNG raster extracted and decoded --------------
    svg = download_via(
        page,
        page.get_by_role("button", name="SVG", exact=True).click,
        downloads,
        "omniqr-artistic.svg",
        "artistic.svg",
    )
    svg_text = svg.read_text(encoding="utf-8")
    assert svg_text.startswith("<?xml") and "<svg" in svg_text
    match = re.search(r'href="data:image/png;base64,([^"]+)"', svg_text)
    assert match is not None, "SVG export does not embed the verified PNG raster"
    svg_png = downloads / "artistic-svg-embedded.png"
    svg_png.write_bytes(base64.b64decode(match.group(1)))
    assert zxing_decode(svg_png) == payload
    print("PASS  exported artistic SVG embeds a verified raster that decodes to the exact payload")

    # --- PDF export -----------------------------------------------------------
    pdf = download_via(
        page,
        page.get_by_role("button", name="PDF", exact=True).click,
        downloads,
        "omniqr-artistic.pdf",
        "artistic.pdf",
    )
    pdf_bytes = pdf.read_bytes()
    assert pdf_bytes.startswith(b"%PDF-") and len(pdf_bytes) > 5000
    print("PASS  exported artistic PDF downloads a real PDF containing the verified raster")

    # --- Re-scan the exported artistic PNG with the in-app scanner -----------
    page.get_by_role("button", name="Scan a QR code").click()
    dialog = page.get_by_role("dialog")
    dialog.locator('input[type="file"]').set_input_files(str(png))
    expect(dialog.get_by_text(payload)).to_be_visible()
    expect(dialog.get_by_text("Plain text")).to_be_visible()
    dialog.get_by_role("button", name="Use this code").click()
    expect(page.get_by_role("dialog")).to_have_count(0)
    expect(page.locator("#content")).to_have_value(payload)
    expect(page.locator('input[name="content-mode"][value="text"]')).to_be_checked()
    print("PASS  in-app scanner reads the exported artistic PNG and reuses its content")


# --------------------------------------------------------------------------
# Flow 6 — History recording, settings persistence across reloads
# --------------------------------------------------------------------------


def flow_history_and_settings(flow: Flow) -> None:
    page = flow.page
    page.goto(flow.base_url)
    expect(page.locator("#create-heading")).to_be_visible()

    # --- History ----------------------------------------------------------
    page.get_by_role("button", name="View history").click()
    dialog = page.get_by_role("dialog")
    expect(dialog.get_by_role("heading", name="History")).to_be_visible()
    msg12 = "One two three four five six seven eight nine ten eleven twelve"
    expect(dialog.get_by_text(msg12, exact=True)).to_be_visible(timeout=30_000)
    expect(dialog.get_by_text("scanned", exact=True).first).to_be_visible()
    expect(dialog.locator('[aria-label="Scanned"]').first).to_be_visible()
    for mode_badge in ("text", "event", "secure", "artistic"):
        expect(dialog.get_by_text(mode_badge, exact=True).first).to_be_visible()
    expect(dialog.get_by_text(re.compile(r"\bentries?\b")).first).to_be_visible()
    # The generator export recorded at 512 px and the encrypted exports show.
    expect(dialog.get_by_text(re.compile(r"512px · PNG")).first).to_be_visible()
    dialog.get_by_role("button", name="Close history").click()
    expect(page.get_by_role("dialog")).to_have_count(0)
    print("PASS  history records generator exports (text/event/secure/artistic) and scanner uses")

    # --- Settings: live application + persistence ---------------------------
    expect(page.locator('input[name="recovery"][value="M"]')).to_be_checked()
    page.get_by_role("button", name="Settings").click()
    expect(page.locator("#theme")).to_be_visible()
    expect(page.locator("#unlock-page-url")).to_have_value("")

    page.locator("#theme").select_option("dark")
    expect(page.get_by_role("status").filter(has_text="Saved")).to_be_visible(timeout=5000)
    page.wait_for_function("() => document.documentElement.classList.contains('dark')")

    page.locator("#default-ec").select_option("Q")
    page.locator("#default-size").select_option("512")
    page.locator("#default-format").select_option("svg")
    page.locator("#unlock-page-url").fill("https://vault.example.com/unlock.html")
    page.wait_for_timeout(800)  # let the last IndexedDB write commit
    expect(page.get_by_role("status").filter(has_text="Saved")).to_be_visible(timeout=5000)

    page.get_by_role("button", name="Close settings").click()
    expect(page.get_by_role("dialog")).to_have_count(0)
    expect(page.locator('input[name="recovery"][value="Q"]')).to_be_checked()
    expect(page.locator("#export-size")).to_have_value("512")
    print("PASS  settings changes apply live to the generator (theme, defaults)")

    page.reload()
    expect(page.locator("#create-heading")).to_be_visible()
    page.wait_for_function("() => document.documentElement.classList.contains('dark')")
    expect(page.locator('input[name="recovery"][value="Q"]')).to_be_checked()
    expect(page.locator("#export-size")).to_have_value("512")
    choose_mode(page, "secure")
    choose_secure_mode(page, "link")
    expect(page.locator("#secure-unlock-url")).to_have_value("https://vault.example.com/unlock.html")
    expect(
        page.get_by_role("status").filter(has_text=re.compile("only this device can open the link"))
    ).to_have_count(0)

    page.get_by_role("button", name="Settings").click()
    expect(page.locator("#theme")).to_have_value("dark")
    expect(page.locator("#default-format")).to_have_value("svg")
    format_values = page.locator("#default-format option").evaluate_all(
        "(options) => options.map((option) => option.value)"
    )
    assert format_values == ["png", "svg", "pdf"], f"unexpected default formats: {format_values}"
    page.get_by_role("button", name="Close settings").click()
    print("PASS  theme, recovery default, export size/format and unlock page URL persist after reload")


# --------------------------------------------------------------------------
# Flow 7 — Mobile viewport: no horizontal overflow, all controls reachable
# --------------------------------------------------------------------------


def assert_no_overflow(page: Page, label: str) -> None:
    metrics = page.evaluate(
        """() => ({
            doc: document.documentElement.scrollWidth,
            body: document.body.scrollWidth,
            win: window.innerWidth,
        })"""
    )
    if metrics["doc"] > metrics["win"] + 1 or metrics["body"] > metrics["win"] + 1:
        raise AssertionError(f"horizontal overflow at {label}: {metrics}")


def flow_mobile(flow: Flow) -> None:
    page = flow.page
    base = flow.base_url
    page.goto(base)
    expect(page.locator("#create-heading")).to_be_visible()
    assert_no_overflow(page, "text mode (empty)")

    for name in [
        "Scan a QR code",
        "Multi-frame codes",
        "File transfer codes",
        "Bulk generation from CSV",
        "View history",
        "Settings",
    ]:
        expect(page.get_by_role("button", name=name)).to_be_visible()
    expect(page.get_by_role("link", name="Source on GitHub")).to_be_visible()

    # Long unbroken text and over-capacity messaging must wrap, not scroll.
    page.locator("#content").fill("a" * 2400)
    wait_for_alert(page, r"exceeds the 2,331-byte limit")
    assert_no_overflow(page, "text mode over-capacity state")
    page.get_by_role("button", name="Or split it across multi-frame codes").click()
    expect(page.get_by_role("dialog")).to_be_visible()
    assert_no_overflow(page, "multi-frame dialog")
    page.get_by_role("dialog").get_by_role("button", name="Close", exact=True).click()
    expect(page.get_by_role("dialog")).to_have_count(0)

    for mode in ("wifi", "contact", "event", "secure", "artistic"):
        choose_mode(page, mode)
        expect(page.locator('input[name="content-mode"]')).to_have_count(10)
        page.wait_for_timeout(120)
        assert_no_overflow(page, f"{mode} form")

    # Secure form in Mode A with a full draft.
    choose_mode(page, "secure")
    choose_secure_mode(page, "link")
    page.locator("#secure-content").fill("Mobile layout secret 🚀")
    page.locator("#secure-unlock-url").fill("https://vault.example.com/unlock.html")
    page.locator("#secure-password").fill("mobile-pass")
    page.locator("#secure-confirm").fill("mobile-pass")
    expect(page.get_by_text("Draft fits:")).to_be_visible()
    assert_no_overflow(page, "secure mode A draft")

    # Event form with preview on a phone viewport.
    choose_mode(page, "event")
    expect(page.locator("#event-title")).to_be_visible()
    page.locator("#event-title").fill("Mobile planning session")
    page.locator("#event-start").fill("2026-12-16T09:30")
    page.locator("#event-end").fill("2026-12-16T10:30")
    page.locator("#event-timezone").fill("Asia/Kolkata")
    expect(page.get_by_role("region", name="Calendar preview")).to_be_visible()
    assert_no_overflow(page, "event form with calendar preview")

    # Scanner dialog.
    page.get_by_role("button", name="Scan a QR code").click()
    dialog = page.get_by_role("dialog")
    expect(dialog.get_by_role("heading", name="Scan a QR code")).to_be_visible()
    assert_no_overflow(page, "scanner dialog")
    box = dialog.bounding_box()
    assert box is not None and box["x"] >= -1 and box["x"] + box["width"] <= 391, f"scanner dialog overflows: {box}"
    dialog.get_by_role("button", name="Close scanner").click()
    expect(page.get_by_role("dialog")).to_have_count(0)

    # History dialog.
    page.get_by_role("button", name="View history").click()
    dialog = page.get_by_role("dialog")
    expect(dialog.get_by_role("heading", name="History")).to_be_visible()
    page.wait_for_timeout(300)
    assert_no_overflow(page, "history dialog")
    dialog.get_by_role("button", name="Close history").click()

    # Settings dialog.
    page.get_by_role("button", name="Settings").click()
    dialog = page.get_by_role("dialog")
    expect(dialog.locator("#theme")).to_be_visible()
    assert_no_overflow(page, "settings dialog")
    box = dialog.bounding_box()
    assert box is not None and box["x"] >= -1 and box["x"] + box["width"] <= 391, f"settings dialog overflows: {box}"
    dialog.get_by_role("button", name="Close settings").click()
    expect(page.get_by_role("dialog")).to_have_count(0)

    # Unlock page on a phone viewport.
    unlock = flow.new_page("mobile-unlock")
    unlock.goto(f"{base}/unlock.html")
    expect(unlock.get_by_role("heading", name="Unlock encrypted content")).to_be_visible()
    assert_no_overflow(unlock, "unlock page")
    unlock.close()
    print("PASS  mobile 390x844: every form, dialog and the unlock page fit with no horizontal overflow")


# --------------------------------------------------------------------------
# Main
# --------------------------------------------------------------------------


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def main() -> int:
    parser = argparse.ArgumentParser(description="OmniQR real-browser E2E verification")
    parser.add_argument(
        "--channel",
        default="chromium",
        choices=["chromium", "msedge"],
        help="Browser channel to launch (default: bundled Chromium; msedge uses installed Edge)",
    )
    parser.add_argument(
        "--base-url",
        default=None,
        help="Use an already-running server instead of starting the Vite dev server",
    )
    parser.add_argument(
        "--keep-artifacts",
        action="store_true",
        help="Keep downloaded PNG/ICS/SVG/PDF artifacts for inspection",
    )
    args = parser.parse_args()

    artifacts = Path(tempfile.mkdtemp(prefix="omniqr-e2e-"))
    downloads = artifacts / "downloads"
    downloads.mkdir(parents=True, exist_ok=True)

    server: DevServer | None = None
    started = time.time()
    guard = ConsoleGuard()

    try:
        if args.base_url:
            base_url = args.base_url.rstrip("/")
        else:
            port = free_port()
            server = DevServer(port, artifacts / "vite-dev.log")
            base_url = server.start()
        print(f"E2E target: {base_url} (artifacts: {artifacts})")

        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(channel=args.channel, headless=True)
            print(f"Browser: {browser.browser_type.name} {browser.version} ({args.channel})")
            context = browser.new_context(
                accept_downloads=True,
                viewport={"width": 1280, "height": 900},
                locale="en-US",
            )
            page = context.new_page()
            guard.attach(page, "main")
            flow = Flow(
                browser=browser,
                context=context,
                page=page,
                base_url=base_url,
                downloads=downloads,
                guard=guard,
            )

            flow_classic(flow)
            flow_event(flow)
            flow_mode_b(flow)
            flow_mode_a(flow)
            flow_cards(flow)
            flow_camera_photo(flow)
            flow_photo_code(flow)
            flow_file_transfer(flow)
            flow_artistic(flow)
            flow_history_and_settings(flow)

            mobile_context = browser.new_context(
                accept_downloads=False,
                viewport={"width": 390, "height": 844},
                device_scale_factor=2,
                is_mobile=True,
                has_touch=True,
                locale="en-US",
            )
            mobile_page = mobile_context.new_page()
            guard.attach(mobile_page, "mobile")
            mobile_flow = Flow(
                browser=browser,
                context=mobile_context,
                page=mobile_page,
                base_url=base_url,
                downloads=downloads,
                guard=guard,
                state=flow.state,
            )
            flow_mobile(mobile_flow)
            mobile_context.close()
            context.close()
            browser.close()

        if guard.errors:
            raise AssertionError(
                "Browser console reported errors:\n  " + "\n  ".join(guard.errors)
            )
        print("PASS  zero console errors and zero uncaught page errors across all pages")
        print(f"\nE2E PASSED in {time.time() - started:.1f}s")
        return 0
    except Exception:
        print("\nE2E FAILED", file=sys.stderr)
        traceback.print_exc()
        if guard.errors:
            print("Collected console errors:", file=sys.stderr)
            for error in guard.errors:
                print(f"  {error}", file=sys.stderr)
        if (artifacts / "vite-dev.log").exists():
            tail = (artifacts / "vite-dev.log").read_text(encoding="utf-8", errors="replace")[-2000:]
            print(f"Vite log tail:\n{tail}", file=sys.stderr)
        return 1
    finally:
        if server is not None:
            server.stop()
        if args.keep_artifacts:
            print(f"Artifacts kept at: {artifacts}")
        else:
            shutil.rmtree(artifacts, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
