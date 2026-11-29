# Patch Regression Check

Compare JUnit reports from before and after a code change with one offline command. The tool detects new failures, tests that were removed, and passing tests that are now skipped.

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

## Report an issue

For tool issues and suggestions, provide expected behavior and a minimal synthetic reproduction. Share confidential code and reports only through a private channel you control.

To ask about reviewing a pair of JUnit reports, use the [review request form](https://github.com/alexsys47/patch-regression-check/issues/new?template=review-request.yml). Keep the request public-safe. A maintainer will confirm the scope and any cost before work starts.
