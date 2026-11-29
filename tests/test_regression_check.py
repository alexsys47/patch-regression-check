import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "regression_check.py"
EXAMPLES = ROOT / "examples"


class RegressionCheckTests(unittest.TestCase):
    def run_check(self, candidate):
        return subprocess.run(
            [sys.executable, "-B", str(SCRIPT), str(EXAMPLES / "baseline.xml"), str(candidate)],
            capture_output=True, text=True, check=False,
        )

    def test_reports_failures_skips_and_missing_tests_separately(self):
        result = self.run_check(EXAMPLES / "regressed.xml")
        self.assertEqual(result.returncode, 1, result.stderr)
        report = json.loads(result.stdout)
        self.assertEqual(report["new_failures"][0]["name"], "test_applies_discount")
        self.assertEqual(report["lost_passes"][0]["name"], "test_rounds_total")
        self.assertEqual(report["missing"][0]["name"], "test_rejects_negative_count")
        self.assertEqual(report["existing_failures"][0]["name"], "test_old_currency")

    def test_repaired_against_baseline(self):
        result = self.run_check(EXAMPLES / "repaired.xml")
        self.assertEqual(result.returncode, 0, result.stderr)
        report = json.loads(result.stdout)
        self.assertEqual(report["recovered"][0]["name"], "test_old_currency")
        self.assertEqual(report["added"][0]["name"], "test_new_currency")

    def test_uncertain_reports_fail_closed(self):
        test_case = '<testcase classname="C" name="test_one"/>'
        bad_reports = (
            "<testsuite/>",
            f"<testsuite>{test_case}{test_case}</testsuite>",
            '<testsuite><testcase name="x"><error/><skipped/></testcase></testsuite>',
            f'<!DOCTYPE testsuite [<!ENTITY x "sample">]><testsuite>{test_case}</testsuite>',
            f"<other>{test_case}</other>",
            "<testsuite>",
        )
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "synthetic.xml"
            for content in bad_reports:
                with self.subTest(content=content):
                    path.write_text(content, encoding="utf-8")
                    result = self.run_check(path)
                    self.assertEqual(result.returncode, 2, result.stderr)
                    self.assertEqual(result.stdout, "")


if __name__ == "__main__":
    unittest.main()
