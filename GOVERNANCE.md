# Governance

OmniQR is currently an early-stage, maintainer-led project.

## Decision making

- Routine changes are reviewed through pull requests.
- Architectural, protocol, or security-significant changes are recorded as decision records in
  [`docs/decisions`](docs/decisions/) and should be discussed in an issue first.
- Maintainers seek consensus, but a maintainer makes the final call when consensus is not reached.
- Security and correctness take priority over feature velocity and visual appeal.
- Custom protocols and encryption formats must be versioned, documented, and reviewed before they
  are declared stable.

## Maintainers

Maintainers are listed in the repository's GitHub collaborators and are responsible for reviews,
releases, security coordination, and the code of conduct. There is no formal maintainer election
process yet. As the contributor base grows, this document should be revised with explicit
eligibility, review, and removal criteria.

## Releases

- Semantic versioning is intended for published components after the first package release.
- Custom encoding formats are versioned independently from the application.
- A release requires passing CI, a review of security/privacy changes, and an updated changelog.
- No public deployment or package publication happens without explicit maintainer approval.

## Conflict of interest

Maintainers should disclose material commercial or personal interests that could affect project
decisions and recuse themselves from related decisions where appropriate.

## Changes to governance

Governance changes require a public issue or pull request, a reasonable review period, and
maintainer approval.
