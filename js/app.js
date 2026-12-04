/* UI: input table, validation, CSV upload, Gantt chart and metrics rendering. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var tbody = document.querySelector('#input-table tbody');
  var DEFAULTS = [['P1', 0, 5], ['P2', 2, 3], ['P3', 8, 2]];

  function addRow(pid, at, bt) {
    var tr = document.createElement('tr');
    var n = tbody.rows.length + 1;
    var vals = [pid || 'P' + n, at === undefined ? '' : at, bt === undefined ? '' : bt];
    vals.forEach(function (v, i) {
      var td = document.createElement('td');
      var inp = document.createElement('input');
      inp.type = i === 0 ? 'text' : 'number';
      if (i) { inp.min = i === 1 ? '0' : '1'; inp.step = '1'; }
      inp.value = v;
      inp.setAttribute('aria-label', ['Process ID', 'Arrival time', 'Burst time'][i]);
      td.appendChild(inp);
      tr.appendChild(td);
    });
    var td = document.createElement('td');
    var x = document.createElement('button');
    x.className = 'x'; x.textContent = '\u00d7'; x.title = 'Remove this row'; x.setAttribute('aria-label', 'Remove row');
    x.onclick = function () { tr.remove(); };
    td.appendChild(x); tr.appendChild(td);
    tbody.appendChild(tr);
  }

  function showErrors(errs) {
    var box = $('msg');
    box.innerHTML = '';
    errs.forEach(function (e) { var d = document.createElement('div'); d.textContent = e; box.appendChild(d); });
  }

  function wholeNumber(s) { return /^\d+$/.test(s.trim()) ? Number(s) : NaN; }

  function readProcess(values, seen, errors, label, inputs) {
    var p = { pid: values[0].trim(), at: wholeNumber(values[1]), bt: wholeNumber(values[2]) };
    var issues = Scheduler.processErrors(p, seen);
    seen.add(p.pid);
    ['pid', 'at', 'bt'].forEach(function (field, i) {
      if (issues[field]) errors.push(label + issues[field]);
      if (inputs) {
        inputs[i].classList.toggle('bad', Boolean(issues[field]));
        inputs[i].setAttribute('aria-invalid', String(Boolean(issues[field])));
      }
    });
    return p;
  }

  function readInput(forceQuantum) {
    var errs = [], procs = [], seen = new Set();
    Array.prototype.forEach.call(tbody.rows, function (tr, i) {
      var inputs = tr.querySelectorAll('input');
      var values = Array.from(inputs, function (input) { return input.value; });
      procs.push(readProcess(values, seen, errs, 'Row ' + (i + 1) + ': ', inputs));
    });
    if (!tbody.rows.length) errs.push('Add at least one process.');
    var q = wholeNumber($('quantum').value);
    var invalid = (forceQuantum || $('algo').value === 'RR') && (!Number.isSafeInteger(q) || q < 1);
    $('quantum').classList.toggle('bad', invalid);
    $('quantum').setAttribute('aria-invalid', String(invalid));
    if (invalid) errs.push('Time quantum must be a positive safe whole number.');
    return { procs: procs, errs: errs };
  }

  function colorMap(procs) {
    var m = Object.create(null);
    procs.forEach(function (p, i) { m[p.pid] = i % 10; }); // index into the .c0-.c9 palette in CSS
    return m;
  }

  function renderGantt(out, procs, label) {
    var g = $('gantt'), colors = colorMap(procs), lg = $('gantt-legend');
    $('sched-chip').textContent = label; $('sched-chip').hidden = false;
    lg.innerHTML = ''; lg.hidden = false;
    procs.forEach(function (p) {
      var li = document.createElement('li'); li.className = 'sw c' + colors[p.pid]; li.textContent = p.pid; lg.appendChild(li);
    });
    var total = out.gantt[out.gantt.length - 1].end;
    g.className = 'gantt'; g.innerHTML = '';
    void g.offsetWidth; g.className = 'gantt play'; // restart the reveal animation
    out.gantt.forEach(function (s, i) {
      var d = document.createElement('div');
      d.className = 'seg' + (s.pid === 'IDLE' ? ' idle' : '');
      d.style.flex = (s.end - s.start) + ' 0 0';
      // Reserve space for clock labels even when a very short interval follows a long idle period.
      var digits = String(s.start).length + (i === out.gantt.length - 1 ? String(total).length + 1 : 0);
      d.style.minWidth = 'max(36px, ' + (digits + 1) + 'ch)';
      if (s.pid !== 'IDLE') d.classList.add('c' + colors[s.pid]);
      d.textContent = s.pid;
      d.title = s.pid + ': ' + s.start + ' to ' + s.end;
      var t = document.createElement('span'); t.className = 't'; t.textContent = s.start; d.appendChild(t);
      if (i === out.gantt.length - 1) {
        var e = document.createElement('span'); e.className = 't end'; e.textContent = total; d.appendChild(e);
      }
      g.appendChild(d);
    });
  }

  function renderMetrics(out) {
    var tb = document.querySelector('#metrics tbody');
    tb.innerHTML = '';
    out.results.forEach(function (r) {
      var tr = document.createElement('tr');
      [r.pid, r.at, r.bt, r.ct, r.tat, r.wt].forEach(function (v) {
        var td = document.createElement('td'); td.textContent = v; tr.appendChild(td);
      });
      tb.appendChild(tr);
    });
    var a = $('averages');
    a.hidden = false;
    a.innerHTML = '';
    [['Average turnaround', out.avgTat.toFixed(2)], ['Average waiting', out.avgWt.toFixed(2)],
      ['CPU utilization', out.cpuUtilization.toFixed(2) + '%']].forEach(function (x) {
      var d = document.createElement('div'), b = document.createElement('b'), l = document.createElement('span');
      d.className = 'stat'; l.className = 'lab'; b.textContent = x[1]; l.textContent = x[0];
      d.appendChild(l); d.appendChild(b); a.appendChild(d);
    });
  }

  var comparing = false;
  var LABELS = { FCFS: 'First-Come, First-Served', SJF: 'Shortest-Job-First', RR: 'Round Robin' };

  function labelFor(algo, q) { return algo === 'RR' ? LABELS.RR + ' \u00b7 quantum ' + q : LABELS[algo]; }

  function show(algo, procs, q) {
    var out = Scheduler.run(algo, procs, q);
    renderGantt(out, procs, labelFor(algo, q));
    renderMetrics(out);
  }

  function renderComparison(procs, q, selected) {
    var rows = ['FCFS', 'SJF', 'RR'].map(function (a) { return { a: a, o: Scheduler.run(a, procs, q) }; });
    var min = Math.min.apply(null, rows.map(function (x) { return x.o.avgWt; }));
    var body = $('sched-compare-rows');
    body.innerHTML = '';
    rows.forEach(function (x) {
      var tr = document.createElement('tr'), first = document.createElement('td');
      first.textContent = labelFor(x.a, q);
      if (x.o.avgWt === min) {
        tr.className = 'best';
        var badge = document.createElement('span'); badge.className = 'badge'; badge.textContent = 'Lowest waiting';
        first.appendChild(badge);
      }
      tr.appendChild(first);
      [x.o.avgTat.toFixed(2), x.o.avgWt.toFixed(2), x.o.gantt[x.o.gantt.length - 1].end,
        x.o.cpuUtilization.toFixed(2) + '%'].forEach(function (v) {
        var td = document.createElement('td'); td.textContent = v; tr.appendChild(td);
      });
      tr.classList.toggle('sel', x.a === selected);
      tr.tabIndex = 0; tr.title = 'Show the schedule for ' + LABELS[x.a];
      var pick = function () {
        Array.from(body.rows).forEach(function (row) { row.classList.toggle('sel', row === tr); });
        $('algo').value = x.a;
        syncQuantum();
        show(x.a, procs, q);
      };
      tr.onclick = pick;
      tr.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } };
      body.appendChild(tr);
    });
    $('sched-comparison').hidden = false;
  }

  function syncQuantum() {
    $('quantum').disabled = !comparing && $('algo').value !== 'RR';
  }

  function clearResults() {
    $('sched-comparison').hidden = true;
    $('gantt').className = 'gantt empty';
    $('gantt').textContent = 'Run a simulation to see the schedule.';
    document.querySelector('#metrics tbody').innerHTML = '<tr><td colspan="6" class="empty">No results yet.</td></tr>';
    $('averages').hidden = true; $('sched-chip').hidden = true; $('gantt-legend').hidden = true;
  }

  function parseCsv(text) {
    var rows = [], seen = new Set(), errors = [], firstRecord = true;
    text.split(/\r?\n/).forEach(function (line, i) {
      if (!line.trim()) return;
      // One record per line; quoted IDs can contain commas and doubled quotes.
      var cell = /\s*(?:"((?:[^"]|"")*)"|([^",]*))\s*(,|$)/y;
      var values = [], more = true;
      while (more) {
        var m = cell.exec(line);
        if (!m) throw new Error('CSV line ' + (i + 1) + ' contains a malformed field.');
        values.push((m[1] === undefined ? m[2] : m[1].replace(/""/g, '"')).trim());
        more = m[3] === ',';
      }
      if (values.length !== 3) throw new Error('CSV line ' + (i + 1) + ' must contain Process ID, Arrival, and Burst.');
      var header = firstRecord && values.map(function (v) { return v.toLowerCase(); }).join(',') === 'process id,arrival,burst';
      firstRecord = false;
      if (header) return;
      rows.push(readProcess(values, seen, errors, 'CSV line ' + (i + 1) + ': '));
    });
    if (!rows.length) errors.push('The CSV file has no process rows. Use columns: Process ID, Arrival, Burst.');
    if (errors.length) throw new Error(errors.join('\n'));
    return rows;
  }

  $('algo').onchange = function () {
    var rr = this.value === 'RR';
    comparing = false;
    syncQuantum();
    $('quantum').classList.remove('bad');
    $('quantum').removeAttribute('aria-invalid');
    if (!rr) $('quantum').value = '';
  };
  $('add').onclick = function () { addRow(); };
  $('delete').onclick = function () { if (tbody.lastElementChild) tbody.lastElementChild.remove(); };
  $('upload').onclick = function () { $('csv').click(); };
  $('csv').onchange = function () {
    var file = this.files[0], input = this;
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var rows = parseCsv(String(reader.result));
        tbody.replaceChildren();
        rows.forEach(function (r) { addRow(r.pid, r.at, r.bt); });
        showErrors([]);
        clearResults();
      } catch (error) {
        showErrors(error.message.split('\n'));
      }
      input.value = '';
    };
    reader.onerror = function () { showErrors(['The CSV file could not be read.']); input.value = ''; };
    reader.readAsText(file);
  };
  $('run').onclick = function () {
    comparing = false; syncQuantum();
    var r = readInput();
    showErrors(r.errs);
    if (r.errs.length) { clearResults(); return; }
    var algo = $('algo').value, q = Number($('quantum').value);
    var out;
    try { out = Scheduler.run(algo, r.procs, q); }
    catch (error) { showErrors([error.message]); clearResults(); return; }
    // the label comes from the same values that were passed to the scheduler
    $('sched-comparison').hidden = true;
    renderGantt(out, r.procs, labelFor(algo, q));
    renderMetrics(out);
  };
  $('compare').onclick = function () {
    comparing = true; syncQuantum();
    var r = readInput(true);
    showErrors(r.errs);
    if (r.errs.length) { clearResults(); $('quantum').focus(); return; }
    var algo = $('algo').value, q = Number($('quantum').value);
    try { renderComparison(r.procs, q, algo); show(algo, r.procs, q); }
    catch (error) { showErrors([error.message]); clearResults(); }
  };
  $('example').onclick = function () { $('reset').onclick(); $('run').onclick(); };
  $('reset').onclick = function () {
    tbody.innerHTML = '';
    DEFAULTS.forEach(function (d) { addRow(d[0], d[1], d[2]); });
    $('algo').value = 'FCFS'; $('algo').onchange();
    showErrors([]); clearResults();
  };

  $('reset').onclick();
  $('run').onclick(); // open with a real schedule on screen
})();
