# Security Policy

## Supported versions

Only the latest release gets fixes.

## Reporting a vulnerability

Please report it privately through GitHub: the repository's Security tab, then "Report a vulnerability". Do not open
a public issue for a security problem. I aim to reply within 7 days.

Useful details: the version, your operating system, the steps to reproduce and what you expected.

## What matters most here

- The API key. It is stored only with Electron `safeStorage` and must never appear in logs, exports or recordings.
- Camera use. The camera must stay off until the consent screen is accepted, and Esc or Stop must turn it off.
- Network. The app should contact no host other than the SmartSpectra SDK's own service. See `docs/CONSENT.md`.
