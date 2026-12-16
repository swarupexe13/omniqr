# Changelog

All notable changes to this project are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project
intends to use [Semantic Versioning](https://semver.org/spec/v2.0.0.html) after its first public
package release.

## [Unreleased]

### Planned

- Structured QR presets, image and camera scanning, local history, and settings.
- Authenticated encryption for OmniQR Secure.
- Artistic, image-based, colour, and multi-frame encodings.

## [0.1.0] — 2026-12-16

### Added

- Local-first React and TypeScript web application.
- Text and URL input with live Classic QR preview.
- Error-correction levels L, M, Q, and H.
- PNG export at 512, 1024, and 2048 px, plus SVG export.
- Framework-independent core package for matrix generation, SVG rendering, and raster output.
- Independent jsQR round-trip tests and finder-pattern checks.
- Responsive light/dark interface and keyboard-accessible controls.
- Initial architecture, threat model, protocol note, decision records, governance, and roadmap.
- CI workflow for formatting, linting, type checking, tests, and production build.

### Security

- No content uploads, analytics, accounts, or server dependency.
- SVG metadata does not include the encoded payload.
- Render colours are restricted to validated hex values; SVG text is escaped.
