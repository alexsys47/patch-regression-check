# Patch Regression Check

Check source files and compare test reports locally. [Open the free validator](https://alexsys47.github.io/patch-regression-check/) and paste code, select files, or open a ZIP archive. The browser version requires no account and makes no network requests to process your input.

## Browser checks

- Scan text source for merge conflicts and common formatting issues.
- Check JavaScript, JSON and XML syntax. Other languages receive text checks. Source code is never executed.
- Inspect UTF-8 text files inside ZIP archives. Dependency folders, unsupported file types, and unreadable entries are listed separately. ZIP files are capped at 20 MiB, with a 4 MiB limit per source file and a 40 MiB limit for a batch.
- Compare complete JUnit XML, Playwright JSON, Jest/Vitest JSON, or pytest-json-report runs. Combine reports from distinct test shards. Reports with duplicate test identities are flagged.
- Identify new failures, missing and skipped tests, Playwright flakiness, recovered tests, and configurable slowdowns. Search results or export all findings to JSON or CSV.

For the offline browser version, open `docs/index.html` from the source checkout with a current browser. The JavaScript parser is the bundled MIT-licensed [Acorn 8.18.0](docs/vendor/ACORN-LICENSE.txt).

## Run the demo

Use Python 3.10 or later.

```sh
python3 regression_check.py examples/baseline.xml examples/regressed.xml
python3 regression_check.py examples/baseline.xml examples/repaired.xml
python3 -m unittest discover -s tests
```

Each comparison writes JSON to standard output. Exit code `0` means no new regression was detected, `1` means the report contains regressions, and `2` means a report could not be read or interpreted. Existing failures appear in their own list so a comparison can distinguish a new defect from an unresolved one.

Inputs are UTF-8 JUnit XML files, each up to 4 MiB. A test is identified by its class name and test name. Empty reports, duplicate identities, conflicting outcomes, and document type declarations are rejected. Use reports from equivalent test suites and environments when reviewing a change.

The commands run locally with no dependencies beyond Python. The examples contain synthetic test cases.

## Support the project

Star the repository from its GitHub page if the tool helped you. Use the [review request form](https://github.com/alexsys47/patch-regression-check/issues/new?template=review-request.yml) to discuss a separate assisted review. Keep public issues limited to synthetic examples. The maintainer confirms scope and any cost before work begins.

## Report an issue

For tool issues and suggestions, provide expected behavior and a minimal synthetic reproduction. Share confidential code and reports only through a private channel you control.

Use [private vulnerability reporting](SECURITY.md) for a security issue affecting this project.
