import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const target = process.argv[2] || new URL("../docs/index.html", import.meta.url).href;
const profile = await mkdtemp(join(tmpdir(), "patch-check-tests-"));
const chrome = spawn(process.env.CHROME_BIN || "google-chrome", [
  "--headless=new", "--no-first-run", "--disable-dev-shm-usage", "--remote-debugging-pipe",
  "--user-data-dir=" + profile, "about:blank"
], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
const exit = new Promise((resolve) => {
  chrome.once("exit", resolve);
  chrome.once("error", resolve);
});
chrome.stdio[3].on("error", () => {});
let id = 0;
let pending = "";
let scope;
const requests = new Map();
const network = [];
const errors = [];

function cdp(method, params = {}, sessionId) {
  const next = ++id;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      requests.delete(next);
      reject(new Error("Browser timeout for " + method));
    }, 10000);
    requests.set(next, { resolve, reject, timer });
    chrome.stdio[3].write(JSON.stringify({ id: next, method, params, sessionId }) + "\0");
  });
}

chrome.stdio[4].on("data", (chunk) => {
  pending += chunk;
  while (pending.includes("\0")) {
    const split = pending.indexOf("\0");
    const payload = JSON.parse(pending.slice(0, split));
    pending = pending.slice(split + 1);
    if (payload.method === "Network.requestWillBeSent") network.push(payload.params.request.url);
    if (payload.method === "Runtime.exceptionThrown") errors.push(payload.params.exceptionDetails.text);
    const request = requests.get(payload.id);
    if (!request) continue;
    clearTimeout(request.timer);
    requests.delete(payload.id);
    if (payload.error) request.reject(new Error(payload.error.message));
    else request.resolve(payload.result);
  }
});

async function run(fn, input = null) {
  const answer = await cdp("Runtime.evaluate", {
    expression: "(" + fn.toString() + ")(" + JSON.stringify(input) + ")",
    returnByValue: true,
    awaitPromise: true
  }, scope);
  assert.ok(!answer.exceptionDetails, answer.exceptionDetails?.exception?.description);
  return answer.result.value;
}

async function eventually(read) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (await run(read)) return;
    await delay(125);
  }
  assert.equal(await run(read), true);
}

const fixture = execFileSync(process.env.PYTHON || "python3", ["-B", "-c",
  "import sys,zipfile,io\n"
  + "s=io.BytesIO()\n"
  + "with zipfile.ZipFile(s,'w') as z:\n"
  + " z.writestr('src/bad.json','{\"missing\":}',compress_type=zipfile.ZIP_DEFLATED)\n"
  + " z.writestr('src/valid.js','const value = 2;',compress_type=zipfile.ZIP_STORED)\n"
  + " z.writestr('node_modules/ignored.js','broken',compress_type=zipfile.ZIP_STORED)\n"
  + " z.writestr('../outside.py','unsafe',compress_type=zipfile.ZIP_STORED)\n"
  + "sys.stdout.buffer.write(s.getvalue())"]).toString("base64");

try {
  const { targetId } = await cdp("Target.createTarget", { url: "about:blank" });
  ({ sessionId: scope } = await cdp("Target.attachToTarget", { targetId, flatten: true }));
  await cdp("Runtime.enable", {}, scope);
  await cdp("Network.enable", {}, scope);
  await cdp("Page.navigate", { url: target }, scope);
  await eventually(() => Boolean(document.readyState === "complete" && globalThis.PatchCheck && globalThis.acorn));
  await delay(500);
  const requestCount = network.length;

  await run(() => document.getElementById("example-source").click());
  await eventually(() => document.getElementById("table-body").innerText.includes("invalid-json"));
  const invalidJS = await run(() => PatchCheck.checkText("const broken = {", "bad.js").findings[0]?.rule);
  assert.equal(invalidJS, "invalid-javascript");

  await run((data) => {
    const controller = new DataTransfer();
    controller.items.add(new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], "project.zip"));
    document.getElementById("code").value = "";
    document.getElementById("files").files = controller.files;
    document.getElementById("source").requestSubmit();
  }, fixture);
  await eventually(() => {
    const rows = document.getElementById("table-body").innerText;
    return rows.includes("invalid-json") && rows.includes("zip-path") && rows.includes("node_modules/ignored.js");
  });
  const zip = await run(async (data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const good = await PatchCheck.sourceFiles([new File([bytes], "fixture.zip")]);
    bytes[30 + 12] ^= 0x04;
    const bad = await PatchCheck.sourceFiles([new File([bytes], "damaged.zip")]);
    return { files: good.reports.length, skipped: good.skipped.length, rejected: bad.skipped.some((x) => x.rule === "zip-read") };
  }, fixture);
  assert.deepEqual(zip, { files: 2, skipped: 2, rejected: true });

  await run(() => {
    document.getElementById("reports-mode").click();
    document.getElementById("example-reports").click();
  });
  await eventually(() => document.getElementById("table-body").innerText.includes("checkout"));
  const internals = await run(() => {
    const r = PatchCheck;
    const jest = (status) => JSON.stringify({ testResults: [
      { name: "cart.test.js", assertionResults: [{ fullName: "cart total", status, duration: 50 }] }
    ] });
    const pytest = JSON.stringify({ tests: [{ nodeid: "x.py::test_name", outcome: "xfailed", call: { duration: .1 } }] });
    const playwright = JSON.stringify({ config: {}, suites: [{ specs: [
      { id: "t1", title: "cart", file: "spec.js", tests: [{ projectName: "chrome", status: "flaky", results: [{ duration: 201 }] }] }
    ] }] });
    const before = r.parseReports([jest("passed"), pytest, playwright]);
    const after = r.parseReports([jest("failed"), pytest, playwright]);
    let duplicate = false;
    let dtd = false;
    try { r.parseReports([jest("passed"), jest("passed")]); } catch { duplicate = true; }
    try { r.parseReports(['<!DOCTYPE testsuite><testsuite><testcase name="a"/></testsuite>']); } catch { dtd = true; }
    const summary = r.compare(before, after);
    return { started: summary.baselineTests, failed: summary.regressions,
      flaky: summary.candidate.flaky, skipped: summary.candidate.skipped,
      duplicate, dtd, csv: r.toCsv([{ file: "=1+1" }], ["file"]) };
  });
  assert.deepEqual(internals, { started: 3, failed: 1, flaky: 1, skipped: 1, duplicate: true, dtd: true, csv: "file\r\n\"'=1+1\"" });
  await run(() => {
    if (document.documentElement.lang === "ru") document.getElementById("language").click();
    document.getElementById("language").click();
  });
  await eventually(() => document.documentElement.lang === "ru");
  await cdp("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: profile });
  await run(() => document.getElementById("json-download").click());
  let exported;
  for (let i = 0; i < 40 && !exported; i += 1) {
    try { exported = JSON.parse(await readFile(join(profile, "patch-regression-check.json"), "utf8")); }
    catch { await delay(125); }
  }
  assert.equal(exported?.regressions, 2);
  await cdp("Emulation.setDeviceMetricsOverride", { mobile: true, deviceScaleFactor: 1, width: 390, height: 844 }, scope);
  await eventually(() => document.documentElement.scrollWidth <= 390);
  const uploaded = network.slice(requestCount).filter((url) => !url.startsWith("blob:"));
  assert.deepEqual(uploaded, []);
  assert.deepEqual(errors, []);
  console.log("Browser checks passed: pasted code, JavaScript syntax, ZIP integrity, report formats, Russian UI, and no network after load.");
} finally {
  chrome.kill();
  await Promise.race([exit, delay(2000)]);
  await rm(profile, { recursive: true, force: true, maxRetries: 12, retryDelay: 125 });
}
