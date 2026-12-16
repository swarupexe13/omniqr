# Contributing to OmniQR

Thank you for considering a contribution. This project values correctness, clear limits, and
maintainability over feature count.

## Before you begin

- Read the [threat model](docs/security/threat-model.md) before changing input, export, decoding,
  or anything security-sensitive.
- Open an issue for substantial features or protocol changes so the approach can be agreed first.
- Never include real credentials, private keys, personal data, or sensitive QR payloads in issues,
  tests, screenshots, or commits.
- Do not add a feature that is only a mock, a placeholder success state, or an unverified
  scannability claim.

## Local setup

```bash
git clone https://github.com/swarupexe13/omniqr.git
cd omniqr
npm install
npm run dev
```

Node.js 22.12 or newer is required.

## Checks

Run the complete suite before opening a pull request:

```bash
npm run check
```

This includes Prettier, ESLint, TypeScript, tests, and the production build. Focused commands are
documented in [README.md](README.md).

## Tests

- New encoding behaviour needs a round-trip test.
- Any lossless output must reconstruct the original bytes exactly.
- Use an independent decoder where relevant; do not only test against the encoder's own output.
- Failure paths matter: empty input, oversized input, malformed images, bad passwords, and
  corrupted payloads should fail safely and predictably.
- UI changes need an accessible name, keyboard path, and a test when the behaviour is non-trivial.
- Do not fabricate benchmarks or compatibility claims. Include hardware, dataset, and method if
  you report measurements.

## Code style

- TypeScript strict mode is required.
- Keep the encoding core independent of React, UI, and server frameworks.
- Prefer existing dependencies and standards over new custom implementations.
- Keep exports deterministic; no timestamps or random metadata in files unless specified.
- Do not log payloads or secrets.
- Keep changes focused and reviewable.

## Commits and pull requests

Use clear, imperative commit messages, for example:

```text
feat(core): add versioned payload envelope
fix(web): preserve quiet zone in small exports
docs(security): clarify offline password limits
```

A pull request should explain:

1. The problem and the change.
2. User-visible behaviour.
3. Tests and measurements run.
4. Security/privacy implications.
5. Known limitations.

By contributing, you agree that your contribution is licensed under the Apache License 2.0.

## Code of conduct

Participation is governed by [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md). Report unacceptable
behaviour privately to the maintainers through GitHub.
