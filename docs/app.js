/* The form stays on-page; imported source and reports are rendered only as text. */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const core = globalThis.PatchCheck;
  const sourceFields = ["level", "file", "line", "rule", "message"];
  const reportFields = ["file", "test", "before", "after", "before_ms", "after_ms", "delta_ms", "tags"];
  const ru = {
    heading: "Проверьте свой код",
    intro: "Вставьте код, выберите файл или откройте ZIP. Результат появится прямо в браузере.",
    privacy: "Бесплатно, без регистрации. Файлы остаются на вашем устройстве.",
    github: "GitHub", star: "Поставить звезду", sourceMode: "Код и ZIP", reportsMode: "Сравнение отчётов",
    paste: "Вставьте код", codeHint: "Вставьте код сюда…", filename: "Имя для вставленного кода",
    files: "Файлы исходного кода или ZIP", check: "Проверить код", example: "Показать пример",
    reportHint: "Выберите полные отчёты JUnit XML, Playwright, Jest/Vitest или pytest-json-report из сопоставимых запусков.",
    baseline: "До изменений", candidate: "После изменений", thresholds: "Пороги замедления",
    percent: "Проценты", milliseconds: "Миллисекунды", compare: "Сравнить отчёты", result: "Результат",
    filter: "Фильтр", search: "Поиск файла или теста",
    limits: "Проверка кода охватывает структуру и типовые проблемы. Для проверки поведения сравните отчёты тестов.",
    docs: "Документация проекта", assisted: "Запросить разбор специалистом на GitHub",
    all: "Все", level: "Уровень", file: "Файл", line: "Строка",
    rule: "Правило", message: "Сообщение", test: "Тест", before: "До", after: "После",
    before_ms: "До, мс", after_ms: "После, мс", delta_ms: "Разница, мс", tags: "Изменения",
    error: "Ошибка", warning: "Предупреждение", note: "Замечание", passed: "Прошёл",
    failed: "Провален", failure: "Провален", skipped: "Пропущен", flaky: "Нестабилен",
    new_failure: "Новое падение", lost_pass: "Новый пропуск", missing: "Исчез", added: "Добавлен",
    recovered: "Восстановлен", existing_failure: "Прежнее падение", slower: "Медленнее",
    new_flaky: "Стал нестабильным", existing_flaky: "Прежняя нестабильность",
    filesChecked: "Проверено файлов", rows: "Результатов", show: "Показано", regressions: "Регрессий",
    lines: "Строк", filesSkipped: "Пропущено файлов", matches: "Совпадений", remaining: "Выгрузка содержит все результаты.",
    checking: "Проверяю…", noInput: "Вставьте код или выберите файлы.",
    noReports: "Выберите файлы отчётов до и после изменений.", pastedTooBig: "Вставленный код превышает 4 МиБ.",
    noRows: "Подходящих результатов нет.", noSource: "Поддерживаемых исходных файлов не найдено."
  };
  const en = {
    all: "All", level: "Level", file: "File", line: "Line", rule: "Rule", message: "Message",
    test: "Test", before: "Before", after: "After", before_ms: "Before, ms", after_ms: "After, ms",
    delta_ms: "Change, ms", tags: "Changes", error: "Error", warning: "Warning", note: "Note",
    passed: "Passed", failed: "Failed", failure: "Failed", skipped: "Skipped", flaky: "Flaky",
    new_failure: "New failure", lost_pass: "New skip", missing: "Missing", added: "Added",
    recovered: "Recovered", existing_failure: "Existing failure", slower: "Slower",
    new_flaky: "New flakiness", existing_flaky: "Existing flakiness",
    baseline: "Baseline", candidate: "Candidate", filesChecked: "Files checked", rows: "Findings", show: "Showing",
    regressions: "Regressions", lines: "Lines", filesSkipped: "Files skipped", matches: "matches",
    remaining: "Downloads include all results.", checking: "Checking…", noInput: "Paste code or choose files.",
    noReports: "Choose baseline and candidate reports.", pastedTooBig: "Pasted code exceeds 4 MiB.",
    noRows: "No matching results.", noSource: "No supported source files were found."
  };
  const original = new Map([...document.querySelectorAll("[data-copy]")].map((node) => [node, node.textContent]));
  let mode = "source";
  let lang = navigator.language?.startsWith("ru") ? "ru" : "en";
  let result = null;
  let generation = 0;
  const tr = (name) => (lang === "ru" ? ru[name] : en[name]) || name;

  function toggle(next) {
    generation += 1;
    mode = next;
    $("source").hidden = mode !== "source";
    $("reports").hidden = mode !== "reports";
    $("source-mode").setAttribute("aria-pressed", String(mode === "source"));
    $("reports-mode").setAttribute("aria-pressed", String(mode === "reports"));
    result = null;
    $("activity").textContent = "";
    $("results").hidden = true;
    for (const button of document.querySelectorAll("form button")) button.disabled = false;
  }

  function translate() {
    document.documentElement.lang = lang;
    for (const [node, previous] of original) node.textContent = (lang === "ru" && ru[node.dataset.copy]) || previous;
    $("code").placeholder = lang === "ru" ? ru.codeHint : "Paste code here…";
    $("language").textContent = lang === "ru" ? "EN" : "RU";
    $("language").setAttribute("aria-label", lang === "ru" ? "English" : "Русский");
    if (result) render(result);
  }

  const cellValue = (row, field) => {
    const value = row[field];
    if (field === "tags") return value.map(tr).join(" · ");
    if (["level", "before", "after"].includes(field)) return value ? tr(value) : "—";
    if (field.endsWith("_ms")) return value == null ? "—" : String(Math.round(value * 10) / 10);
    return String(value ?? "—");
  };

  function addRow(container, tag, values) {
    const row = document.createElement("tr");
    for (const value of values) {
      const cell = document.createElement(tag);
      cell.textContent = value;
      row.append(cell);
    }
    container.append(row);
  }

  function renderRows() {
    if (!result) return;
    const isSource = result.mode === "source";
    const fields = isSource ? sourceFields : reportFields;
    const filter = $("filter").value;
    const needle = $("search").value.trim().toLowerCase();
    const rows = result.rows.filter((row) => (filter === "all" || (isSource ? row.level === filter : row.tags.includes(filter)))
      && (!needle || fields.some((field) => cellValue(row, field).toLowerCase().includes(needle))));
    $("table-body").replaceChildren();
    $("table-head").replaceChildren();
    $("table-wrapper").hidden = rows.length === 0;
    if (!rows.length) {
      $("result-count").textContent = tr("noRows");
      return;
    }
    const display = rows.slice(0, 250);
    addRow($("table-head"), "th", fields.map(tr));
    for (const row of display) addRow($("table-body"), "td", fields.map((field) => cellValue(row, field)));
    $("result-count").textContent = tr("show") + " " + display.length + " / " + rows.length
      + (display.length < rows.length ? ". " + tr("remaining") : "");
  }

  function render(data) {
    const isSource = data.mode === "source";
    const summary = isSource ? [
      [tr("filesChecked"), data.files.length], [tr("filesSkipped"), data.skipped],
      [tr("lines"), data.lines], [tr("error"), data.rows.filter((row) => row.level === "error").length],
      [tr("rows"), data.rows.length]
    ] : [
      [tr("baseline"), data.baselineTests], [tr("candidate"), data.candidateTests],
      [tr("regressions"), data.regressions], [tr("failed"), data.candidate.failed],
      [tr("flaky"), data.candidate.flaky], [tr("skipped"), data.candidate.skipped]
    ];
    $("summary").replaceChildren(...summary.map(([title, count]) => {
      const badge = document.createElement("span");
      badge.textContent = title + " · " + count;
      return badge;
    }));
    const choices = isSource ? ["error", "warning", "note"] : [...new Set(data.rows.flatMap((row) => row.tags))].sort();
    const previous = $("filter").value;
    $("filter").replaceChildren(...["all", ...choices].map((choice) => {
      const option = document.createElement("option");
      option.value = choice;
      option.textContent = tr(choice);
      return option;
    }));
    $("filter").value = choices.includes(previous) ? previous : "all";
    $("result-controls").hidden = data.rows.length === 0;
    $("results").hidden = false;
    renderRows();
  }

  async function run(work) {
    const captured = ++generation;
    const activity = $("activity");
    const buttons = [...document.querySelectorAll("form button")];
    buttons.forEach((button) => { button.disabled = true; });
    activity.classList.remove("error");
    activity.textContent = tr("checking");
    try {
      await new Promise((resolve) => setTimeout(resolve, 0));
      const data = await work();
      if (captured !== generation) return;
      result = data;
      $("filter").value = "all";
      $("search").value = "";
      render(data);
      activity.textContent = data.mode === "source" && !data.files.length ? tr("noSource") : "";
    } catch (error) {
      if (captured !== generation) return;
      result = null;
      $("results").hidden = true;
      activity.classList.add("error");
      activity.textContent = error.message;
    } finally {
      if (captured === generation) buttons.forEach((button) => { button.disabled = false; });
    }
  }

  function checkSource(pasted, files, name) {
    return run(async () => {
      if (!pasted && !files.length) throw new Error(tr("noInput"));
      if (new TextEncoder().encode(pasted).byteLength > 4 * 1024 * 1024) throw new Error(tr("pastedTooBig"));
      const { reports, skipped } = await core.sourceFiles(files);
      if (pasted) reports.unshift(core.checkText(pasted, name || "snippet.txt"));
      const checked = reports.map((report) => ({ name: report.name, lines: report.lineCount }));
      return {
        mode: "source", files: checked, skipped: skipped.length,
        lines: checked.reduce((sum, file) => sum + file.lines, 0),
        rows: [...reports.flatMap((report) => report.findings), ...skipped]
      };
    });
  }

  function exportResult(format) {
    if (!result) return;
    const fields = result.mode === "source" ? sourceFields : reportFields;
    const body = format === "json" ? JSON.stringify(result, null, 2) : core.toCsv(result.rows, fields);
    const type = format === "json" ? "application/json" : "text/csv;charset=utf-8";
    const url = URL.createObjectURL(new Blob([body], { type }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "patch-regression-check." + format;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  $("source-mode").addEventListener("click", () => toggle("source"));
  $("reports-mode").addEventListener("click", () => toggle("reports"));
  $("language").addEventListener("click", () => { lang = lang === "en" ? "ru" : "en"; translate(); });
  $("source").addEventListener("submit", (event) => {
    event.preventDefault();
    checkSource($("code").value, [...$("files").files], $("filename").value);
  });
  $("reports").addEventListener("submit", (event) => {
    event.preventDefault();
    run(async () => {
      const baseline = [...$("baseline").files];
      const candidate = [...$("candidate").files];
      if (!baseline.length || !candidate.length) throw new Error(tr("noReports"));
      const [a, b] = await Promise.all([core.reportFiles(baseline), core.reportFiles(candidate)]);
      return core.compare(a, b, { percent: $("percent").valueAsNumber, ms: $("milliseconds").valueAsNumber });
    });
  });
  $("example-source").addEventListener("click", () => {
    const text = '{\n  "enabled": true,  \n  "target":\n}';
    $("code").value = text;
    $("filename").value = "example.json";
    $("files").value = "";
    checkSource(text, [], "example.json");
  });
  $("example-reports").addEventListener("click", () => run(() => core.compare(
    core.parseReports(['<testsuite><testcase name="checkout" time="0.1"/><testcase name="cart"/></testsuite>']),
    core.parseReports(['<testsuite><testcase name="checkout" time="0.4"><failure/></testcase></testsuite>'])
  )));
  $("filter").addEventListener("change", renderRows);
  $("search").addEventListener("input", renderRows);
  $("json-download").addEventListener("click", () => exportResult("json"));
  $("csv-download").addEventListener("click", () => exportResult("csv"));
  translate();
})();
