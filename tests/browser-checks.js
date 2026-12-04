/* Run via tests/browser.html from a local HTTP server. Uses the real UI and FileReader. */
(async function () {
  "use strict";
  const frame = document.getElementById("app");
  const results = document.getElementById("results");
  const runtimeErrors = [];
  const loaded = new Promise((resolve) =>
    frame.addEventListener("load", resolve, { once: true })
  );
  frame.src = "../index.html";
  await loaded;
  const win = frame.contentWindow,
    doc = frame.contentDocument;
  win.addEventListener("error", (event) => runtimeErrors.push(event.message));
  win.addEventListener("unhandledrejection", (event) =>
    runtimeErrors.push(String(event.reason))
  );
  const id = (name) => doc.getElementById(name);
  const all = (selector) => Array.from(doc.querySelectorAll(selector));
  const click = (name) => id(name).click();
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const matrix = (selector) =>
    all(selector).map((row) =>
      Array.from(row.cells, (cell) => cell.textContent)
    );
  const set = (name, value, event = "change") => {
    id(name).value = value;
    id(name).dispatchEvent(new win.Event(event, { bubbles: true }));
  };
  const key = (node, value) =>
    node.dispatchEvent(
      new win.KeyboardEvent("keydown", { key: value, bubbles: true })
    );
  function equal(actual, expected) {
    if (JSON.stringify(actual) !== JSON.stringify(expected))
      throw Error(
        JSON.stringify(actual) + " expected " + JSON.stringify(expected)
      );
  }
  function ok(value, message) {
    if (!value) throw Error(message);
  }
  async function test(name, check) {
    try {
      await check();
      results.textContent += "PASS " + name + "\n";
    } catch (error) {
      results.textContent += "FAIL " + name + " — " + error.message + "\n";
    }
  }
  const inputRows = () =>
    all("#input-table tbody tr").map((row) =>
      Array.from(row.querySelectorAll("input"), (input) => input.value)
    );
  async function upload(contents) {
    const data = new win.DataTransfer();
    data.items.add(
      new win.File([contents], "processes.csv", { type: "text/csv" })
    );
    id("csv").files = data.files;
    id("csv").dispatchEvent(new win.Event("change"));
    for (let i = 0; id("csv").files.length && i < 100; i++) await sleep(10);
    equal(id("csv").files.length, 0);
  }
  const heading = "Process ID,Arrival,Burst\n";
  await test("UI01 startup and local assets", () => {
    equal(
      [
        typeof win.Scheduler,
        typeof win.PageReplacement,
        typeof win.DiskScheduling,
      ],
      ["object", "object", "object"]
    );
    ok(
      id("gantt").children.length && id("pg-trace").querySelector("table"),
      "missing initial render"
    );
    equal(win.getComputedStyle(id("tab-sched")).position, "relative");
  });
  await test("UI02 add, delete last, remove individual and reset", () => {
    click("add");
    equal(inputRows().length, 4);
    click("delete");
    equal(inputRows().length, 3);
    all("#input-table .x")[0].click();
    equal(inputRows()[0][0], "P2");
    click("reset");
    equal(inputRows().length, 3);
  });
  await test("UI03 sample file and Gantt intervals, clock labels, colors and metrics", async () => {
    await upload(await (await fetch("../sample/processes.csv")).text());
    click("run");
    equal(
      all("#gantt .seg").map((n) => n.title),
      ["P1: 0 to 5", "P2: 5 to 8", "P3: 8 to 10", "P4: 10 to 14"]
    );
    equal(
      all("#gantt .t").map((n) => n.textContent),
      ["0", "5", "8", "10", "14"]
    );
    ok(
      all("#gantt .seg").every(
        (n, i) =>
          n.classList.contains("c" + i) &&
          all("#gantt-legend li")[i].classList.contains("c" + i)
      ),
      "inconsistent color"
    );
    equal(matrix("#metrics tbody tr")[3], ["P4", "9", "4", "14", "5", "1"]);
  });
  await test("UI04 headerless CSV, BOM, whitespace, CRLF and Unix lines", async () => {
    for (const input of [
      " A , 2 , 3 \nB,9,1",
      "\uFEFFProcess ID, Arrival , Burst\r\n A , 2 , 3\r\nB,9,1\r\n",
    ]) {
      await upload(input);
      equal(inputRows(), [
        ["A", "2", "3"],
        ["B", "9", "1"],
      ]);
      equal(id("msg").textContent, "");
    }
    click("run");
    equal(
      all("#gantt .idle").map((n) => n.title),
      ["IDLE: 0 to 2", "IDLE: 5 to 9"]
    );
  });
  for (const [name, body] of Object.entries({
    empty: "",
    headerOnly: heading,
    columns: "Name,Wrong,Burst\nX,0,2",
    missing: heading + "X,0,",
    malformed: heading + "X,0,2,9",
    missingID: heading + ",2,3",
    duplicate: heading + "X,0,1\nX,3,2",
    arrival: heading + "X,-1,2",
    burst: heading + "X,0,1.2",
    text: heading + "X,junk,1",
    reserved: heading + "idle,1,2",
  })) {
    await test(
      "CSV " + name + " preserves prior rows and shows an error",
      async () => {
        click("reset");
        click("run");
        const before = inputRows();
        await upload(body);
        equal(inputRows(), before);
        ok(id("msg").textContent, "missing CSV error");
      }
    );
  }
  await test("UI05 valid unusual IDs and invalid quantum recovery", async () => {
    await upload(heading + "constructor,0,2\n__proto__,0,1");
    set("algo", "RR");
    set("quantum", "0");
    click("run");
    click("run");
    ok(
      id("quantum").classList.contains("bad") && id("averages").hidden,
      "missing quantum feedback"
    );
    set("quantum", "1");
    click("run");
    equal(id("msg").textContent, "");
    equal(
      all("#gantt .seg").map((n) => n.title),
      ["constructor: 0 to 1", "__proto__: 1 to 2", "constructor: 2 to 3"]
    );
    set("algo", "SJF");
    click("run");
    equal(all("#gantt .seg")[0].title, "__proto__: 0 to 1");
  });
  await test("UI06 invalid CPU fields, repeated submission and recovery", () => {
    click("reset");
    click("run");
    const inputs = all("#input-table tbody input");
    inputs[0].value = "IDLE";
    inputs[1].value = "-1";
    inputs[2].value = "0";
    click("run");
    click("run");
    ok(
      inputs.slice(0, 3).every((input) => input.classList.contains("bad")),
      "missing field feedback"
    );
    ok(
      id("averages").hidden &&
        !all("#gantt .seg").length &&
        id("msg").textContent,
      "stale schedule"
    );
    click("reset");
    click("run");
    equal(id("msg").textContent, "");
  });
  await test("UI07 paging summary, comparison, every frame, result and eviction", () => {
    click("tab-paging");
    set("pg-refs", "7 0 1 2 0 3 0 4 2 3 0 3 2");
    set("pg-frames", "3");
    set("pg-algo", "LRU");
    click("pg-run");
    equal(
      all("#pg-summary .stat b").map((n) => n.textContent),
      ["9", "4", "69.2%", "30.8%"]
    );
    click("pg-compare");
    equal(
      matrix("#pg-summary tbody tr").map((r) => r.slice(1, 3)),
      [
        ["10", "3"],
        ["9", "4"],
        ["7", "6"],
      ]
    );
    const gold = [
      [
        "7-- 70- 701 201 201 231 230 430 420 423 023 023 023",
        "FFFFHFFFFFFHH",
        "---7-012304--",
      ],
      [
        "7-- 70- 701 201 201 203 203 403 402 432 032 032 032",
        "FFFFHFHFFFFHH",
        "---7-1-2304--",
      ],
      [
        "7-- 70- 701 201 201 203 203 243 243 243 203 203 203",
        "FFFFHFHFHHFHH",
        "---7-1-0--4--",
      ],
    ];
    for (const [i, [slots, flags, victims]] of gold.entries()) {
      const row = all("#pg-summary tbody tr")[i];
      key(row, "Enter");
      const rows = matrix("#pg-trace tr").map((r) => r.slice(1));
      equal(rows[0].join(" "), "7 0 1 2 0 3 0 4 2 3 0 3 2");
      equal(
        rows[0]
          .map((_, j) =>
            rows
              .slice(1, 4)
              .map((r) => r[j] || "-")
              .join("")
          )
          .join(" "),
        slots
      );
      equal(rows[4].map((v) => v[0]).join(""), flags);
      equal(rows[5].map((v) => (v === "–" ? "-" : v)).join(""), victims);
    }
  });
  await test("UI08 paging errors and recovery, 100 references with ten frames", () => {
    click("tab-paging");
    set("pg-refs", "9007199254740993");
    set("pg-frames", "0");
    click("pg-run");
    click("pg-compare");
    ok(
      ["pg-refs", "pg-frames"].every((n) => id(n).classList.contains("bad")),
      "missing invalid highlight"
    );
    ok(
      id("pg-trace").classList.contains("empty") && id("pg-msg").textContent,
      "stale page trace"
    );
    set("pg-refs", Array.from({ length: 100 }, (_, i) => i % 11).join(","));
    set("pg-frames", "10");
    click("pg-compare");
    equal(all("#pg-trace th.pg").length, 100);
    equal(all("#pg-trace td.cell").length, 1000);
    click("pg-reset");
    ok(
      id("pg-trace").classList.contains("empty") && !id("pg-msg").textContent,
      "reset failed"
    );
    click("pg-run");
  });
  await test("UI15 paging comparison keyboard selection retains focus", () => {
    click("pg-compare");
    const row = all("#pg-summary tbody tr")[1];
    row.focus();
    key(row, " ");
    ok(
      doc.activeElement === all("#pg-summary tbody tr")[1],
      "comparison row replaced"
    );
    ok(doc.activeElement.classList.contains("sel"), "focus lost on selection");
  });
  await test("UI09 disk comparison, service order, plot, labels, trace and boundaries", () => {
    click("tab-disk");
    click("disk-reset");
    ok(id("disk-direction").disabled, "direction enabled");
    click("disk-compare");
    equal(
      matrix("#disk-compare-rows tr").map((r) => r.slice(1)),
      [
        ["8", "640", "3200 ms", "67"],
        ["8", "236", "1180 ms", "183"],
        ["8", "236", "1180 ms", "183"],
      ]
    );
    equal(all("#disk-compare-rows tr.best").length, 2);
    const paths = [
      [53, 98, 183, 37, 122, 14, 124, 65, 67],
      [53, 65, 67, 37, 14, 98, 122, 124, 183],
      [53, 37, 14, 0, 65, 67, 98, 122, 124, 183],
      [53, 65, 67, 98, 122, 124, 183, 199, 37, 14],
    ];
    paths.forEach((path, i) => {
      if (i < 3) all("#disk-compare-rows button")[i].click();
      else set("disk-direction", "right");
      equal(
        all("#disk-chart .disk-track-label").map((n) =>
          Number(n.textContent.replace("Start ", ""))
        ),
        path
      );
      equal(all("#disk-chart .disk-point").length, 8);
      equal(all("#disk-chart .disk-turn").length, i >= 2 ? 1 : 0);
      const lastLine = all("#disk-chart .disk-segment").at(-1);
      ok(
        lastLine.compareDocumentPosition(
          all("#disk-chart .disk-track-label")[0]
        ) & win.Node.DOCUMENT_POSITION_FOLLOWING,
        "travel lines must paint below track labels"
      );
      const xs = all(
        "#disk-chart .disk-origin,#disk-chart .disk-point,#disk-chart .disk-turn"
      ).map((n) =>
        n.hasAttribute("cx") ? +n.getAttribute("cx") : +n.getAttribute("x") + 8
      );
      const grid = all("#disk-chart .disk-grid"),
        lo = +grid[0].getAttribute("x1"),
        hi = +grid.at(-1).getAttribute("x1");
      ok(
        path.every(
          (track, j) =>
            Math.abs(xs[j] - (lo + (track / 199) * (hi - lo))) < 0.01
        ),
        "track coordinates"
      );
      let sum = 0;
      matrix("#disk-steps tr").forEach((row, j) => {
        const d = Math.abs(path[j + 1] - path[j]);
        sum += d;
        equal(row.slice(0, 4).map(Number), [j + 1, path[j], path[j + 1], d]);
        equal(row[4], d * 5 + " ms");
      });
      equal(
        id("disk-order").textContent,
        path
          .slice(1)
          .filter((t) => t !== 0 && t !== 199)
          .join(" → ")
      );
    });
    equal(matrix("#disk-compare-rows tr")[2].slice(1), [
      "8",
      "331",
      "1655 ms",
      "14",
    ]);
  });
  await test("UI10 disk playback progression, pause, replay and single stepping", async () => {
    click("disk-replay");
    click("disk-play");
    equal(id("disk-play").textContent, "Play");
    click("disk-next");
    ok(id("disk-position").textContent.startsWith("Step 1 "), "next");
    click("disk-prev");
    equal(
      all("#disk-chart .disk-segment.pending").length,
      all("#disk-chart .disk-segment").length
    );
    ok(id("disk-position").textContent.startsWith("Step 0 "), "previous");
    click("disk-play");
    for (
      let i = 0;
      i < 40 && id("disk-position").textContent.startsWith("Step 0 ");
      i++
    )
      await sleep(50);
    click("disk-play");
    ok(!id("disk-position").textContent.startsWith("Step 0 "), "play stalled");
    const paused = id("disk-position").textContent;
    await sleep(510);
    equal(id("disk-position").textContent, paused);
  });
  await test("UI11 disk errors, duplicates, examples, reset and repeated runs", () => {
    click("disk-reset");
    set("disk-requests", "-1");
    set("disk-head", "53.2");
    set("disk-maxTrack", "0");
    id("disk-settings").requestSubmit();
    id("disk-settings").requestSubmit();
    ok(
      ["requests", "head", "maxTrack"].every(
        (k) => id("disk-" + k).getAttribute("aria-invalid") === "true"
      ),
      "disk field feedback"
    );
    ok(
      id("disk-results").hidden && id("disk-comparison").hidden,
      "stale disk data"
    );
    click("disk-example");
    equal(id("disk-stats").querySelector("b").textContent, "640");
    set("disk-requests", "53,53 53");
    click("disk-compare");
    click("disk-compare");
    equal(all("#disk-compare-rows .best").length, 3);
    equal(
      matrix("#disk-steps tr").map((r) => r[3]),
      ["0", "0", "0"]
    );
    const dots = all("#disk-chart .disk-point");
    equal(new Set(dots.map((n) => n.getAttribute("cx"))).size, 1);
    equal(new Set(dots.map((n) => n.getAttribute("cy"))).size, 3);
    click("disk-reset");
    ok(
      id("disk-results").hidden && id("disk-direction").disabled,
      "disk reset"
    );
    set("disk-algorithm", "SCAN");
    ok(!id("disk-direction").disabled, "SCAN direction");
    click("disk-example");
  });
  await test("UI12 tab keyboard, ARIA, focus and preserved state", () => {
    const selectors = ["tab-sched", "tab-paging", "tab-disk"];
    const expect = (name) => {
      equal(doc.activeElement.id, "tab-" + name);
      equal(
        all("[role=tabpanel]")
          .filter((p) => !p.hidden)
          .map((n) => n.id),
        [name + "-view"]
      );
      equal(
        selectors.filter(
          (t) =>
            id(t).tabIndex === 0 &&
            id(t).getAttribute("aria-selected") === "true"
        ),
        ["tab-" + name]
      );
    };
    key(id("tab-disk"), "ArrowRight");
    expect("sched");
    key(id("tab-sched"), "ArrowRight");
    expect("paging");
    key(id("tab-paging"), "Home");
    expect("sched");
    key(id("tab-sched"), "ArrowLeft");
    expect("disk");
    key(id("tab-disk"), "End");
    expect("disk");
    equal(id("disk-algorithm").value, "SCAN");
    equal(id("disk-stats").querySelector("b").textContent, "236");
  });
  await test("UI16 large valid CPU numbers and oversized chart recovery", async () => {
    click("tab-sched");
    await upload(heading + "A,0,9007199254740991");
    set("algo", "RR");
    set("quantum", "1");
    click("run");
    equal(all("#gantt .seg").length, 1);
    equal(matrix("#metrics tbody tr")[0][3], "9007199254740991");
    await upload(heading + "A,0,10002\nB,0,10002");
    click("run");
    ok(
      id("averages").hidden && id("msg").textContent.includes("10,000"),
      "oversized chart"
    );
    set("quantum", "10002");
    click("run");
    equal(all("#gantt .seg").length, 2);
    click("reset");
    click("run");
  });
  await test("UI17 quoted CSV ID and escaped quote", async () => {
    await upload(heading + '"A, ""first""",0,3');
    equal(inputRows(), [['A, "first"', "0", "3"]]);
    click("reset");
    click("run");
  });
  await test("UI18 long Gantt clock labels fit without overlap", async () => {
    await upload(heading + "A,9007199254740990,1");
    click("run");
    const bounds = all("#gantt .t").map((n) => n.getBoundingClientRect());
    try {
      equal(bounds.length, 3);
      ok(
        bounds.every((r, i) => !i || r.left >= bounds[i - 1].right),
        "adjacent Gantt clock labels overlap"
      );
    } finally {
      click("reset");
      click("run");
    }
  });
  for (const width of [320, 375, 768, 1024, 1440, 1920]) {
    await test(
      "LAY" + width + " three populated tabs and tab indicator",
      async () => {
        frame.style.width = width + "px";
        for (const [index, name] of ["sched", "paging", "disk"].entries()) {
          click("tab-" + name);
          await sleep(320);
          equal(win.innerWidth, width);
          const tabs = doc.querySelector(".tabs"),
            indicator = win.getComputedStyle(tabs, "::before"),
            button = id("tab-" + name);
          ok(
            doc.documentElement.scrollWidth <= width,
            "page overflow on " +
              name +
              " at " +
              width +
              " (" +
              doc.documentElement.scrollWidth +
              ")"
          );
          const bw = button.getBoundingClientRect().width;
          ok(Math.abs(parseFloat(indicator.width) - bw) < 2, "indicator width");
          const travel =
            indicator.transform === "none"
              ? 0
              : new win.DOMMatrix(indicator.transform).m41;
          ok(Math.abs(travel - bw * index) < 2, "indicator location");
          const controls = all(
            "#" +
              name +
              "-view button, #" +
              name +
              "-view select, #" +
              name +
              "-view input"
          ).filter((n) => n.getClientRects().length);
          ok(
            controls.every(
              (n) =>
                n.getBoundingClientRect().width > 0 &&
                (n.type === "file" ||
                  n.textContent.trim() ||
                  n.labels?.length ||
                  n.getAttribute("aria-label"))
            ),
            "unlabeled control"
          );
        }
      }
    );
  }
  await test("UI13 representative text contrast", () => {
    const rgb = (s) =>
      s
        .match(/\d+(?:\.\d+)?/g)
        .slice(0, 3)
        .map(Number);
    const lum = (s) =>
      rgb(s).reduce((v, x, i) => {
        x /= 255;
        return (
          v +
          [0.2126, 0.7152, 0.0722][i] *
            (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)
        );
      }, 0);
    for (const sel of [
      "body",
      ".note",
      ".tab[aria-selected=true]",
      ".btn.primary",
      ".badge",
      ".stat .lab",
    ]) {
      const node = doc.querySelector(sel),
        style = win.getComputedStyle(node);
      let parent = node;
      while (
        parent &&
        win.getComputedStyle(parent).backgroundColor === "rgba(0, 0, 0, 0)"
      )
        parent = parent.parentElement;
      const a = lum(style.color),
        b = lum(
          parent
            ? win.getComputedStyle(parent).backgroundColor
            : "rgb(255,255,255)"
        );
      ok(
        (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5,
        "contrast " + sel
      );
    }
  });
  await test("UI14 no runtime exceptions during interactions", () =>
    equal(runtimeErrors, []));
  results.dataset.done = "true";
})().catch((error) => {
  const box = document.getElementById("results");
  box.textContent += "FAIL harness " + error.stack;
  box.dataset.done = "true";
});
