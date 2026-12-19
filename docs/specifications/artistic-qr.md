# Artistic QR — local image embedding

Status: **Implemented** (CPU-only local pipeline) \
Scope: cover-image upload, presets, blending controls, optional encryption, verified PNG/SVG/PDF export, in-app scanning

## What this is

Artistic QR embeds a user-supplied cover image inside a standard QR symbol while keeping its
functional patterns intact. It is a **visual treatment of the same payload**, not a new payload
format: standard content remains ordinary QR text, and encrypted content uses the same
`omniqrsec:` envelope as OmniQR Secure. The QR image can therefore be read by any ordinary scanner
that can resolve the kept modules; an encrypted payload still requires OmniQR (or a compatible
decryptor) to unlock.

Everything runs locally in the browser tab. No image, password, or payload is uploaded, and no
paid image-generation service or GPU is used.

## Pipeline

1. **Validate** the payload, output size, render settings, and cover-image file.
2. **Decode the cover image** locally in the browser to RGBA pixels. Accepted types are PNG,
   JPEG, and WebP, up to 5 MB. The longest edge is scaled down to at most 512 px before
   compositing to bound CPU and memory use. Animated images are treated as a still frame.
3. **Optional encryption**: if a password is supplied, the payload is encrypted with the
   OmniQR Secure v1 envelope (AES-256-GCM + Argon2id) before encoding. Password confirmation is
   required and all existing capacity checks apply to the encrypted result.
4. **Render candidates** in the framework-independent core (`renderArtisticQr`):
   - Encode the exact payload with forced UTF-8 byte mode and version selection 1–40.
   - Rasterise the matrix at the requested square output size with a four-module quiet zone.
   - Composite the cover image only inside the QR module span, skipping protected modules.
   - Decode the final composited pixels with the independent `jsQR` decoder and require the
     decoded text to equal the exact payload.
5. **Fallback if unreadable**: try the requested recovery level first, then H; at each level try
   the requested configuration and then progressively smaller image scales (×0.8, ×0.65, ×0.5
   and safe capped scales). The interface reports every automatic adjustment. If no candidate
   verifies, generation fails with `ARTISTIC_FAILED` and nothing is exported.
6. **Preview and export**: the verified raster is the preview. PNG export re-renders at the
   chosen output size (512/1024/2048 px) and re-verifies before saving. SVG export embeds that
   verified PNG raster in a standalone SVG at the same dimensions. PDF export embeds the
   verified raster in an A4 PDF. If any export verification fails, no file is downloaded and no
   history entry is recorded.

## Protected patterns

The compositor never changes the four-module quiet zone or the module interiors of:

- the three 7×7 finder patterns and their one-module separators;
- the timing patterns (row and column 6);
- the 5×5 alignment patterns for versions 2 and above, at every standard position;
- the two 6×9 / 6×9 format-information areas;
- the 6×3 version-information areas for versions 7 and above.

Pixels on protected modules are copied from the base QR raster even if the image rectangle
covers them. The image may still be blended into the remaining data/error-correction modules
inside the symbol span.

## Controls and limits

- **Presets**: `clean` (rounded contained image), `badge` (circular centre crop with a light
  halo), and `duotone` (luminance mapped to the QR ink/paper palette).
- **Defaults**: image scale 20% of QR width, centred, corner radius 10%, opacity 100%.
- **UI ranges**: scale 5–50%, corner radius 0–50%, offsets −20% to +20%, opacity 20–100%,
  optional password with confirmation.
- **Output sizes**: 512, 1024, or 2048 px square.
- Values outside the core's accepted ranges are rejected with `INVALID_OPTIONS`; oversized or
  wrong-type image files are rejected before decoding with a clear message.
- Compatibility text is generated from the actual payload: standard payloads, Mode A
  smartphone unlock links, and OmniQR-only encrypted envelopes are distinguished in the UI.

## Honest compatibility and security notes

- Verification proves that the rendered pixels decode to the exact payload with `jsQR`; real
  browser E2E exports are also decoded with the independent ZXing-C++ decoder. This does not
  guarantee every camera, print process, lens, or scanner app will read the code. Print and
  physical-device testing remain necessary.
- High-contrast, simple cover images and the default scale are the safest choices. Very busy or
  low-contrast covers may trigger a readable smaller-scale fallback or fail closed.
- Embedded content is still a QR code: anyone who obtains the image can scan it. Without a
  password it is not confidential; with a password the envelope is confidential but the fact
  that it is encrypted is visible from the payload prefix.
- Canvas/ImageVault research (invisible image containers) remains future research and is not
  part of this feature.
