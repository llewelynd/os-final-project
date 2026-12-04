# OS Final Project QA report

## A. Executive summary

All nine algorithms reproduced the independently calculated classroom examples. The final Node tests also checked 2,000 fixed-seed policy runs. Browser tests exercised all three modules in Microsoft Edge and Firefox, including real CSV file reads, comparison tables, chart playback, error recovery, and six viewport widths. The project is ready for submission and a classroom demonstration in the tested environments.

The initial suites passed before any QA edits. Additional tests exposed incorrect results for invalid CPU inputs, loss of existing rows on invalid CSV imports, a numeric precision issue, and several interaction and layout defects. Section E records the reproductions and fixes. Chrome verification remains blocked by Windows Application Control.

## B. Testing environment and methods

| Item | Actual environment or method |
|---|---|
| Session | 3 December 2026, Windows 11 Home x64, build 10.0.26300 |
| Runtime | Node.js v24.20.0, built-in assert and node:test |
| Browsers exercised | Headless Microsoft Edge 158.0.4370.45 and Firefox 161.0.1 |
| Chrome attempted | Google Chrome for Testing 158.0.8127.18. Windows rejected chrome.dll with Application Control error 0x11C7 before page load |
| Browser automation | Existing local Playwright installation drove Edge, including the upload button and file chooser. Firefox ran the same dependency-free browser harness in a disposable profile. No package was added to the project |
| Loading modes | Edge opened index.html from disk and over loopback HTTP. Firefox ran the HTTP suite. The server served the repository's application files. Remote fonts were suppressed in the automated environment |
| Sizes and motion | 320, 375, 768, 1024, 1440 and 1920 CSS pixels. Edge also ran with both reduced and normal motion |
| Visual inspection | Reviewed rendered Edge screenshots of the CPU panel at 320 px, paging trace at 768 px, and SCAN path at 1024 px |
| Baseline | Existing CPU suite (9 assertions), paging suite (17 assertions), disk suite (39 named tests), and backend_demo.js all exited successfully before changes |
| Independent evidence | Hand-derived golden sequences, an independent one-clock-tick CPU model, exhaustive eviction search for small paging workloads, and a one-track-at-a-time SCAN model |

**Reproduction.** From the repository root, execute the following commands. For the browser suite, serve the repository locally and visit `/tests/browser.html` in the browser being tested. The harness prints each outcome and keeps running after an individual failure.

```sh
node tests/algorithms.test.js
node tests/pagereplacement.test.js
node tests/diskscheduling.test.js
node tests/invariants.test.js
node backend_demo.js
python -m http.server 8000 --bind 127.0.0.1
```

## C. Test case results

Rows group related cases. Browser IDs correspond to the names printed by the checked-in browser harness. Each grouped HTTP case ran in both Edge and Firefox. The counting method and totals appear in section F.

| Test ID | Module | Test Scenario | Expected Result | Actual Result | Status |
|---|---|---|---|---|---|
| CPU-legacy, CPU-01–10 | CPU | Existing assertions, textbook schedules, arrivals, ties, invalid input, unusually named IDs, numeric and Gantt limits | Exact intervals and metrics for valid inputs, exceptions for invalid inputs | Legacy suite and 10 named cases passed, including the exact 10,000-interval limit | PASS |
| PG-legacy, PG-01–06 | Paging | Frame traces, anomaly, recency, tie handling, capacities, validation | Expected frame contents, hits, faults, victim choices and ratios | Legacy suite and 6 named cases passed | PASS |
| DS-01–40 | Disk | Standard and edge paths, boundary turns, immutable inputs, exact totals and averages, invalid inputs | Preserve each request identity and account for every move | All 40 named cases passed, including both sweep directions and very large totals | PASS |
| INV-CPU | CPU | 200 seeded workloads × 3 policies | Actual time intervals expand to the independent tick sequence, each process gets its full burst after arrival | All 600 runs matched, including waiting and turnaround averages | PASS |
| INV-PG | Paging | 200 seeded workloads × 3 policies | Exact legal slot changes, valid hits and ratios, OPT attains independently computed minimum | All 600 runs matched | PASS |
| INV-DS | Disk | 200 seeded workloads × 4 policy/direction combinations | Nearest pending SSTF request, physical SCAN turns, correct FCFS order, bounds and cumulative distance | All 800 runs matched | PASS |
| DEMO | Integration | Execute console demonstrations | All modules complete and print reference results | Exit 0, disk totals 640, 236, 236 and 331 | PASS |
| UI01–04 | Browser | Startup, local assets, edit controls, sample CSV, optional header, BOM, whitespace and line endings | Defaults render, input changes survive import, Gantt colors/labels and idle times match schedule | Correct rows, clock labels, colors, idle intervals and metrics | PASS |
| CSV-01–11 | CSV | Empty file, header only, invalid columns, missing value, extra column, empty ID, duplicate, negative arrival, fractional burst, text and reserved ID | Explain error and preserve every prior row | All eleven fixtures preserved the prior table | PASS |
| UI05–06 | CPU UI | RR quantum, ordinary and unusual IDs, invalid rows and repeated submissions | Highlight invalid fields, clear stale schedule, recover on correction | Expected highlights, corrected schedule and SJF selection | PASS |
| UI07–08, UI15 | Paging UI | All comparison rows, each frame and eviction, keyboard selection, invalid inputs, 100 references and ten frames | Match the independent trace, preserve selection focus, handle maximum input | Exact traces, ratios and 1,000 frame cells, keyboard focus retained | PASS |
| UI09–11 | Disk UI | Comparison ties, both directions, SVG positions, line layering, path and cumulative rows, playback, duplicates, reset and example | Chart and trace agree at each step, controls stay synchronized | All reference paths, coordinates, step counts, highlights and playback checks matched | PASS |
| UI12 | Navigation | Arrow keys, Home, End, wraparound, focus and preserved state | One active tab and panel, inputs and trace retained | ARIA state, focus and preserved SCAN result matched | PASS |
| UI13–14 | Accessibility and reliability | Representative text contrast and uncaught application errors during interactions | Tested text/background pairs reach 4.5:1, no uncaught errors | Checked body, note, selected tab, primary button, badge and stat label. No interaction exceptions | PASS |
| UI16–18 | CPU UI and CSV | Maximum-safe single RR burst, excessive chart and recovery, quoted CSV ID, long Gantt labels | Fast single interval, actionable chart error, literal ID, readable endpoint labels | Exact maximum completion, recovery after raising quantum, correct quoted ID and separated labels | PASS |
| LAY320/375/768/1024/1440/1920 | All tabs | Each populated view at each width | Page fits viewport, indicator aligns, visible controls have labels | All six sizes passed in both browsers. Wide tables and traces scroll inside their containers | PASS |
| EDGE-FILE | Compatibility | Open local HTML, activate Upload CSV, select actual sample, run CPU and disk with reduced motion | Scripts/styles load, imported sample has four processes, disk opens at completed trace | Four rows, 640 tracks and completed playback state | PASS |
| EDGE-MOTION | Disk | Enable normal motion and run again | First movement advances automatically and Pause stops playback | Automatic first step and working pause | PASS |
| EDGE-CONSOLE | Integration | Monitor uncaught errors across direct-file and HTTP startup and interactions | No uncaught JavaScript errors | Zero uncaught exceptions reported | PASS |
| VIS-01–03 | Visual | Inspect actual mobile CPU, tablet page trace and desktop disk chart | Readable labels and aligned chart elements at representative sizes | CPU cards fit, paging rows align, SCAN boundary and labels visible. Wide data tables use local horizontal scrolling | PASS |
| CHROME-HTTP / FILE / MOTION / CONSOLE | Compatibility | Repeat 35 HTTP and 3 direct/startup checks under Chrome | Browser launches and executes the suite | Managed Windows policy blocked Chrome DLL loading. No Chrome assertion executed | BLOCKED |
| MAN-AT | Accessibility | Screen-reader announcement and reading order with real assistive technology | Usable speech output | Keyboard, labels, ARIA and focus were checked through the DOM. Screen-reader listening remains open | NOT TESTED |
| MAN-TOUCH | Devices | Physical phone/tablet touch operation | Buttons and scroll areas usable by touch | Responsive browser viewports exercised. Physical device session unavailable | NOT TESTED |

## D. Algorithm verification

### CPU scheduling

In original process order P1–P4, arrivals are 0, 1, 2, 3 and bursts are 5, 3, 8, 6. The burst sum is 22, and all three schedules finish at time 22. CT is the end of the process's final interval. Subtract arrival from CT for turnaround (TAT), then subtract burst for waiting (WT). Divide each metric's sum by four for its mean.

| Policy | Hand-derived execution intervals | CT | TAT | WT | Mean TAT / WT |
|---|---|---|---|---|---|
| FCFS | P1 0–5, P2 5–8, P3 8–16, P4 16–22 | 5, 8, 16, 22 | 5, 7, 14, 19 | 0, 4, 6, 13 | 45/4 = 11.25 / 23/4 = 5.75 |
| SJF | P1 0–5, P2 5–8, P4 8–14, P3 14–22 | 5, 8, 22, 14 | 5, 7, 20, 11 | 0, 4, 12, 5 | 43/4 = 10.75 / 21/4 = 5.25 |
| RR, quantum 2 | P1 0–2, P2 2–4, P3 4–6, P1 6–8, P4 8–10, P2 10–11, P3 11–13, P1 13–14, P4 14–16, P3 16–18, P4 18–20, P3 20–22 | 14, 11, 22, 20 | 14, 10, 20, 17 | 9, 7, 12, 11 | 61/4 = 15.25 / 39/4 = 9.75 |

At clock 2, P2 is already waiting and P3 has just arrived. Both enter the ready queue before P1 is requeued. SJF selects P4 before P3 at clock 8 because its burst is 6 versus 8. The seeded reference model checks each elapsed tick, so even a correct finish time paired with an incorrect run order fails.

### Page replacement

The reference string is `7 0 1 2 0 3 0 4 2 3 0 3 2` with three fixed frame slots. Each group below is one snapshot in slot order. A dash represents an empty slot or no eviction. FIFO follows load order, LRU follows the most recent access, and OPT looks ahead to the farthest next use. For an OPT tie, the lowest slot wins.

| Policy | Frame snapshots, one per reference | Hits (H) / faults (F) | Evicted pages in step order | Faults / hits | Fault / hit ratios |
|---|---|---|---|---|---|
| FIFO | `7-- 70- 701 201 201 231 230 430 420 423 023 023 023` | `FFFFHFFFFFFHH` | `---7-012304--` | 10 / 3 | 10/13 / 3/13 |
| LRU | `7-- 70- 701 201 201 203 203 403 402 432 032 032 032` | `FFFFHFHFFFFHH` | `---7-1-2304--` | 9 / 4 | 9/13 / 4/13 |
| Optimal | `7-- 70- 701 201 201 203 203 243 243 243 203 203 203` | `FFFFHFHFHHFHH` | `---7-1-0--4--` | 7 / 6 | 7/13 / 6/13 |

At reference 6 (page 3), FIFO evicts 0. LRU retains 0 because reference 5 used it and evicts 1. At reference 8 (page 4), OPT evicts 0 because 2 and 3 will be used sooner. As an independent check on OPT, the randomized suite explores every legal victim for small workloads and compares against the least attainable number of faults.

### Disk scheduling

The initial head is 53, the tracks are 0–199, and the input is `98, 183, 37, 122, 14, 124, 65, 67`. Each distance is the absolute difference between consecutive positions. Parentheses in the path mark unrequested boundary turns. All eight original requests are serviced. Removing a parenthesized boundary from a path gives its request service order after the initial head.

| Policy | Complete head path | Distances | Cumulative movement | Total / average tracks per request |
|---|---|---|---|---|
| FCFS | 53 → 98 → 183 → 37 → 122 → 14 → 124 → 65 → 67 | 45, 85, 146, 85, 108, 110, 59, 2 | 45, 130, 276, 361, 469, 579, 638, 640 | 640 / 80 |
| SSTF | 53 → 65 → 67 → 37 → 14 → 98 → 122 → 124 → 183 | 12, 2, 30, 23, 84, 24, 2, 59 | 12, 14, 44, 67, 151, 175, 177, 236 | 236 / 29.5 |
| SCAN left | 53 → 37 → 14 → (0) → 65 → 67 → 98 → 122 → 124 → 183 | 16, 23, 14, 65, 2, 31, 24, 2, 59 | 16, 39, 53, 118, 120, 151, 175, 177, 236 | 236 / 29.5 |
| SCAN right | 53 → 65 → 67 → 98 → 122 → 124 → 183 → (199) → 37 → 14 | 12, 2, 31, 24, 2, 59, 16, 162, 23 | 12, 14, 45, 69, 71, 130, 146, 308, 331 | 331 / 41.375 |

The left sweep covers 53 tracks to reach zero and 183 on the return. The right sweep covers 146 to reach 199 and 185 back to 14. Empty queue ends movement. A request at the physical boundary can serve as the turn. The seeded sweep model walks a track at a time, independently of the implementation's partition-and-sort strategy.

## E. Bug and fix report

| Bug ID | Severity | Issue | Root Cause | File Modified | Resolution | Retest Status |
|---|---|---|---|---|---|---|
| B01 | Critical | RR with quantum zero kept running until the isolated test worker was stopped. NaN produced NaN metrics. Duplicate IDs shared a completion time | CPU API accepted invalid quantum and workloads | js/algorithms.js | Validate all algorithm entry points and share row validation with the form | PASS, CPU rejection suite and UI05–06 |
| B02 | High | Arrival at the maximum safe integer plus burst 2 yielded WT −1 | Number addition rounded the finishing timestamp. Summing metrics could also lose integer precision | js/algorithms.js, js/app.js | Reject unrepresentable endpoints, sum metrics exactly and surface the error to the UI | PASS, CPU numeric tests |
| B03 | High | Valid IDs such as constructor and __proto__ collided with built-in object properties | Plain objects tracked IDs, finish times and colors | js/algorithms.js, js/app.js | Use a Set for uniqueness and prototype-free lookup tables | PASS, unusual-ID test and UI05 |
| B04 | High | A million uncontested quanta produced a single visible interval via a million loop iterations. Very large bursts scaled with that count | RR iterated through slices when no competing process was ready and placed no bound on materialized output | js/algorithms.js, js/app.js | Jump across uncontested quanta until completion or the relevant arrival boundary. Enforce and explain a 10,000-interval rendering limit | PASS, large RR cases, boundary test and UI16 |
| B05 | High | Invalid CSV files silently replaced existing rows, accepted extra columns, or generated IDs for missing cells | Header guessing and field truncation happened before validation | js/app.js | Parse optional header and quoted fields, validate the complete file, then replace rows | PASS, eleven rejection fixtures plus sample and quoted-ID imports |
| B06 | Medium | Invalid quantum produced a message while the offending field retained normal styling | CPU form never set its invalid class or ARIA state | js/app.js | Mark the quantum input and clear the state after correction/reset | PASS, UI05 |
| B07 | High | Zero frames and negative pages produced a replacement trace. The UI accepted integers that round to a different page ID | Missing API checks and digit-only UI parsing | js/pagereplacement.js, js/pagingui.js | Validate capacity, queue length and non-negative safe page integers | PASS, PG rejection tests and UI08 |
| B08 | Medium | At 320 and 375 px the CPU page measured 461 px wide | Single-column grid tracks inherited an intrinsic minimum from wide table content | css/style.css | Allow the grid track to shrink and keep wide data inside the existing scroll regions | PASS, all six layout sizes and mobile screenshot |
| B09 | Medium | Keyboard selection of a paging comparison row dropped focus | Picking an algorithm replaced the entire comparison table | js/pagingui.js | Update selection in place, synchronize the selector and redraw the trace | PASS, UI07 and UI15 |
| B10 | Medium | Long start and finish labels overlapped on the final short Gantt block | Segment widths ignored the absolute-positioned clock text | js/app.js | Reserve width for the actual digit count | PASS, UI18 with 16-digit timestamps |
| B11 | High | A fractional disk mean of 25/7 differed in its last representable digit. The seeded tests exposed the same issue in the revised CPU mean | Splitting the integer and fractional portions unnecessarily rounded twice for ordinary totals | js/diskscheduling.js, js/algorithms.js | Use direct division for safe totals and exact integer accumulation for large totals | PASS, targeted fractional test and all seeded CPU/disk runs |
| B12 | Medium | The line leaving the SCAN boundary could paint across its track label | The next SVG visit painted its segment after the previous annotation | js/diskui.js, css/style.css | Draw segments in a layer beneath all annotations, keeping segment and marker playback synchronized | PASS, UI09–10 and desktop screenshot |

## F. Test summary

| Count | Result |
|---|---:|
| Total planned case executions | 178 |
| Passed | 138 |
| Failed on final retest | 0 |
| Blocked by Chrome launch policy | 38 |
| Not tested | 2 |
| Pass rate among executed cases | 138 / (138 + 0) = 100% |
| Defects identified / resolved | 12 / 12 |

The 138 passes comprise 61 Node cases, one console demo, 35 HTTP browser cases each in Edge and Firefox, three additional Edge launch/motion/console checks, and three screenshot inspections. The 61 Node cases count each original assertion script as one legacy group alongside 10 CPU, 6 paging, 40 disk, and 3 randomized groups. The 2,000 iterations count within those randomized groups. The 38 Chrome cases were blocked as a group before any assertion ran. Earlier failing reproductions and intermediate reruns are excluded from the final denominator. Code coverage was not measured.

Remaining verification gaps are Chrome, physical touch devices and spoken screen-reader behavior. The HTTP comparisons used fallback fonts. Performance evidence includes the maximum safe single RR burst, the 10,000-interval limit, a ten-frame/100-reference browser trace, 100-request disk cases and the seeded workload runs. These are functional stress checks on this machine.

## G. Final readiness assessment and defense guide

| Use | Assessment | Evidence to show |
|---|---|---|
| Final submission | Ready within the documented input and chart limits | All nine standard results, preserved legacy assertions, and reproducible tests |
| Live demonstration | Ready in the tested Edge and Firefox environments | Edge direct-file launch, both HTTP suites, working example data, reset and validation recovery |
| Algorithm presentation | Ready | Follow one CPU time slice, one page eviction and one SCAN turn in section D and the corresponding chart |
| Project defense | Ready with the stated compatibility gaps | Independent expected values, counterexamples that failed before fixes, deterministic replay and explicit limits |

**Three-minute demonstration.** Start with RR and show P2 and P3 waiting before P1 re-enters at clock 2. On Paging, select the three-frame example and compare the victim chosen for page 3. On Disk, compare the default queue and toggle SCAN from left to right. Point out the ninth movement and the eight serviced requests. Finish by importing a malformed CSV into a populated table to demonstrate recovery.

| Possible instructor question | Answer |
|---|---|
| How do you know the implementation and tests do not simply repeat the same mistake? | The CPU reference advances one tick at a time. The OPT reference enumerates legal victim choices. The SCAN reference walks each physical track. These models are different from the production algorithms and are also checked against fixed hand-worked examples. |
| Can correct totals hide a bug? | Yes. SSTF and leftward SCAN both travel 236 tracks on the example, but their paths differ. Tests check individual steps, cumulative distances, request identities and chart coordinates. |
| What happens at a tie or slice boundary? | Ties use the documented input order for CPU and SSTF and the lowest slot for equally good OPT victims. An arrival at a quantum boundary joins before the preempted runner. Dedicated cases verify those decisions. |
| How do you preserve input data when validation fails? | CSV records are parsed into temporary rows and validated together. The existing table is replaced only after every row passes. Repeated invalid simulations clear obsolete results and allow correction. |
| Why stop a very large Gantt chart? | A single process with a very large burst can be represented by one interval. Alternating processes can require millions of distinct blocks. The simulator supports 10,000 distinct intervals, explains the limit and allows rerunning with a larger quantum. |
| What confidence do browser tests add? | They compare the displayed rows, colors, clock labels, SVG positions, selected states and messages with expected values. They also catch failures such as lost focus or overwritten CSV rows that pure algorithm tests cannot observe. |
| Is a 100% pass rate a proof of correctness? | It describes the executed cases. Fixed seeds allow exact replay, independent examples provide additional evidence, and section F identifies the checks still open. |

### Files changed during QA

| Files | Purpose |
|---|---|
| `js/algorithms.js`, `js/app.js` | Validate CPU inputs, protect arithmetic, speed up RR, protect CSV imports and correct clock-label layout |
| `js/pagereplacement.js`, `js/pagingui.js` | Validate page and frame inputs, preserve comparison selection and keyboard focus |
| `js/diskscheduling.js`, `js/diskui.js` | Correct fractional mean calculation and SVG annotation layering |
| `css/style.css` | Fix narrow grid overflow and keep line/marker animation synchronized |
| `tests/algorithms.test.js`, `tests/pagereplacement.test.js`, `tests/diskscheduling.test.js` | Preserve original assertions and add standard results, limits and defect regressions |
| `tests/invariants.test.js` | Add fixed-seed workloads and independent reference implementations |
| `tests/browser.html`, `tests/browser-checks.js` | Reproduce the interactive, CSV, visualization, keyboard and responsive tests in a real browser |
| `README.md`, `TEST_REPORT.md` | Document running the suites, supported inputs, chart limits, evidence and defense guide |

