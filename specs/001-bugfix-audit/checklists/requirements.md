# Requirements Quality Checklist — 001-bugfix-audit

Reviewer-owned checklist (Spec Kit `checklist` output). Items test the quality of the
requirements, not implementation status. Markers are intentionally left unchecked; only a
reviewer may tick them. The user's brief explicitly authorised autonomous execution of the
implementation while this checklist remains a review artifact.

- [ ] CHK001 Are byte capacities and limits quantified for each recovery level? (FR-001/002)
- [ ] CHK002 Is "never truncate" stated as a verifiable invariant? (FR-001, SC-002)
- [ ] CHK003 Are multilingual/emoji and boundary inputs explicitly in scope? (Edge Cases)
- [ ] CHK004 Does the over-capacity requirement name concrete remediation options? (FR-003)
- [ ] CHK005 Are protected QR structures enumerated for artistic rendering? (FR-004)
- [ ] CHK006 Is automatic fallback behaviour specified for unreadable artistic candidates? (FR-005)
- [ ] CHK007 Is "verified exported artifact" defined by an independent decoder? (SC-001/004)
- [ ] CHK008 Are Mode A and Mode B distinguished by user-visible behaviour and security props? (FR-007–009)
- [ ] CHK009 Is it explicit that plaintext/password must not appear in links or logs? (FR-007, FR-015)
- [ ] CHK010 Is the too-large-for-link failure behaviour specified without truncation? (FR-008)
- [ ] CHK011 Does the event requirement name required RFC 5545 components/properties? (FR-010)
- [ ] CHK012 Are time-zone/DST and all-day semantics unambiguous? (FR-010, acceptance scenarios)
- [ ] CHK013 Is the no-universal-camera-claim constraint captured? (FR-011)
- [ ] CHK014 Is the pipeline's single-source-of-truth payload requirement measurable? (FR-012)
- [ ] CHK015 Are mobile reachability and overflow measurable success criteria? (SC-004)
- [ ] CHK016 Are unverified physical-device paths explicitly acknowledged? (SC-005)
- [ ] CHK017 Are assumptions about unlock-page hosting and larger payload transfer recorded? (Assumptions)
- [ ] CHK018 Are error-message safety and non-leakage requirements stated? (FR-015)
