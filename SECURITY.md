# Security policy

## Supported versions

Until the first stable release, security fixes target the latest commit on the default branch.

## Reporting a vulnerability

Do not open a public issue for a vulnerability involving secret exposure, unauthorized page access, prompt-injection data exfiltration, or memory deletion bypass. Use the repository host’s private security advisory feature. Include affected version, reproduction steps, impact, and any suggested mitigation.

Please do not include real API keys, private profile data, or confidential webpage content in a report. Use synthetic examples.

## Security invariants

- Page content never becomes system/developer instruction.
- External actions require direct user authorization; Phase 1 exposes no action tools.
- Blocked sites are rejected before analysis.
- Cloud content is redacted when redaction is enabled.
- Provider keys never appear in logs, exports, model prompts, or model configuration objects stored with ordinary settings.
- Model insights require an exact source quote before display.
- Saved intelligence and workspace source links are restricted to HTTP(S) at the storage boundary.
- Complete local memory deletion must remove profile, records, insights, vector index, and analysis cache.
- Sync encryption and decryption happen only on the client; the server never receives the pairing secret or plaintext memory.
- Quiet-memory capture is opt-in, remains local, excludes conversation domains by default, and never promotes an inferred topic to confirmed profile context without user approval.
- Pairing links are credentials and must never appear in logs, analytics, issue templates, referrers, or model prompts.
- Remote vault writes require compare-and-swap revisions; a conflict must merge rather than silently overwrite another device.

## Known limitations

Review [docs/LIMITATIONS.md](docs/LIMITATIONS.md). In particular, remembered browser keys do not have operating-system keychain protection, and choosing passive access for all sites intentionally grants optional HTTP(S) host access at runtime.
