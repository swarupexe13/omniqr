#!/usr/bin/env python3
"""Measures real-browser performance of the production OmniQR web build.

This script exists so the performance numbers in
`docs/evaluation/redesign-performance.md` are reproducible rather than
estimated. It:

  1. starts `vite preview` for `apps/web/dist` (unless `--base-url` is given);
  2. reads the built asset sizes and computes gzip -9 sizes;
  3. loads `/` and `/unlock.html` in fresh headless Chromium contexts and
     records navigation timing, First Contentful Paint, and fetched resources;
  4. measures input -> scan-ready preview + 3D texture paint latency under
     `prefers-reduced-motion: reduce`;
  5. measures the normal-motion progressive assembly with a canvas pixel
     comparison so the reported figure is what was actually observed;
  6. samples requestAnimationFrame pacing while the idle stage ambient
     animation runs;
  7. verifies the low-power texture budget and reduced-motion CSS in a real
     browser.

Usage:
    npm run build
    python e2e/measure_perf.py [--channel chromium|msedge]
                               [--base-url URL] [--json out.json]

No data leaves the machine.
"""

from __future__ import annotations

import argparse
import gzip
import json
import re
import shutil
import socket
import statistics
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "apps" / "web"
DIST = WEB / "dist"


def wait_for_http(url: str, timeout: float = 30.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=2) as response:
                if response.status == 200:
                    return
        except OSError:
            time.sleep(0.2)
    raise RuntimeError(f"Server did not become ready at {url}")


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def asset_sizes() -> dict:
    assets_dir = DIST / "assets"
    if not assets_dir.exists():
        raise RuntimeError("apps/web/dist is missing; run `npm run build` first")

    def describe(name: str) -> dict:
        path = assets_dir / name
        raw = path.read_bytes()
        return {
            "file": name,
            "raw_bytes": len(raw),
            "gzip9_bytes": len(gzip.compress(raw, compresslevel=9)),
        }

    def html_assets(html_name: str) -> list[str]:
        html = (DIST / html_name).read_text(encoding="utf-8")
        found = sorted(
            set(
                re.findall(r'(?:src|href)="/assets/([^"]+)"', html),
            )
        )
        return found

    def total(name: str, files: list[str]) -> dict:
        described = [describe(file) for file in files]
        return {
            "entry": name,
            "files": described,
            "raw_bytes": sum(item["raw_bytes"] for item in described),
            "gzip9_bytes": sum(item["gzip9_bytes"] for item in described),
        }

    index_assets = html_assets("index.html")
    unlock_assets = html_assets("unlock.html")
    all_files = [
        describe(path.name)
        for path in sorted(assets_dir.iterdir())
        if path.suffix in {".js", ".css", ".woff2"}
    ]
    initial_names = set(index_assets) | set(unlock_assets)
    lazy = [item for item in all_files if item["file"] not in initial_names and item["file"].endswith(".js")]
    fonts = [item for item in all_files if item["file"].endswith(".woff2")]
    return {
        "index_initial": total("index.html", index_assets),
        "unlock_initial": total("unlock.html", unlock_assets),
        "lazy_js_chunks": lazy,
        "font_files": fonts,
        "all_assets": all_files,
    }


def load_timing(browser, base_url: str, path: str, ready_selector: str) -> dict:
    samples = []
    resources: dict[str, dict] = {}
    for _ in range(5):
        context = browser.new_context(
            viewport={"width": 1440, "height": 900},
            color_scheme="dark",
            locale="en-US",
        )
        page = context.new_page()
        page.goto(f"{base_url}{path}", wait_until="networkidle")
        page.wait_for_selector(ready_selector)
        timing = page.evaluate(
            """() => {
              const nav = performance.getEntriesByType('navigation')[0];
              const paints = Object.fromEntries(
                performance.getEntriesByType('paint').map((entry) => [entry.name, entry.startTime])
              );
              const entries = performance.getEntriesByType('resource').map((entry) => ({
                name: entry.name.split('/').pop(),
                initiatorType: entry.initiatorType,
                decodedBodySize: entry.decodedBodySize,
                transferSize: entry.transferSize,
                duration: entry.duration,
              }));
              const heap = performance.memory ? performance.memory.usedJSHeapSize : null;
              return {
                ttfb: nav.responseStart,
                domContentLoaded: nav.domContentLoadedEventEnd,
                load: nav.loadEventEnd,
                fcp: paints['first-contentful-paint'] ?? null,
                now: performance.now(),
                heapBytes: heap,
                resources: entries,
              };
            }"""
        )
        for res in timing.pop("resources"):
            if res["name"]:
                resources[res["name"]] = {
                    "initiatorType": res["initiatorType"],
                    "decodedBodySize": res["decodedBodySize"],
                    "transferSize": res["transferSize"],
                }
        samples.append(timing)
        context.close()

    def med(key: str) -> float:
        return round(statistics.median(sample[key] for sample in samples), 2)

    def rng(key: str) -> list[float]:
        values = [round(sample[key], 2) for sample in samples]
        return [min(values), round(statistics.median(values), 2), max(values)]

    return {
        "path": path,
        "samples": len(samples),
        "ttfb_ms_median": med("ttfb"),
        "fcp_ms_min_median_max": rng("fcp"),
        "dom_content_loaded_ms_min_median_max": rng("domContentLoaded"),
        "load_ms_min_median_max": rng("load"),
        "heap_mb_median": round(med("heapBytes") / (1024 * 1024), 2)
        if samples[0]["heapBytes"] is not None
        else None,
        "resources": [
            {
                "name": name,
                "initiatorType": info["initiatorType"],
                "decodedBodySize": info["decodedBodySize"],
                "transferSize": info["transferSize"],
            }
            for name, info in sorted(resources.items(), key=lambda item: -item[1]["decodedBodySize"])
        ],
    }


REDUCED_MOTION_MEASURE = r"""
async (payload) => {
  const textarea = document.querySelector('#content');
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
  const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
  const setValue = (value) => {
    setter.call(textarea, value);
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  };
  setValue('');
  await frame();
  await frame();
  const t0 = performance.now();
  setValue(payload);
  let previewAt = null;
  let stageAt = null;
  while (performance.now() - t0 < 2000) {
    await frame();
    const now = performance.now();
    if (
      previewAt === null &&
      document.querySelector('[role="img"][aria-label="Generated QR code preview"]')
    ) {
      previewAt = now - t0;
    }
    const canvas = document.querySelector('canvas.qr-slab-texture');
    if (canvas && stageAt === null && canvas.getContext) {
      const ctx = canvas.getContext('2d');
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let dark = 0;
      for (let index = 0; index < data.length; index += 4 * 101) {
        if (data[index] < 128) dark += 1;
      }
      if (dark > 20) stageAt = now - t0;
    }
    if (previewAt !== null && stageAt !== null) break;
  }
  return {
    previewMs: previewAt === null ? null : Math.round(previewAt * 10) / 10,
    stageTextureMs: stageAt === null ? null : Math.round(stageAt * 10) / 10,
  };
}
"""

ASSEMBLY_MEASURE = r"""
async (payload) => {
  const textarea = document.querySelector('#content');
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
  const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
  const setValue = (value) => {
    setter.call(textarea, value);
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const signature = () => {
    const canvas = document.querySelector('canvas.qr-slab-texture');
    if (!canvas) return null;
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let value = 0;
    let dark = 0;
    for (let index = 0; index < data.length; index += 4 * 101) {
      value = (value * 31 + data[index]) >>> 0;
      if (data[index] < 128) dark += 1;
    }
    return { value, dark };
  };

  // Establish the fully drawn signature for this payload.
  setValue('');
  await frame();
  await frame();
  setValue(payload);
  await new Promise((resolve) => setTimeout(resolve, 900));
  const final = signature();
  if (!final || final.dark === 0) return { error: 'final canvas signature unavailable' };

  const trials = [];
  for (let trial = 0; trial < 3; trial += 1) {
    setValue('');
    await frame();
    await frame();
    const t0 = performance.now();
    setValue(payload);
    let firstVisibleAt = null;
    let fullAt = null;
    while (performance.now() - t0 < 3000) {
      await frame();
      const current = signature();
      if (current && current.dark > 0 && firstVisibleAt === null) {
        firstVisibleAt = performance.now() - t0;
      }
      if (current && current.value === final.value) {
        fullAt = performance.now() - t0;
        break;
      }
    }
    trials.push({
      firstVisibleMs: firstVisibleAt === null ? null : Math.round(firstVisibleAt * 10) / 10,
      allModulesDrawnMs: fullAt === null ? null : Math.round(fullAt * 10) / 10,
    });
  }
  return { trials, finalDarkSamples: final.dark };
}
"""


FRAME_PACING = r"""
async (durationMs) => {
  const deltas = [];
  await new Promise((resolve) => {
    let last = performance.now();
    const started = last;
    const tick = (now) => {
      deltas.push(now - last);
      last = now;
      if (now - started < durationMs) requestAnimationFrame(tick);
      else resolve();
    };
    requestAnimationFrame(tick);
  });
  deltas.shift();
  const sorted = [...deltas].sort((a, b) => a - b);
  const sum = deltas.reduce((total, value) => total + value, 0);
  return {
    frames: deltas.length,
    durationMs: Math.round(sum),
    averageFps: Math.round((deltas.length / sum) * 1000 * 10) / 10,
    medianFrameMs: Math.round(sorted[Math.floor(sorted.length / 2)] * 10) / 10,
    p95FrameMs: Math.round(sorted[Math.floor(sorted.length * 0.95)] * 10) / 10,
    maxFrameMs: Math.round(Math.max(...deltas) * 10) / 10,
    framesOver25ms: deltas.filter((value) => value > 25).length,
  };
}
"""


def interaction_metrics(browser, base_url: str) -> dict:
    reduced_context = browser.new_context(
        viewport={"width": 1440, "height": 900},
        color_scheme="dark",
        reduced_motion="reduce",
        locale="en-US",
    )
    reduced_page = reduced_context.new_page()
    reduced_page.goto(base_url, wait_until="networkidle")
    reduced_page.wait_for_selector("#create-heading")

    reduced_samples = []
    for index in range(5):
        payload = f"https://omniqr.studio/perf/reduced?run={index}"
        reduced_samples.append(reduced_page.evaluate(REDUCED_MOTION_MEASURE, payload))

    reduced_css = reduced_page.evaluate(
        """() => {
          const slab = document.querySelector('.qr-slab-float');
          const ambient = document.querySelector('.qr-stage-ambient');
          return {
            reducedMotionQuery: matchMedia('(prefers-reduced-motion: reduce)').matches,
            slabAnimationName: slab ? getComputedStyle(slab).animationName : null,
            ambientAnimationName: ambient ? getComputedStyle(ambient).animationName : null,
            textureWidth: document.querySelector('canvas.qr-slab-texture')?.width ?? null,
          };
        }"""
    )
    reduced_context.close()

    normal_context = browser.new_context(
        viewport={"width": 1440, "height": 900},
        color_scheme="dark",
        locale="en-US",
    )
    normal_page = normal_context.new_page()
    normal_page.goto(base_url, wait_until="networkidle")
    normal_page.wait_for_selector("#create-heading")
    normal_page.evaluate(REDUCED_MOTION_MEASURE, "https://omniqr.studio/perf/warmup")
    assembly = normal_page.evaluate(ASSEMBLY_MEASURE, "https://omniqr.studio/perf/assembly")
    pacing = normal_page.evaluate(FRAME_PACING, 1500)
    normal_css = normal_page.evaluate(
        """() => {
          const slab = document.querySelector('.qr-slab-float');
          const ambient = document.querySelector('.qr-stage-ambient');
          return {
            reducedMotionQuery: matchMedia('(prefers-reduced-motion: reduce)').matches,
            slabAnimationName: slab ? getComputedStyle(slab).animationName : null,
            ambientAnimationName: ambient ? getComputedStyle(ambient).animationName : null,
            textureWidth: document.querySelector('canvas.qr-slab-texture')?.width ?? null,
          };
        }"""
    )
    normal_page.evaluate(REDUCED_MOTION_MEASURE, "https://omniqr.studio/perf/heap")
    normal_heap = normal_page.evaluate(
        "() => (performance.memory ? performance.memory.usedJSHeapSize : null)"
    )
    normal_context.close()

    low_power_context = browser.new_context(
        viewport={"width": 1440, "height": 900},
        color_scheme="dark",
        locale="en-US",
    )
    low_power_context.add_init_script(
        """
        Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 2 });
        Object.defineProperty(navigator, 'deviceMemory', { get: () => 2 });
        """
    )
    low_power_page = low_power_context.new_page()
    low_power_page.goto(base_url, wait_until="networkidle")
    low_power_page.wait_for_selector("#create-heading")
    low_power_page.evaluate(REDUCED_MOTION_MEASURE, "https://omniqr.studio/perf/low-power")
    low_power = low_power_page.evaluate(
        """() => {
          const stage = document.querySelector('.qr-stage');
          const canvas = document.querySelector('canvas.qr-slab-texture');
          return {
            hardwareConcurrency: navigator.hardwareConcurrency,
            isLowPowerClass: stage ? stage.classList.contains('is-low-power') : null,
            textureWidth: canvas ? canvas.width : null,
          };
        }"""
    )
    low_power_context.close()

    def median_of(key: str) -> float | None:
        values = [sample[key] for sample in reduced_samples if sample.get(key) is not None]
        if not values:
            return None
        return round(statistics.median(values), 1)

    return {
        "reduced_motion": {
            "samples": reduced_samples,
            "preview_ms_median": median_of("previewMs"),
            "stage_texture_ms_median": median_of("stageTextureMs"),
            "css": reduced_css,
        },
        "normal_motion": {
            "assembly": assembly,
            "frame_pacing_1500ms": pacing,
            "css": normal_css,
            "heap_after_generation_mb": round(normal_heap / (1024 * 1024), 2)
            if normal_heap
            else None,
        },
        "low_power_profile": low_power,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--channel", choices=["chromium", "msedge"], default="chromium")
    parser.add_argument("--base-url")
    parser.add_argument("--json")
    args = parser.parse_args()

    server = None
    base_url = args.base_url
    try:
        if base_url is None:
            port = free_port()
            base_url = f"http://127.0.0.1:{port}"
            vite_bin = ROOT / "node_modules" / "vite" / "bin" / "vite.js"
            node = shutil.which("node") or "node"
            server = subprocess.Popen(
                [
                    node,
                    str(vite_bin),
                    "preview",
                    "--host",
                    "127.0.0.1",
                    "--port",
                    str(port),
                    "--strictPort",
                ],
                cwd=str(WEB),
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            wait_for_http(base_url)
        base_url = base_url.rstrip("/")

        report: dict = {
            "base_url": base_url,
            "browser": None,
            "cpu_threads": None,
            "assets": asset_sizes(),
        }

        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(channel=args.channel, headless=True)
            report["browser"] = {
                "name": browser.browser_type.name,
                "version": browser.version,
                "channel": args.channel,
                "viewport": "1440x900",
                "device_scale_factor": 1,
            }
            probe = browser.new_context()
            probe_page = probe.new_page()
            probe_page.goto(base_url, wait_until="networkidle")
            report["cpu_threads"] = probe_page.evaluate("() => navigator.hardwareConcurrency")
            report["webgl_renderer_reported"] = probe_page.evaluate(
                "() => { const c = document.createElement('canvas'); const gl = c.getContext('webgl'); return gl ? gl.getParameter(gl.RENDERER) : null; }"
            )
            report["user_agent"] = probe_page.evaluate("() => navigator.userAgent")
            probe.close()

            report["load_index"] = load_timing(browser, base_url, "/", "#create-heading")
            report["load_unlock"] = load_timing(
                browser, base_url, "/unlock.html", "#unlock-root h1"
            )
            report["interaction"] = interaction_metrics(browser, base_url)
            browser.close()

        print(json.dumps(report, indent=2))
        if args.json:
            Path(args.json).write_text(json.dumps(report, indent=2), encoding="utf-8")
        return 0
    finally:
        if server is not None:
            server.terminate()
            try:
                server.wait(timeout=5)
            except subprocess.TimeoutExpired:
                server.kill()


if __name__ == "__main__":
    sys.exit(main())
