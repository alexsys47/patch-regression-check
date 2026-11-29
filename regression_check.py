"""Compare two UTF-8 JUnit reports using only the Python standard library."""

import argparse
import json
import sys
from pathlib import Path
from xml.etree import ElementTree as ET

MAX_REPORT_BYTES = 4 * 1024 * 1024
PROBLEMS = {"failure", "error"}
STATUS_TAGS = PROBLEMS | {"skipped"}


class ReportError(ValueError):
    """The report cannot be compared reliably."""


class ReportTreeBuilder(ET.TreeBuilder):
    def doctype(self, name, pubid, system):
        raise ReportError("document type declarations are unsupported")


def read_report(path):
    with path.open("rb") as stream:
        raw = stream.read(MAX_REPORT_BYTES + 1)
    if len(raw) > MAX_REPORT_BYTES:
        raise ReportError("report exceeds 4 MiB")
    parser = ET.XMLParser(target=ReportTreeBuilder())
    root = ET.fromstring(raw.decode("utf-8-sig"), parser=parser)
    if root.tag not in {"testsuites", "testsuite"}:
        raise ReportError("expected a JUnit testsuites or testsuite root")

    cases = {}
    suites = [root]
    while suites:
        suite = suites.pop()
        for node in suite:
            if node.tag in {"testsuites", "testsuite"}:
                suites.append(node)
            elif suite.tag == "testsuite" and node.tag == "testcase":
                key = (node.get("classname", ""), node.get("name", ""))
                if not key[1].strip():
                    raise ReportError("test case has no name")
                if key in cases:
                    raise ReportError("duplicate class and test name")
                outcomes = {child.tag for child in node if child.tag in STATUS_TAGS}
                if len(outcomes) > 1:
                    raise ReportError("test case has conflicting outcomes")
                cases[key] = next(iter(outcomes), "passed")
    if not cases:
        raise ReportError("report contains no named test cases")
    return cases


def compare(baseline, candidate):
    """Return changes in test coverage and outcomes, ordered by test identity."""
    changes = {
        "new_failures": [],
        "lost_passes": [],
        "missing": [],
        "added": [],
        "recovered": [],
        "existing_failures": [],
    }
    for classname, name in sorted(baseline.keys() | candidate.keys()):
        key = (classname, name)
        before, after = baseline.get(key), candidate.get(key)
        case = {"class": classname, "name": name, "before": before, "after": after}
        if after is None:
            changes["missing"].append(case)
            continue
        if before is None:
            changes["added"].append(case)
        if after in PROBLEMS:
            category = "existing_failures" if before in PROBLEMS else "new_failures"
            changes[category].append(case)
        elif before == "passed" and after == "skipped":
            changes["lost_passes"].append(case)
        elif before in PROBLEMS and after == "passed":
            changes["recovered"].append(case)

    regressed = any(changes[name] for name in ("new_failures", "lost_passes", "missing"))
    return {
        "schema": "junit-regression-comparison/v1",
        "status": "regression" if regressed else "no_regression",
        "baseline_tests": len(baseline),
        "candidate_tests": len(candidate),
        **changes,
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline", type=Path)
    parser.add_argument("candidate", type=Path)
    args = parser.parse_args(argv)
    reports = {}
    for arg in ("baseline", "candidate"):
        try:
            reports[arg] = read_report(getattr(args, arg))
        except (ReportError, ET.ParseError, UnicodeError, OSError) as error:
            print(f"{arg}: {error}", file=sys.stderr)
            return 2
    result = compare(**reports)
    print(json.dumps(result, indent=2))
    return 1 if result["status"] == "regression" else 0


if __name__ == "__main__":
    raise SystemExit(main())
