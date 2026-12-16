# QR scanning — specification and notes

Status: **Implemented in Phase 1B** \\
Scope: uploaded-image decoding, clipboard image decoding, live camera scanning

## What this scanning is

The scanner reads standard ISO/IEC 18004 QR codes from images and live camera frames. It uses the
independent `jsQR` decoder on RGBA pixel data. No custom decoder, no proprietary format, and no
server component are involved. Every scan happens entirely in the current browser tab.

## Input sources

### Uploaded images

- Accepted MIME types: `image/png`, `image/jpeg`, `image/webp`, `image/gif`, `image/bmp`.
- Maximum file size: 20 MB.
- Maximum decoded dimension: 1600 px (images are downscaled if larger; the original file is not
  modified).
- The user chooses a file via a native `<input type="file">` or drag-and-drop. The file is never
  uploaded.

### Clipboard images

- Uses the Async Clipboard API (`navigator.clipboard.read()`) when available.
- Falls back to a message if the browser does not support clipboard image reading.
- The clipboard is read only when the user explicitly switches to the clipboard tab and clicks
  “Try again” (or automatically on first selection).

### Live camera

- Uses `navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })`.
- Rear/environment camera is requested by default; the browser decides which camera to use.
- Frames are decoded in a `requestAnimationFrame` loop. Decoding stops immediately when a code is
  found or when the user switches away from the camera tab.
- Maximum decoded dimension: 1280 px (frames are downscaled).
- Camera access requires explicit user permission. A clear error message is shown if permission is
  denied or no camera is available.

## Decoding pipeline

1. The image source (file, clipboard, or camera frame) is drawn to an off-screen `<canvas>`.
2. The canvas is scaled so its longest side does not exceed the dimension limit (1600 px for images,
   1280 px for camera). This keeps CPU and memory bounded.
3. `canvas.getImageData()` returns an `ImageData` object with `Uint8ClampedArray` RGBA pixels.
4. `decodeClassicQr(data, width, height)` from `@omniqr/core` passes the pixels to `jsQR` with
   `inversionAttempts: 'attemptBoth'` so both light-on-dark and dark-on-light codes are read.
5. If `jsQR` returns a result with non-empty `data`, that string is the decoded payload.
6. The payload is returned verbatim — no rewriting, no execution, no network request.

## Payload description (safe presentation)

The decoded text is labelled with a schema hint so the user knows what kind of content was found
before deciding to use it. The labelling is purely informational and based on common prefixes:

| Prefix / pattern    | Kind       | Label          |
| ------------------- | ---------- | -------------- |
| `https?://`         | `link`     | Web link       |
| `wifi:`             | `wifi`     | Wi-Fi network  |
| `begin:vcard`       | `contact`  | Contact card   |
| `begin:vevent`      | `event`    | Calendar event |
| `mailto:`           | `email`    | Email link     |
| `smsto:`            | `sms`      | SMS link       |
| `tel:`              | `phone`    | Phone link     |
| `geo:`              | `location` | Location       |
| (none of the above) | `text`     | Text           |

The raw decoded text is always shown in full. A copy button lets the user copy it to the clipboard
without any transformation.

## Privacy and security

- **No uploads.** Image files, clipboard contents, and camera frames never leave the browser tab.
- **No auto-execution.** A scanned link is not opened. A scanned Wi-Fi code does not join the
  network. The user must explicitly choose “Use this code” to pass the payload to the generator
  view.
- **No metadata leakage.** Camera permission is requested only when the camera tab is selected. The
  app works without camera permission (use uploaded images or clipboard instead).
- **Error messages** are generic (`"Camera access was blocked"`, `"No image was found on the
clipboard"`) and never include system details, file paths, or internal state.

## Known limitations

- `jsQR` may fail on very low-contrast, heavily distorted, or extremely small codes. The app
  reports “No readable QR code was found” rather than guessing.
- Camera scanning requires a secure context (HTTPS or `localhost`). On insecure origins the camera
  tab shows an error.
- Clipboard image reading is not supported in all browsers (e.g., Firefox as of 2026). The UI
  falls back to a message with guidance to use the file picker.
- The scanner does not read multiple QR codes in one image — only the first one `jsQR` finds.
- No history of scanned codes is kept yet (planned for Phase 1C).

## Verification

Automated tests cover:

- Core `decodeClassicQr`: exact round-trip of generated codes, inversion handling, blank images,
  and dimension validation.
- Web scan adapters: unit tests for `decodeImageFile` and `decodeVideoFrame` with mocked
  canvas/video elements (pending — integration tests for full user flows).
- Manual verification: exported PNGs from the generator were decoded with OpenCV's independent
  `QRCodeDetector` in a real browser session.

These tests prove payload round-trip with the same decoder used in production. They do not
guarantee that every physical QR code in every lighting condition will scan successfully.

## Future work

- Multi-code detection in a single image.
- Readability score or quality indicator.
- Batch scanning and history (Phase 1C).
- Drag-and-drop onto the main view (currently only via the scan modal).
