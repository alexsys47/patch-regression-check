/* Local validation for text, ZIP archives and test reports. */
(() => {
  "use strict";
  const MiB = 1024 * 1024;
  const maxEntry = 4 * MiB;
  const maxArchive = 20 * MiB;
  const maxExpanded = 40 * MiB;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const maxFindings = 50000;
  const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
    let crc = index;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    return crc;
  });
  const ignored = /(^|\/)(\.git|node_modules|vendor|dist|build|__pycache__)(\/|$)/i;
  const sourceExtension = /\.(?:py|js|mjs|cjs|jsx|ts|tsx|json|yml|yaml|md|txt|toml|ini|env|xml|html?|css|scss|sql|sh|bat|ps1|go|rs|c|h|cpp|hpp|cs|java|kt|swift|ruby|rb|php|lua|r|vue|svelte|dart|diff|patch)$/i;
  const sourceName = /(^|\/)(Dockerfile|Makefile|Gemfile|README|LICENSE|\.gitignore|\.editorconfig)$/i;

  function checkText(text, name) {
    const lines = text.split(/\r\n|\n|\r/);
    const findings = [];
    const add = (line, level, rule, message) => {
      if (findings.length < 2000) findings.push({ file: name, line, level, rule, message });
      else if (findings.length === 2000) findings.push({ file: name, level: "warning", rule: "finding-limit",
        message: "More line findings exist. Split this file to inspect all of them." });
      else if (level === "error") findings.push({ file: name, line, level, rule, message });
    };
    let spaces = false;
    let tabs = false;
    let conflict = null;
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const number = i + 1;
      if (/^<{7} .+/.test(line)) conflict = number;
      if (conflict && /^>{7} .+/.test(line)) {
        add(conflict, "error", "merge-conflict", "Merge conflict markers remain");
        conflict = null;
      }
      if (/[ \t]+$/.test(line) && !/\.md$/i.test(name)) {
        add(number, "note", "trailing-space", "Trailing whitespace");
      }
      if (line.length > 160) add(number, "note", "long-line", "Line exceeds 160 characters");
      if (line.trim()) {
        spaces ||= /^ +\S/.test(line);
        tabs ||= /^\t+\S/.test(line);
        if (/^(?=[ \t]*\t)(?=[ \t]* )[ \t]+\S/.test(line) && /\.(py|ya?ml)$/i.test(name)) {
          add(number, "warning", "mixed-indent-line", "Indentation combines tabs and spaces");
        }
      }
    }
    if (conflict) add(conflict, "error", "merge-conflict", "Unclosed merge conflict marker");
    if (spaces && tabs && /\.(py|ya?ml)$/i.test(name)) {
      add(null, "warning", "mixed-indent-file", "File uses both tabs and spaces for indentation");
    }
    if (!text.trim()) add(null, "note", "empty-file", "Empty file");
    if (/\.json$/i.test(name)) {
      try {
        JSON.parse(text);
      } catch {
        add(null, "error", "invalid-json", "Invalid JSON syntax");
      }
    } else if (/\.xml$/i.test(name)) {
      try {
        parseXml(text);
      } catch {
        add(null, "error", "invalid-xml", "Invalid XML or unsupported document type declaration");
      }
    } else if (/\.(?:js|mjs|cjs)$/i.test(name) && globalThis.acorn) {
      const types = /\.mjs$/i.test(name) ? ["module"] : /\.cjs$/i.test(name) ? ["commonjs"] : ["module", "commonjs"];
      let syntax;
      for (const sourceType of types) {
        try {
          globalThis.acorn.parse(text, { ecmaVersion: "latest", sourceType, locations: true });
          syntax = null;
          break;
        } catch (error) {
          syntax = error;
        }
      }
      if (syntax) add(syntax.loc?.line ?? null, "error", "invalid-javascript", syntax.message);
    }
    return { name, lineCount: text ? lines.length - Number(lines.at(-1) === "") : 0, findings };
  }

  function parseXml(text) {
    if (/<\s*!DOCTYPE/i.test(text)) throw new Error("XML document type declarations are unsupported.");
    const doc = new DOMParser().parseFromString(text, "application/xml");
    if (!doc.documentElement || doc.getElementsByTagNameNS("*", "parsererror").length) {
      throw new Error("Invalid XML.");
    }
    return doc.documentElement;
  }

  function safeName(name) {
    return Boolean(name && !name.startsWith("/") && !/^[A-Za-z]:/.test(name)
      && !/[\x00-\x1f\x7f\\]/.test(name) && !name.split("/").includes(".."));
  }

  function zipDirectory(buffer) {
    const view = new DataView(buffer);
    const invalid = () => { throw new Error("Invalid or unsupported ZIP directory."); };
    const u16 = (offset) => view.getUint16(offset, true);
    const u32 = (offset) => view.getUint32(offset, true);
    let end = -1;
    for (let offset = buffer.byteLength - 22; offset >= Math.max(0, buffer.byteLength - 65557); offset -= 1) {
      if (u32(offset) === 0x06054b50 && offset + 22 + u16(offset + 20) === buffer.byteLength) {
        end = offset;
        break;
      }
    }
    if (end < 0 || u16(end + 4) || u16(end + 6)) invalid();
    const count = u16(end + 10);
    const start = u32(end + 16);
    if (count === 65535 || u16(end + 8) !== count || start + u32(end + 12) !== end) invalid();
    if (count > 1500) throw new Error("ZIP contains more than 1,500 entries.");
    const entries = [];
    let pos = start;
    for (let i = 0; i < count; i += 1) {
      if (pos + 46 > end || u32(pos) !== 0x02014b50) invalid();
      const length = u16(pos + 28);
      const next = pos + 46 + length + u16(pos + 30) + u16(pos + 32);
      if (next > end || u16(pos + 34) !== 0) invalid();
      const name = decoder.decode(new Uint8Array(buffer, pos + 46, length));
      const flags = u16(pos + 8);
      const method = u16(pos + 10);
      const compressed = u32(pos + 20);
      const size = u32(pos + 24);
      const crc = u32(pos + 16);
      const local = u32(pos + 42);
      const unixType = (u32(pos + 38) >>> 16) & 0xf000;
      if (local + 30 > start || u32(local) !== 0x04034b50
        || u16(local + 6) !== flags || u16(local + 8) !== method) invalid();
      const data = local + 30 + u16(local + 26) + u16(local + 28);
      if (data + compressed > start) invalid();
      const localName = decoder.decode(new Uint8Array(buffer, local + 30, u16(local + 26)));
      if (localName !== name) invalid();
      entries.push({ name, method, flags, data, compressed, size, unixType, crc });
      pos = next;
    }
    if (pos !== end) invalid();
    return entries;
  }

  async function unpack(buffer, entry) {
    const bytes = new Uint8Array(buffer, entry.data, entry.compressed);
    if (entry.method === 0) {
      if (bytes.length !== entry.size) throw new Error("Incorrect ZIP entry size.");
      return bytes;
    }
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
    const output = new Uint8Array(entry.size);
    let offset = 0;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (offset + value.length > output.length) throw new Error("Incorrect ZIP entry size.");
        output.set(value, offset);
        offset += value.length;
      }
      if (offset !== output.length) throw new Error("Incorrect ZIP entry size.");
      return output;
    } finally {
      await reader.cancel().catch(() => {});
    }
  }

  function checksum(bytes) {
    let value = 0xffffffff;
    for (const byte of bytes) value = (value >>> 8) ^ crcTable[(value ^ byte) & 0xff];
    return (value ^ 0xffffffff) >>> 0;
  }

  async function checkZip(file, remaining, entriesLeft, findingsLeft) {
    if (file.size > maxArchive) throw new Error("ZIP exceeds 20 MiB.");
    const buffer = await file.arrayBuffer();
    const entries = zipDirectory(buffer);
    if (entries.length > entriesLeft) throw new Error("The selected set exceeds 1,500 entries.");
    const skipped = [];
    const reports = [];
    const seen = new Set();
    let expanded = 0;
    let findings = 0;
    for (const entry of entries) {
      const { name, flags, method, size, unixType } = entry;
      if (name.endsWith("/")) continue;
      if (!safeName(name) || seen.has(name)) {
        skipped.push({ file: name, level: "warning", rule: "zip-path", message: "Unsafe or duplicate ZIP path" });
        continue;
      }
      seen.add(name);
      if (ignored.test(name) || (!sourceExtension.test(name) && !sourceName.test(name))) {
        skipped.push({ file: name, level: "note", rule: "zip-skip", message: "Dependency or unsupported file" });
        continue;
      }
      if (flags & 1 || unixType === 0xa000 || (method !== 0 && method !== 8)
        || size > maxEntry || expanded + size > remaining) {
        skipped.push({ file: name, level: "warning", rule: "zip-skip", message: "Encrypted, symlinked, unsupported or over size limit" });
        continue;
      }
      expanded += size;
      try {
        const bytes = await unpack(buffer, entry);
        if (checksum(bytes) !== entry.crc) throw new Error("ZIP checksum mismatch.");
        const text = decoder.decode(bytes);
        if (/\0/.test(text)) throw new Error("Binary source.");
        const report = checkText(text, name);
        reports.push(report);
        findings += report.findings.length;
      } catch {
        skipped.push({ file: name, level: "warning", rule: "zip-read", message: "Unreadable, invalid UTF-8 or failed ZIP integrity check" });
      }
      if (findings + skipped.length > findingsLeft) throw new Error("Too many findings. Check fewer files at a time.");
    }
    return { reports, skipped, expanded, entries: entries.length };
  }

  async function sourceFiles(files) {
    if (files.length > 100) throw new Error("Select up to 100 files.");
    if (files.reduce((total, file) => total + file.size, 0) > maxExpanded) {
      throw new Error("Selected files exceed 40 MiB.");
    }
    const total = { reports: [], skipped: [] };
    let bytes = 0;
    let entries = 0;
    let findings = 0;
    for (const file of files) {
      if (/\.zip$/i.test(file.name)) {
        const result = await checkZip(file, maxExpanded - bytes, 1500 - entries, maxFindings - findings);
        bytes += result.expanded;
        entries += result.entries;
        findings += result.reports.reduce((sum, report) => sum + report.findings.length, result.skipped.length);
        total.reports.push(...result.reports);
        total.skipped.push(...result.skipped);
      } else {
        if (file.size > maxEntry) throw new Error("A source file exceeds 4 MiB.");
        bytes += file.size;
        entries += 1;
        const text = decoder.decode(await file.arrayBuffer());
        if (/\0/.test(text)) throw new Error("Binary files are unsupported. Select UTF-8 text or ZIP.");
        const parsed = checkText(text, file.name);
        findings += parsed.findings.length;
        total.reports.push(parsed);
      }
      if (entries > 1500 || findings > maxFindings || bytes > maxExpanded) {
        throw new Error("The selected set exceeds the limit. Check fewer files at a time.");
      }
    }
    return total;
  }

  function readJUnit(root, add) {
    if (!["testsuites", "testsuite"].includes(root.localName)) throw new Error("Expected a JUnit report.");
    const suites = [root];
    while (suites.length) {
      const suite = suites.pop();
      for (const node of suite.children) {
        if (["testsuites", "testsuite"].includes(node.localName)) {
          suites.push(node);
        } else if (suite.localName === "testsuite" && node.localName === "testcase") {
          const markers = [...node.children].map((child) => child.localName);
          const statuses = [...new Set(markers.filter((mark) => ["failure", "error", "skipped"].includes(mark)))];
          if (statuses.length > 1) throw new Error("A JUnit test has conflicting outcomes.");
          const retried = markers.some((mark) => ["flakyFailure", "flakyError"].includes(mark));
          const name = node.getAttribute("name");
          const rawTime = node.getAttribute("time");
          const time = rawTime?.trim() ? Number(rawTime) * 1000 : null;
          add(node.getAttribute("classname") || "", name, statuses[0] || (retried ? "flaky" : "passed"), time);
        }
      }
    }
  }

  function readJson(data, add) {
    if (Array.isArray(data.tests) && data.tests.some((test) => test?.nodeid)) {
      for (const test of data.tests) {
        const parts = test.nodeid.split("::");
        const times = [test.setup, test.call, test.teardown].map((stage) => stage?.duration);
        const measured = times.filter(Number.isFinite);
        const time = measured.length ? measured.reduce((a, b) => a + b, 0) * 1000 : null;
        const map = { passed: "passed", failed: "failure", error: "error", skipped: "skipped", xfailed: "skipped", xpassed: "flaky" };
        add(parts.shift(), parts.join("::") || test.nodeid, Object.hasOwn(map, test.outcome) ? map[test.outcome] : null, time);
      }
    } else if (Array.isArray(data.testResults)) {
      for (const file of data.testResults) {
        if (file.testExecError || file.status === "failed" && !file.assertionResults?.length) {
          throw new Error("The test runner reported a suite execution error.");
        }
        for (const test of file.assertionResults || []) {
          const map = { passed: "passed", failed: "failure", pending: "skipped", skipped: "skipped",
            todo: "skipped", disabled: "skipped", focused: "skipped" };
          add(file.name || file.testFilePath || "", test.fullName || test.title,
            Object.hasOwn(map, test.status) ? map[test.status] : null, test.duration);
        }
      }
    } else if (Array.isArray(data.suites) && data.config) {
      if (data.errors?.length) throw new Error("The test runner reported a global execution error.");
      const suites = [...data.suites];
      while (suites.length) {
        const suite = suites.pop();
        for (const child of suite.suites || []) suites.push(child);
        for (const spec of suite.specs || []) {
          for (const test of spec.tests || []) {
            const last = test.results?.at(-1);
            const map = { expected: "passed", unexpected: "failure", flaky: "flaky", skipped: "skipped" };
            const group = [spec.file || suite.file || "", test.projectName || test.projectId || ""].filter(Boolean).join(" · ");
            const status = Object.hasOwn(map, test.status) ? map[test.status] : null;
            add(group, spec.id || spec.title, last?.status === "interrupted" ? "error" : status,
              last?.duration, spec.title);
          }
        }
      }
    } else {
      throw new Error("JSON format not recognised. Choose Jest/Vitest, Playwright or pytest-json-report.");
    }
  }

  function parseReports(inputs) {
    const cases = new Map();
    for (const input of inputs) {
      const add = (group, name, status, duration, title) => {
        if (typeof group !== "string" || group.length > 4096 || typeof name !== "string"
          || name.length > 4096 || !name.trim() || !status) {
          throw new Error("A test is missing a name or a recognised outcome.");
        }
        const key = JSON.stringify([group, name]);
        if (cases.has(key)) throw new Error("Duplicate test identity. Use reports from distinct shards.");
        if (cases.size >= 100000) throw new Error("Each side supports up to 100,000 tests.");
        cases.set(key, { group, name: title || name, status, ms: Number.isFinite(duration) && duration >= 0 ? duration : null });
      };
      const text = input.trim();
      if (text.startsWith("<")) {
        readJUnit(parseXml(text), add);
      } else {
        const data = JSON.parse(text);
        if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Invalid JSON test report.");
        readJson(data, add);
      }
    }
    if (!cases.size) throw new Error("No named tests found.");
    return cases;
  }

  function compare(before, after, slowdown = { percent: 20, ms: 100 }) {
    const rows = [];
    const changes = new Set(["new_failure", "lost_pass", "missing", "new_flaky"]);
    const failing = (status) => status === "failure" || status === "error";
    const countStatuses = (tests) => {
      const counts = { passed: 0, failed: 0, skipped: 0, flaky: 0 };
      for (const test of tests.values()) counts[failing(test.status) ? "failed" : test.status] += 1;
      return counts;
    };
    for (const key of new Set([...before.keys(), ...after.keys()])) {
      const a = before.get(key);
      const b = after.get(key);
      const tags = [];
      if (!a) tags.push("added");
      if (!b) tags.push("missing");
      if (b && failing(b.status)) tags.push(failing(a?.status) ? "existing_failure" : "new_failure");
      if (a?.status === "passed" && b?.status === "skipped") tags.push("lost_pass");
      if (a && a.status !== "passed" && b?.status === "passed") tags.push("recovered");
      if (b?.status === "flaky") tags.push(a?.status === "flaky" ? "existing_flaky" : "new_flaky");
      const delta = a?.ms != null && b?.ms != null ? b.ms - a.ms : null;
      if (delta !== null && delta > 0 && delta >= slowdown.ms && delta >= a.ms * slowdown.percent / 100) tags.push("slower");
      if (tags.length) {
        rows.push({ file: (b || a).group, test: (b || a).name, before: a?.status || "", after: b?.status || "",
          before_ms: a?.ms ?? null, after_ms: b?.ms ?? null, delta_ms: delta, tags });
      }
    }
    rows.sort((a, b) => a.file.localeCompare(b.file) || a.test.localeCompare(b.test));
    return { mode: "reports", baseline: countStatuses(before), candidate: countStatuses(after),
      baselineTests: before.size, candidateTests: after.size,
      regressions: rows.filter((row) => row.tags.some((tag) => changes.has(tag))).length, rows };
  }

  async function reportFiles(files) {
    if (files.length > 100 || files.reduce((total, file) => total + file.size, 0) > maxExpanded) {
      throw new Error("Select up to 100 reports and 40 MiB per side.");
    }
    return parseReports(await Promise.all(files.map(async (file) => decoder.decode(await file.arrayBuffer()))));
  }

  function toCsv(rows, fields) {
    const escape = (value) => {
      let cell = Array.isArray(value) ? value.join(", ") : String(value ?? "");
      if (typeof value !== "number" && /^(?:[\s\uFEFF]*[=+\-@]|[\t\r\n])/.test(cell)) cell = "'" + cell;
      return '"' + cell.replaceAll('"', '""') + '"';
    };
    return [fields.join(","), ...rows.map((row) => fields.map((field) => escape(row[field])).join(","))].join("\r\n");
  }

  globalThis.PatchCheck = { checkText, sourceFiles, parseReports, compare, reportFiles, toCsv };
})();
