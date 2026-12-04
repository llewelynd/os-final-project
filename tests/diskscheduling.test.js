// Run with: node tests/diskscheduling.test.js
const assert = require("node:assert/strict");
const { test } = require("node:test");
const Disk = require("../js/diskscheduling.js");
const queue = Object.freeze([98, 183, 37, 122, 14, 124, 65, 67]);

// Check the accounting independently from the scheduler, including request identities.
function checkTrace(out, requests) {
  assert.deepEqual(out.requests, requests);
  assert.notEqual(out.requests, requests);
  assert.equal(out.path[0], out.initialHead);
  assert.equal(out.steps.length + 1, out.path.length);
  let total = 0n;
  const indices = [];
  for (const [i, step] of out.steps.entries()) {
    assert.deepEqual(
      [step.step, step.from, step.to],
      [i + 1, out.path[i], out.path[i + 1]]
    );
    assert.equal(step.distance, Math.abs(step.from - step.to));
    total += BigInt(step.distance);
    assert.equal(BigInt(step.cumulative), total);
    if (step.kind === "request") {
      indices.push(step.requestIndex);
      assert.equal(requests[step.requestIndex], step.to);
    } else {
      assert.equal(step.requestIndex, null);
      assert.equal(step.kind, "boundary");
      assert.equal(step.reverses, true);
    }
  }
  assert.deepEqual(
    out.serviceOrder,
    indices.map((i) => requests[i])
  );
  assert.deepEqual(
    indices.sort((a, b) => a - b),
    [...requests.keys()]
  );
  assert.equal(out.finalHead, out.path.at(-1));
  assert.equal(out.serviced, requests.length);
  assert.equal(BigInt(out.totalMovement), total);
  if (total <= Number.MAX_SAFE_INTEGER)
    assert.equal(out.averageMovement, Number(total) / requests.length);
}

for (const [algo, direction, path, total, average] of [
  ["FCFS", null, [53, 98, 183, 37, 122, 14, 124, 65, 67], 640, 80],
  ["SSTF", null, [53, 65, 67, 37, 14, 98, 122, 124, 183], 236, 29.5],
  ["SCAN", "left", [53, 37, 14, 0, 65, 67, 98, 122, 124, 183], 236, 29.5],
  ["SCAN", "right", [53, 65, 67, 98, 122, 124, 183, 199, 37, 14], 331, 41.375],
]) {
  test([algo, direction, "textbook queue"].filter(Boolean).join(" "), () => {
    const out = Disk.run(algo, queue, 53, 199, direction);
    checkTrace(out, queue);
    assert.equal(out.algorithm, algo);
    assert.equal(out.direction, direction);
    assert.deepEqual(out.path, path);
    assert.equal(out.totalMovement, total);
    assert.equal(out.averageMovement, average);
    const boundary = direction === "left" ? 0 : 199;
    assert.deepEqual(
      out.boundaryEvents,
      direction ? [{ step: path.indexOf(boundary), track: boundary }] : []
    );
  });
}

test("SSTF breaks equal-distance ties in original input order", () => {
  for (const requests of [
    [40, 60],
    [60, 40],
  ]) {
    assert.deepEqual(
      Disk.run("SSTF", requests, 50, 100).serviceOrder,
      requests
    );
  }
});

for (const [name, requests, head, direction, path, events] of [
  [
    "at-head duplicates first",
    [8, 5, 2, 5],
    5,
    "left",
    [5, 5, 5, 2, 0, 8],
    [[4, 0]],
  ],
  ["duplicate requests at zero", [8, 0, 0], 5, "left", [5, 0, 0, 8], [[2, 0]]],
  ["requests at both endpoints", [0, 10], 5, "right", [5, 10, 0], [[1, 10]]],
  ["start at outward boundary", [0], 10, "right", [10, 0], [[0, 10]]],
  [
    "service initial boundary before turn",
    [10, 0, 0],
    0,
    "left",
    [0, 0, 0, 10],
    [[2, 0]],
  ],
  ["single request behind head", [1], 5, "right", [5, 10, 1], [[1, 10]]],
  ["only forward requests", [7, 6, 8], 5, "right", [5, 6, 7, 8], []],
  ["single at-head request", [5], 5, "left", [5, 5], []],
]) {
  test("SCAN " + name, () => {
    const out = Disk.run("SCAN", Object.freeze(requests), head, 10, direction);
    checkTrace(out, requests);
    assert.deepEqual(out.path, path);
    assert.deepEqual(
      out.boundaryEvents,
      events.map(([step, track]) => ({ step, track }))
    );
  });
}

for (const algo of ["FCFS", "SSTF", "SCAN"]) {
  test(
    algo + " preserves 100 zero-distance duplicate requests and their indices",
    () => {
      const requests = Object.freeze(Array(100).fill(0));
      const out = Disk.run(algo, requests, 0, 1, "left");
      checkTrace(out, requests);
      assert.equal(out.totalMovement, 0);
      assert.deepEqual(
        out.steps.map((step) => step.requestIndex),
        [...requests.keys()]
      );
      assert.deepEqual(out.boundaryEvents, []);
    }
  );
}

test("safe track inputs can accumulate beyond the safe Number range", () => {
  const max = Number.MAX_SAFE_INTEGER,
    requests = [max, 0, max, 0, max - 1];
  const out = Disk.run("FCFS", requests, 0, max);
  assert.equal(out.totalMovement, 5n * BigInt(max) - 1n);
  checkTrace(out, requests);
});

test("average stays exact for five full-disk movements at the largest supported track", () => {
  const max = Number.MAX_SAFE_INTEGER;
  const out = Disk.run("FCFS", [max, 0, max, 0, max], 0, max);
  assert.equal(out.averageMovement, max);
});

test("ordinary fractional average uses a single floating-point division", () => {
  const out = Disk.run("FCFS", [25, 25, 25, 25, 25, 25, 25], 0, 25);
  assert.equal(out.averageMovement, 25 / 7);
});

for (const [name, args, field] of [
  ["unknown algorithm", ["LOOK", [1], 1, 2], "algorithm"],
  ["missing queue", ["FCFS", null, 1, 2], "requests"],
  ["empty queue", ["FCFS", [], 1, 2], "requests"],
  ["101 requests", ["FCFS", Array(101).fill(1), 1, 2], "requests"],
  ["negative request", ["FCFS", [-1], 1, 2], "requests"],
  ["out-of-range request", ["FCFS", [3], 1, 2], "requests"],
  ["fractional request", ["FCFS", [1.5], 1, 2], "requests"],
  ["text request", ["SSTF", ["2"], 1, 2], "requests"],
  ["unsafe request", ["SCAN", [2 ** 53], 1, 2, "left"], "requests"],
  ["sparse queue", ["FCFS", Array(2), 1, 2], "requests"],
  ["negative head", ["FCFS", [1], -1, 2], "head"],
  ["out-of-range head", ["FCFS", [1], 3, 2], "head"],
  ["fractional head", ["FCFS", [1], 0.5, 2], "head"],
  ["unsafe head", ["FCFS", [1], 2 ** 53, 2], "head"],
  ["zero maximum", ["FCFS", [0], 0, 0], "maxTrack"],
  ["negative maximum", ["FCFS", [0], 0, -1], "maxTrack"],
  ["fractional maximum", ["FCFS", [0], 0, 1.5], "maxTrack"],
  ["unsafe maximum", ["FCFS", [0], 0, 2 ** 53], "maxTrack"],
  ["missing direction", ["SCAN", [1], 1, 2], "direction"],
  ["unknown direction", ["SCAN", [1], 1, 2, "up"], "direction"],
]) {
  test("rejects " + name, () => {
    assert.ok(Disk.validate(...args)[field]);
    assert.throws(() => Disk.run(...args), RangeError);
  });
}

test("comparison validates SCAN direction for any selected algorithm", () => {
  assert.ok(Disk.validate("FCFS", [0], 0, 1, "", true).direction);
  assert.deepEqual(Disk.validate("FCFS", [0], 0, 1), {});
});

test("seek time scales movement by the per-track cost", () => {
  const out = Disk.run(
    "FCFS",
    [98, 183, 37, 122, 14, 124, 65, 67],
    53,
    199,
    null,
    0.5
  );
  assert.equal(out.totalSeekTime, 320);
  assert.equal(out.averageSeekTime, 40);
  assert.equal(out.steps[0].seekTime, 22.5);
  assert.equal(out.steps.at(-1).cumulativeSeekTime, 320);
  assert.equal(Disk.run("SSTF", queue.slice(), 53, 199).totalSeekTime, 236);
});

test("seek time per track is validated", () => {
  for (const bad of [0, -1, NaN, Infinity, 1e7]) {
    assert.ok(Disk.validate("FCFS", [1], 0, 10, null, false, bad).seekTime);
  }
  assert.throws(() => Disk.run("FCFS", [1], 0, 10, null, 0), RangeError);
});
