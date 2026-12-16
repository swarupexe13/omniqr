# ADR 0001: Web-first, local-first modular monolith

- Status: Accepted
- Date: 2026-12-16

## Context

OmniQR should serve ordinary users without accounts or mandatory cloud services, while remaining
extensible for scanning, encryption, image encoding, and transfer. The available development
hardware is a Windows laptop with no dedicated GPU, and the first milestone is a simple working QR
creator.

## Decision

1. Start with a static React + TypeScript + Vite application.
2. Put encoding and rendering primitives in a separate framework-independent TypeScript core
   package.
3. Do not introduce a backend for Classic QR generation.
4. Use a modular monolith repository. Add a server only when a feature requires server-side
   authority, shared storage, or secure rate limiting.
5. Keep all generation local unless the user explicitly opts into a future online feature.
6. Store no history or sensitive state in Phase 1A.

## Consequences

### Positive

- No hosting, database, account, or privacy burden for the basic feature.
- Low latency and useful offline behaviour after the app is loaded.
- The core can be reused by a future CLI, SDK, or WebAssembly boundary.
- Small attack surface for the initial release.

### Negative

- Some features (dynamic QR, server-enforced password attempt limits, hosted sharing) cannot be
  delivered without a separate optional service.
- Browser capabilities and file APIs must be tested across engines.
- A static-only deployment needs explicit hardening headers at the hosting layer.

## Alternatives considered

- **Backend QR generation first:** rejected for Phase 1 because it adds privacy risk and
  infrastructure without improving correctness.
- **Microservices immediately:** rejected as unnecessary complexity.
- **Native desktop application first:** deferred; a browser gives the broadest initial reach and
  can later be wrapped or complemented by a desktop target.
- **Single giant frontend package:** rejected because the encoding core should remain reusable and
  testable without UI frameworks.
