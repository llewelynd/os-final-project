/* Scheduling algorithms. Pure functions, no DOM access.
 * Input:  procs = [{pid, at, bt}]  (integers)
 * Output: { gantt: [{pid, start, end}], results: [{pid, at, bt, ct, tat, wt}], avgTat, avgWt, cpuUtilization }
 * Idle time is a gantt entry with pid === "IDLE". Results keep input order. */
(function (root) {
  'use strict';

  // Used by the form, CSV importer and both scheduler entry points.
  function processErrors(p, seen) {
    var errors = {};
    if (!p || typeof p.pid !== 'string' || !p.pid.trim()) errors.pid = 'Process ID is required.';
    else if (p.pid.trim().toUpperCase() === 'IDLE') errors.pid = '"IDLE" is reserved.';
    else if (seen.has(p.pid)) errors.pid = 'Process ID "' + p.pid + '" is already used.';
    if (!p || !Number.isSafeInteger(p.at) || p.at < 0) errors.at = 'Arrival must be a non-negative safe whole number.';
    if (!p || !Number.isSafeInteger(p.bt) || p.bt < 1) errors.bt = 'Burst must be a positive safe whole number.';
    return errors;
  }

  function validateProcesses(procs) {
    if (!Array.isArray(procs) || !procs.length) throw new RangeError('Add at least one process.');
    var seen = new Set();
    for (var p of procs) {
      var errors = Object.values(processErrors(p, seen));
      if (errors.length) throw new RangeError(errors.join(' '));
      seen.add(p.pid);
    }
  }

  function pushSeg(gantt, pid, start, end) {
    if (!Number.isSafeInteger(end)) throw new RangeError('Completion time exceeds the safe integer range.');
    var last = gantt[gantt.length - 1];
    if (last && last.pid === pid && last.end === start) last.end = end; // merge contiguous
    else {
      if (gantt.length >= 10000) throw new RangeError('The chart exceeds 10,000 intervals. Increase the quantum or use a smaller workload.');
      gantt.push({ pid: pid, start: start, end: end });
    }
  }

  function finish(procs, gantt, ct) {
    var results = procs.map(function (p) {
      var c = ct[p.pid], tat = c - p.at;
      return { pid: p.pid, at: p.at, bt: p.bt, ct: c, tat: tat, wt: tat - p.bt };
    });
    function mean(k) {
      var total = results.reduce(function (s, r) { return s + BigInt(r[k]); }, 0n);
      if (total <= Number.MAX_SAFE_INTEGER) return Number(total) / results.length;
      var count = BigInt(results.length);
      return Number(total / count) + Number(total % count) / results.length;
    }
    var busyTime = results.reduce(function (sum, process) { return sum + process.bt; }, 0);
    var elapsedTime = gantt[gantt.length - 1].end;
    return { gantt: gantt, results: results, avgTat: mean('tat'), avgWt: mean('wt'),
      cpuUtilization: busyTime / elapsedTime * 100 };
  }

  // Shared non-preemptive loop; pick() chooses from the ready list.
  function nonPreemptive(procs, pick) {
    validateProcesses(procs);
    var pending = procs.map(function (p, i) { return { p: p, i: i }; });
    var gantt = [], ct = Object.create(null), time = 0;
    while (pending.length) {
      var ready = pending.filter(function (x) { return x.p.at <= time; });
      if (!ready.length) {
        var next = Math.min.apply(null, pending.map(function (x) { return x.p.at; }));
        pushSeg(gantt, 'IDLE', time, next);
        time = next;
        continue;
      }
      var chosen = pick(ready);
      pushSeg(gantt, chosen.p.pid, time, time + chosen.p.bt);
      time += chosen.p.bt;
      ct[chosen.p.pid] = time;
      pending.splice(pending.indexOf(chosen), 1);
    }
    return finish(procs, gantt, ct);
  }

  function fcfs(procs) {
    return nonPreemptive(procs, function (ready) {
      return ready.reduce(function (a, b) {
        return (b.p.at < a.p.at || (b.p.at === a.p.at && b.i < a.i)) ? b : a;
      });
    });
  }

  function sjf(procs) {
    return nonPreemptive(procs, function (ready) {
      return ready.reduce(function (a, b) {
        if (b.p.bt !== a.p.bt) return b.p.bt < a.p.bt ? b : a;
        if (b.p.at !== a.p.at) return b.p.at < a.p.at ? b : a;
        return b.i < a.i ? b : a;
      });
    });
  }

  // Round Robin. New arrivals are queued before a preempted process is re-queued.
  function rr(procs, quantum) {
    validateProcesses(procs);
    if (!Number.isSafeInteger(quantum) || quantum < 1) throw new RangeError('Time quantum must be a positive safe whole number.');
    var order = procs.map(function (p, i) { return { p: p, i: i, rem: p.bt }; })
      .sort(function (a, b) { return a.p.at - b.p.at || a.i - b.i; });
    var gantt = [], ct = Object.create(null), queue = [], time = 0, nextIdx = 0, done = 0;

    function admit() {
      while (nextIdx < order.length && order[nextIdx].p.at <= time) queue.push(order[nextIdx++]);
    }

    while (done < order.length) {
      admit();
      if (!queue.length) {
        var t = order[nextIdx].p.at;
        pushSeg(gantt, 'IDLE', time, t);
        time = t;
        continue;
      }
      var cur = queue.shift();
      var slice = Math.min(quantum, cur.rem);
      // While alone the same process wins every quantum. Jump to completion
      // or the first slice boundary at/after the next arrival.
      if (!queue.length) {
        slice = cur.rem;
        if (nextIdx < order.length) {
          var gap = order[nextIdx].p.at - time;
          var remainder = gap % quantum;
          slice = Math.min(slice, remainder ? gap - remainder + quantum : gap);
        }
      }
      pushSeg(gantt, cur.p.pid, time, time + slice);
      time += slice;
      cur.rem -= slice;
      admit();
      if (cur.rem > 0) queue.push(cur);
      else { ct[cur.p.pid] = time; done++; }
    }
    return finish(procs, gantt, ct);
  }

  function run(algo, procs, quantum) {
    if (algo === 'FCFS') return fcfs(procs);
    if (algo === 'SJF') return sjf(procs);
    if (algo === 'RR') return rr(procs, quantum);
    throw new Error('Unknown algorithm: ' + algo);
  }

  var api = { fcfs: fcfs, sjf: sjf, rr: rr, run: run, processErrors: processErrors };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Scheduler = api;
})(typeof window !== 'undefined' ? window : this);
