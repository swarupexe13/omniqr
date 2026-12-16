# Phase 5 research: colour barcode prior art

Status: research note (no implementation commitment).
Date: 2026-12-16.

This note reviews published work on colour QR codes to ground the roadmap item "colour barcode
research and a versioned custom protocol". Nothing here is implemented in OmniQR; the conclusion
below explains what would have to be true before any colour mode ships.

## What the literature shows

### Capacity gains are real, but they come with a custom decoder

- **HiQ — Yang, Xu, Deng, Loy, Lau** ("Robust and Fast Decoding of High-Capacity Color QR Codes
  for Mobile Applications", arXiv:1704.06447). HiQ splits data across several monochrome QR
  "layers" printed in different colourants and recovers each layer's bits with learned colour
  classifiers (QDA/SVM). Their own dataset (CUHK-CQRC, 5,390 phone-captured high-density samples)
  exists because decoding high-density colour codes under real lighting is genuinely hard.
- **Per-channel encoding — Bulan et al.** ("Color QR Codes: Increased Capacity Via Per-Channel
  Data Encoding and Interference Cancellation", 2011). Embeds one payload per C/M/Y channel with
  interference cancellation. Works in controlled capture; relies on custom decoding.
- **Multiplexing approaches** — Electronics Letters 2022 ("Research on multiplexed colour QR code
  with direct readability") and Physica Scripta 2024 ("Optimized data management with color
  multiplexing in QR codes") combine a directly readable plain code with hidden layered codes via
  colour ratios or optical filtering.

### The failure modes are physical, not just algorithmic

The HiQ papers name three chromatic distortion classes that any colour mode must survive:

1. **Cross-channel colour interference (CCI)** — print colourants bleed across camera channels.
2. **Illumination variation** — the same code reads differently under incandescent vs outdoor
   light; colour clusters shift.
3. **Cross-module interference (CMI)** — at high density, neighbouring modules' colourants contaminate
   each other's centres, making per-module colour sampling unreliable.

### Standard scanners will not read colour modes

No surveyed work is readable by ordinary QR scanners when data lives in the colour dimension.
The directly readable variants (multiplexing with a plain layer) keep a monochrome fallback — which
is precisely the pattern OmniQR's compatibility rules would require.

## Consequences for OmniQR

1. **A colour mode is a custom protocol with a custom decoder**, not a rendering tweak. It cannot
   reuse jsQR/zxing for the colour dimension and cannot claim standard compatibility for the
   coloured part.
2. **Any shipped mode needs a monochrome fallback layer** (plain QR carrying the same or essential
   payload), matching the "direct readability" pattern in the multiplexing literature.
3. **Evidence bar**: a colour mode would need reproducible decode success rates across lighting
   and devices — the kind of dataset HiQ had to build — before any compatibility or capacity claim.
   Our current no-fabrication rule means: research only until such evidence exists.
4. **Protocol design direction** (for the future "versioned custom protocol" item, if ever
   pursued): magic + version + layer table, monochrome layer decodable by standard scanners,
   colour layers additive, and an explicit "experimental" label in every UI that emits it.

## Sources

- https://arxiv.org/abs/1704.06447 (HiQ, v3 2018)
- https://staff.ie.cuhk.edu.hk/~ccloy/files/icip_2016_qr.pdf (HiQ predecessor, ICIP 2016)
- https://hajim.rochester.edu/ece/sites/gsharma/papers/BulanColorQRCodes_CIC2011.pdf (Bulan et al. 2011)
- https://ietresearch.onlinelibrary.wiley.com/doi/full/10.1049/ell2.12433 (multiplexed colour QR, 2022)
- https://iopscience.iop.org/article/10.1088/1402-4896/ad729f (colour multiplexing, Physica Scripta 2024)
- https://dl.acm.org/doi/10.1145/3749859.3749875 (visual two-layer QR, 2025)
