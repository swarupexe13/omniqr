# Changelog

All notable changes to this project are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project
intends to use [Semantic Versioning](https://semver.org/spec/v2.0.0.html) after its first public
package release.

## [Unreleased]

### Planned

- Image and camera scanning, local history, and settings.
- PDF export.
- Authenticated encryption for OmniQR Secure.
- Artistic, image-based, colour, and multi-frame encodings.
- CLI and SDK packages.

## [0.2.0] — 2026-12-16

### Added

- Structured Wi-Fi, contact (vCard 3.0), email, SMS, phone, location, and calendar presets.
- Framework-independent payload builders with validation, escaping, and UTF-8-safe line folding.
- Payload inspector for viewing the exact content before export.
- Clear error states and warnings for sensitive fields such as Wi-Fi passwords.
- Core tests for exact payloads, escaping, folding, validation, and independent jsQR round-trips.
- Web tests for preset forms, validation messages, and mode switching.
- Structured preset format documentation.

### Security

- Structured presets remain plain, unencrypted QR content; the UI says so.
- Wi-Fi passwords and contact details are explicitly described as readable by anyone who scans the
  code.
- Validation messages never echo the entered field value.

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
