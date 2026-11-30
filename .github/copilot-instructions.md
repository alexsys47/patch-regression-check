# Copilot instructions for Patch Regression Check

- Work only in this public repository; do not request access to unrelated private repositories, user data, API credentials or customer source code.
- Preserve the free offline-first validator. Never execute submitted source code or transmit submitted files, reports or archives to an external service. Use synthetic fixtures only.
- Python CLI: `python3 -B -m unittest discover -s tests`. Browser: `node tests/browser_smoke.mjs` (requires Chrome; use `CHROME_BIN` if needed). The browser checks use real browser automation, not merely syntax checks.
- Before changing behavior, reproduce the issue and add a regression test. Distinguish static review from actually executed tests, and report any skipped or failing checks.
- Review parser limits, duplicate test identities, malformed inputs, ZIP integrity and path handling, CSV formula injection, accessibility and offline privacy. Keep dependencies minimal and preserve the MIT license.
- Propose changes on separate branches and pull requests. Do not merge, deploy, change account settings, introduce billing, or loosen security controls without maintainer approval.
- For each task report the affected files, reproducible example, before/after result, test commands, and remaining limitations. Do not claim that an AI review proves correctness.
