# Photo codes

## Phone camera

The default camera mode uses standard QR byte encoding and a four-module white margin.
Corner placement preserves the whole photograph. Blend centre-crops it and adjusts
luminance around module centres while keeping function patterns clear. Before saving, the
app checks a smaller render and the exact PNG with jsQR. It offers JPEG only when the
encoded JPEG also reads correctly. The browser test checks all corners and the blend
PNG with ZXing. These checks cannot guarantee every physical camera or lighting condition.

## Hidden mode (OMP1)

OmniQR embeds a UTF-8 message in the pixels of a still image. This format works through
**Scan → Upload image** and **From clipboard**. It has no visible finder patterns. The live
camera path and standard camera QR readers cannot decode it. For printed material use a classic
or artistic QR.

## Preparation and layout

The app accepts the scanner's image types up to 20 MiB, rasterizes a still frame in browser
canvas colour space, and scales the longest edge down to 1,600 pixels if needed. Exporting a
fresh image drops source metadata. Existing readable codes are rejected as covers.

Both methods write ASCII `OMP1`, a two-byte unsigned payload length, a four-byte CRC32 of the
payload and the payload itself. Integers and bit order are big-endian. The UTF-8 payload limit
is 2,953 bytes or the picture's capacity, whichever is smaller. This is an application limit.
The checksum detects accidental damage. Anyone can read, replace or remove this data.

- **Subtle PNG** visits row-major pixels grouped by pixel index modulo 64, in ascending
  remainder order. It skips nonopaque pixels and writes the low bit of each R, G and B byte.
  Capacity in bytes is floor(3 × opaque pixels / 8) minus ten header bytes. Changes are measured
  against the prepared image. Keep the exported PNG intact.
- **Photo sharing** composites transparency onto white. Divide the full 8 × 8 blocks in
  row-major order into three equal regions, discarding leftover blocks. Each region stores one
  copy of the frame. Quantize the (2, 1) luminance cosine coefficient to a multiple of 32 whose
  parity matches the bit. The reader votes per bit across the three copies. Capacity in bytes
  is floor(full blocks / 24) minus ten. Some smooth areas can show texture.

The writer decodes each actual output blob and compares the complete text before making the
file available. PNG verification is required. The optional JPEG uses browser quality 0.82.
Resizing, rotation, cropping, colour conversion, screenshots and chat app compression can break
either method. Send the image as an original file. No specific messaging service is guaranteed.

## Reproduction

Run the web tests for `photoCode.test.ts` and `ScanView.test.tsx`. The browser flow
`flow_photo_code` in `e2e/run_e2e.py` uses a generated 600 × 600 cover and checks both PNG
methods, the downloaded JPEG and a 0.75 quality JPEG conversion of the sharing PNG. It checks
that the unmarked cover gives no result. These tests do not simulate a camera or guarantee
arbitrary JPEG re-encoding.
