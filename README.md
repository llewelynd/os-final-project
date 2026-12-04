<div align="center">

# OS Final Project

**An interactive simulator for CPU scheduling, page replacement, and disk scheduling algorithms.**

Enter your input, pick an algorithm, and watch the result unfold as a Gantt chart, a frame-by-frame trace, or a disk head path.

[Quick Start](#quick-start) · [Features](#features) · [Usage](#usage) · [How It Works](#how-it-works) · [Testing](#testing) · [Roadmap](#roadmap)

</div>

---

## Overview

This project helps you see how an operating system makes decisions. It brings three core algorithm topics together in one lightweight web app:

| Tab | What it simulates | Algorithms |
|-----|-------------------|------------|
| **CPU scheduling** | Which process runs next, and for how long | FCFS, SJF, Round Robin |
| **Page replacement** | Which memory page gets evicted when frames are full | FIFO, LRU, Optimal |
| **Disk scheduling** | In what order the disk head serves track requests | FCFS, SSTF, SCAN |

There is nothing to install and nothing to build. It is plain HTML, CSS, and JavaScript that runs entirely in your browser.

*Final term project for CS 3104N (Group 11): designing and implementing three algorithms each for CPU scheduling, page replacement, and disk scheduling.*

## Quick Start

1. Download or clone this repository.
2. Open `index.html` in any modern browser.

```bash
open index.html        # macOS
start index.html       # Windows
xdg-open index.html    # Linux
```

Prefer a local server? Either of these works too:

```bash
python3 -m http.server 8000    # then visit http://localhost:8000
```

## Features

### CPU Scheduling

- **Flexible input:** add and delete process rows by hand, or import them with **Upload CSV**
- **Gantt chart:** color-coded per process, with idle time shown explicitly
- **Full metrics:** Arrival (AT), Burst (BT), Completion (CT), Turnaround (TAT), and Waiting (WT) for every process, plus average TAT and WT
- **Clear validation:** problems are flagged on the offending field with a plain-language message

### Page Replacement

- **Frame-by-frame trace:** every reference is shown with its hit or fault clearly marked
- **Summary stats:** total faults, total hits, and fault and hit ratios
- **Compare all:** run FIFO, LRU, and Optimal side by side on the same input

### Disk Scheduling

- Follow the head on an SVG track diagram. Each movement has a matching row in the execution table.
- Play, pause, replay, or move one step at a time. With reduced motion enabled, the complete path appears immediately.
- Compare a fixed queue across three algorithms. Every algorithm tied for the lowest total movement is highlighted.

## Usage

### CPU scheduling

1. Fill in the process table (**Process ID**, **Arrival**, **Burst**), or click **Upload CSV**.
2. Choose an algorithm. For Round Robin, also enter a **time quantum**.
3. Run the simulation to see the Gantt chart and metrics table.

**Supported algorithms**

| Algorithm | Type | Behavior |
|-----------|------|----------|
| FCFS | Non-preemptive | Runs processes in order of arrival |
| SJF | Non-preemptive | Runs the shortest burst among arrived processes |
| Round Robin | Preemptive | Gives each process a fixed time slice in rotation |

**CSV format**

Use one process per line. The optional header is `Process ID,Arrival,Burst`. The importer accepts whitespace, UTF-8 BOM, Windows or Unix line endings, and quoted fields. It validates the entire file before replacing the table. Try the included `sample/processes.csv`.

```csv
Process ID,Arrival,Burst
P1,0,5
P2,2,3
P3,8,2
P4,9,4
```

**Input rules**

- Process IDs must be unique and non-empty. `IDLE` is reserved.
- Arrival time is a whole number, 0 or more.
- Burst time is a whole number greater than 0.
- Time quantum (Round Robin only) is a whole number greater than 0.
- Clock values and completion times must be safe integers. The simulator supports up to 10,000 distinct Gantt intervals per run. A larger Round Robin quantum can reduce the number of intervals.

### Page replacement

1. Enter a **reference string**, with pages separated by spaces or commas.
2. Set the number of **frames** (1 to 10).
3. Pick an algorithm, or click **Compare all**.

**Supported algorithms**

| Algorithm | Eviction rule |
|-----------|---------------|
| FIFO | Evicts the page that has been in memory the longest |
| LRU | Evicts the page that was used least recently |
| OPT | Evicts the page whose next use is farthest in the future |

**Try this:** reference string `7 0 1 2 0 3 0 4 2 3 0 3 2` with `3` frames.

**Input rules**

- Pages are non-negative safe integers, up to 100 pages per string.
- Frames is a whole number from 1 to 10.

### Disk scheduling

1. Open **Disk Scheduling** and choose FCFS, SSTF, or SCAN. The head starts at track `53` on a disk numbered `0` through `199`. The example queue is `98, 183, 37, 122, 14, 124, 65, 67`.
2. Enter 1–100 track requests separated by commas or whitespace. Use non-negative decimal whole numbers up to JavaScript's maximum safe integer (9,007,199,254,740,991). The maximum track must be positive. Requests and the initial head must lie within the inclusive disk range. Repeated tracks are valid.
3. Select **Run** for a single trace. For SCAN, choose left or right before running. **Compare All Three** also enables the SCAN direction control. Changing direction updates the comparison, and selecting an algorithm in the table displays its trace.
4. Read track numbers horizontally and step numbers downward. The solid starting dot marks the initial head, circles mark requests, and a dashed square marks a boundary turn. A square around a circle means the head serviced a request there. Arrows show travel direction. Consecutive requests at the same track have separate rows and zero distance.
5. Use **Load Example** to run the sample with the selected algorithm or comparison. **Reset** restores the default inputs, selects FCFS, and clears the output.

| Algorithm | How the next request is chosen | Trade-off |
|-----------|-------------------------------|-----------|
| FCFS | Serves each request in original queue order | Preserves arrival order, even when successive tracks are far apart |
| SSTF | Repeatedly selects the pending request closest to the current head. Equal distances go to the earliest input index | Minimizes each immediate move. With continuing arrivals, a distant request could starve. This simulator uses a fixed queue |
| SCAN | Serves requests at the initial head first, then sweeps in the chosen direction in track order. Equal-track requests retain input order | Groups nearby requests, but the trip to a physical boundary can add distance |

**SCAN boundary convention.** If requests remain behind the head, SCAN reaches track 0 or the maximum track before reversing. A real request at that endpoint also serves as the boundary visit. Starting at the endpoint can produce a turn at step 0. The simulation stops as soon as all requests have been serviced.

For the example above, the comparison gives:

| Run | Total movement (tracks) | Average (tracks/request) | Final head |
|-----|------------------------:|-------------------------:|-----------:|
| FCFS | 640 | 80 | 67 |
| SSTF | 236 | 29.5 | 183 |
| SCAN left | 236 | 29.5 | 183 |
| SCAN right | 331 | 41.375 | 14 |

## How It Works

### Metrics

```
Turnaround Time (TAT) = Completion Time − Arrival Time
Waiting Time (WT)     = Turnaround Time − Burst Time
Movement per step     = |next track − previous track|
Total head movement   = sum of all step distances, including boundary travel
Average head movement = total head movement ÷ number of serviced requests
```

### Tie-breaking rules

Results are deterministic, so the same input always gives the same chart.

- **FCFS:** earliest arrival first; ties go to the row listed first.
- **SJF:** shortest burst first, then earliest arrival, then the row listed first.
- **Round Robin:** processes that arrive during a time slice are queued *before* the preempted process is placed back in the queue.
- **Idle time:** when no process has arrived yet, the CPU idles until the next arrival, and the gap appears as `IDLE` on the Gantt chart.

### Disk scheduling API

`DiskScheduling.run(algorithm, requests, initialHead, maxTrack, direction, seekPerTrack = 1)` is available in the browser and through `require('./js/diskscheduling.js')` in Node. Use `'FCFS'`, `'SSTF'`, or `'SCAN'`. SCAN requires `'left'` or `'right'`. The module validates its inputs and works on a copy of the queue.

The result includes the original queue, service order, full head path, movement steps, boundary turns, and metrics. Each request step identifies its zero-based original queue index. Boundary-only steps carry a null index. Whole-number distances and cumulative totals stay exact, using a `BigInt` for a sum above the safe integer range. The interface rounds average movement to two decimal places. All disk distances are measured in tracks. Seek time is distance times `seekPerTrack` (ms, default 1): the result adds `totalSeekTime`, `averageSeekTime`, and per-step `seekTime` / `cumulativeSeekTime`.

## Testing

Requires [Node.js](https://nodejs.org). Run from the project root:

```bash
node tests/algorithms.test.js          # scheduling algorithms
node tests/pagereplacement.test.js     # page replacement algorithms
node tests/diskscheduling.test.js      # disk paths, metrics, ties, boundaries and validation
node tests/invariants.test.js          # 2,000 fixed-seed policy runs against independent checks
node backend_demo.js                   # console examples for all three modules
```

The algorithm modules contain no DOM code and work in both the browser and Node, so the UI, the demo, and the tests all run the same logic.

To run the browser regressions, start a local HTTP server from this directory and open `/tests/browser.html`. The harness exercises the actual simulator in an iframe and prints a result for each case. The application itself also runs directly from `index.html`. The [QA report](TEST_REPORT.md) records the tested browsers, independent calculations, fixes, and limitations.

## Project Structure

```
os-final-project/
├── index.html                # Page layout for all three tabs
├── css/
│   └── style.css             # Styling
├── js/
│   ├── algorithms.js         # FCFS, SJF, Round Robin, metrics
│   ├── app.js                # Scheduling UI: table, validation, CSV, Gantt
│   ├── pagereplacement.js    # FIFO, LRU, Optimal
│   ├── pagingui.js           # Page replacement UI and tab switching
│   ├── diskscheduling.js     # Disk policies, input checks and movement accounting
│   └── diskui.js             # Disk settings, comparison, chart playback and trace
├── sample/
│   └── processes.csv         # Example CSV for upload
├── tests/
│   ├── algorithms.test.js
│   ├── pagereplacement.test.js
│   ├── diskscheduling.test.js
│   ├── invariants.test.js
│   ├── browser.html
│   └── browser-checks.js
├── TEST_REPORT.md            # Test outcomes and defense guide
└── backend_demo.js           # Console demo of all three modules
```

## Roadmap

- [x] CPU scheduling: FCFS, SJF, Round Robin
- [x] Page replacement: FIFO, LRU, Optimal
- [x] Disk scheduling with FCFS, SSTF, and bidirectional SCAN, including path playback, movement metrics, and side-by-side comparison

## Tech Stack

HTML · CSS · JavaScript (no frameworks, no build tools)

## Team

- Jyreneah Angel
- Llewelyn Dramayo
