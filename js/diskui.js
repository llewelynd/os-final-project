/* Disk tab. The chart, table and comparison all use the same simulation results. */
(function () {
  'use strict';
  const get = name => document.getElementById('disk-' + name);
  const algorithms = ['FCFS', 'SSTF', 'SCAN'];
  const fields = ['algorithm', 'requests', 'head', 'maxTrack', 'seekTime', 'direction'];
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let comparing = false, result = null, position = 0, timer = null;
  let chartWidth = 0, markers = [];

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = String(text);
    if (className) node.className = className;
    return node;
  }

  function readNumber(token) {
    return /^\d+$/.test(token.trim()) ? Number(token) : NaN;
  }

  function readDecimal(token) {
    return /^(\d+\.?\d*|\.\d+)$/.test(token.trim()) ? Number(token) : NaN;
  }

  function fmt(value) {
    return String(Math.round(value * 1000) / 1000);
  }

  function feedback(errors) {
    get('msg').replaceChildren();
    for (const field of fields) {
      const input = get(field);
      input.classList.toggle('bad', Boolean(errors[field]));
      input.setAttribute('aria-invalid', String(Boolean(errors[field])));
      if (errors[field]) get('msg').append(element('div', errors[field]));
      const ids = [field === 'requests' && 'disk-hint', errors[field] && 'disk-msg'].filter(Boolean);
      if (ids.length) input.setAttribute('aria-describedby', ids.join(' '));
      else input.removeAttribute('aria-describedby');
    }
  }

  // Round the exact ratio once, including when its integer part exceeds Number precision.
  function average(out) {
    const count = BigInt(out.serviced);
    const cents = (BigInt(out.totalMovement) * 100n + count / 2n) / count;
    return String(cents / 100n) + '.' + String(cents % 100n).padStart(2, '0');
  }

  function label(out) {
    return out.algorithm === 'SCAN' ? 'SCAN · ' + out.direction : out.algorithm;
  }

  function action(out, step) {
    if (step.kind === 'boundary') return 'Reach the physical boundary and reverse.';
    let reason;
    if (out.algorithm === 'FCFS') reason = 'next in queue';
    else if (out.algorithm === 'SSTF') reason = 'closest pending track';
    else if (step.from === out.initialHead && step.to === out.initialHead) reason = 'at the initial head';
    else {
      const turn = out.boundaryEvents[0];
      const reversed = turn && step.step > turn.step;
      const left = reversed ? out.direction === 'right' : out.direction === 'left';
      reason = left ? 'on the leftward sweep' : 'on the rightward sweep';
    }
    return 'Serve request ' + (step.requestIndex + 1) + ' (' + reason + ').' +
      (step.reverses ? ' Reverse at this boundary.' : '');
  }

  function svgNode(parent, name, attrs, text) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    if (text !== undefined) node.textContent = text;
    parent.append(node);
    return node;
  }

  function drawChart() {
    const box = get('chart');
    if (!result || !box.clientWidth) return;
    const width = Math.max(320, Math.min(840, box.clientWidth));
    if (width === chartWidth) return;
    chartWidth = width;
    const out = result, left = 46, right = width - 18;
    const x = track => left + (track / out.maxTrack) * (right - left);
    const y = i => 76 + i * 32;
    const height = y(out.steps.length) + 24;
    box.replaceChildren();
    const svg = svgNode(box, 'svg', {viewBox: '0 0 ' + width + ' ' + height, width, height,
      role: 'img', 'aria-label': label(out) + ' head path. Each plotted step is detailed in the execution table.'});
    svgNode(svg, 'text', {x: left, y: 16}, 'Disk track');
    svgNode(svg, 'text', {x: 0, y: 57}, 'Step');
    const ticks = out.maxTrack > 999999 ? 1 : Math.min(out.maxTrack, width < 480 ? 2 : 4);
    for (let i = 0; i <= ticks; i++) {
      const track = Math.round(out.maxTrack * (i / ticks));
      svgNode(svg, 'line', {x1: x(track), x2: x(track), y1: 42, y2: height - 12, class: 'disk-grid'});
      svgNode(svg, 'text', {x: x(track), y: 36, 'text-anchor': i === ticks ? 'end' : 'middle'}, track);
    }
    const defs = svgNode(svg, 'defs', {});
    const arrow = svgNode(defs, 'marker', {id: 'disk-arrow', viewBox: '0 0 8 8', refX: 4, refY: 4,
      markerWidth: 5, markerHeight: 5, orient: 'auto'});
    svgNode(arrow, 'path', {d: 'M0 0 L8 4 L0 8 Z', fill: 'var(--wine)'});
    // Paint the whole path beneath its annotations, including the line leaving a boundary.
    const lines = svgNode(svg, 'g', {});
    markers = out.path.map((track, i) => {
      const step = out.steps[i - 1], px = x(track), py = y(i);
      const group = svgNode(svg, 'g', {class: 'disk-visit'});
      svgNode(group, 'title', {}, i ? 'Step ' + i + ' · ' + action(out, step) : 'Initial head at ' + track);
      let segment;
      if (step) {
        const prev = x(step.from);
        const points = [[prev, y(i - 1)], [(prev + px) / 2, py - 16], [px, py]];
        segment = svgNode(lines, 'polyline', {points: points.map(pair => pair.join(',')).join(' '),
          class: 'disk-segment', 'marker-mid': 'url(#disk-arrow)'});
      }
      svgNode(group, 'text', {x: 4, y: py + 4}, i);
      if (!step || step.kind === 'request') {
        svgNode(group, 'circle', {cx: px, cy: py, r: 5, class: i ? 'disk-point' : 'disk-origin'});
      }
      if (out.boundaryEvents.some(event => event.step === i)) {
        svgNode(group, 'rect', {x: px - 8, y: py - 8, width: 16, height: 16, class: 'disk-turn'});
      }
      const alignLeft = px > (left + right) / 2;
      svgNode(group, 'text', {x: px + (alignLeft ? -12 : 12), y: py + 4,
        'text-anchor': alignLeft ? 'end' : 'start', class: 'disk-track-label'}, i ? track : 'Start ' + track);
      return { group, segment };
    });
    updatePosition(position);
  }

  function pause() {
    clearInterval(timer);
    timer = null;
    get('play').textContent = 'Play';
  }

  function updatePosition(next, follow = false) {
    position = next;
    markers.forEach(({group, segment}, i) => {
      group.classList.toggle('pending', i > next);
      if (segment) segment.classList.toggle('pending', i > next);
    });
    const step = result.steps[next - 1];
    get('position').textContent = 'Step ' + next + ' of ' + result.steps.length + ' · Track ' + result.path[next] +
      (step ? ' · ' + action(result, step) : (result.boundaryEvents[0]?.step === 0 ? ' · Reverse at the initial boundary.' : ' · Initial head'));
    get('prev').disabled = next === 0;
    get('next').disabled = next === result.steps.length;
    if (follow && markers[next]) {
      const box = get('chart'), bounds = box.getBoundingClientRect();
      const row = markers[next].group.getBoundingClientRect();
      if (row.bottom > bounds.bottom) box.scrollTop += row.bottom - bounds.bottom + 12;
      else if (row.top < bounds.top) box.scrollTop -= bounds.top - row.top + 12;
    }
    if (next === result.steps.length) pause();
  }

  function play() {
    if (position === result.steps.length) updatePosition(0, true);
    get('play').textContent = 'Pause';
    timer = setInterval(() => {
      if (document.hidden || get('view').hidden) pause();
      else updatePosition(position + 1, true);
    }, 480);
  }

  function render(out) {
    pause();
    result = out;
    get('empty').hidden = true;
    get('results').hidden = false;
    get('chip').textContent = label(out);
    get('scan-note').hidden = out.algorithm !== 'SCAN';
    const stats = get('stats');
    stats.replaceChildren();
    for (const [title, value, detail] of [
      ['Total movement', out.totalMovement, 'tracks'],
      ['Average movement', average(out), 'tracks per request'],
      ['Total seek time', fmt(out.totalSeekTime) + ' ms', fmt(out.seekTimePerTrack) + ' ms per track'],
      ['Average seek time', fmt(out.averageSeekTime) + ' ms', 'per request'],
      ['Requests serviced', out.serviced + ' / ' + out.requests.length, 'serviced / total'],
      ['Head position', out.initialHead + ' → ' + out.finalHead, 'initial → final']
    ]) {
      const stat = element('div', undefined, 'stat');
      stat.append(element('span', title, 'lab'), element('b', value), element('small', detail));
      stats.append(stat);
    }
    get('order').textContent = out.serviceOrder.join(' → ');
    get('steps').replaceChildren();
    for (const step of out.steps) {
      const row = element('tr');
      for (const value of [step.step, step.from, step.to, step.distance, step.cumulative, fmt(step.seekTime) + ' ms', fmt(step.cumulativeSeekTime) + ' ms', action(out, step)]) {
        row.append(element('td', value));
      }
      get('steps').append(row);
    }
    chartWidth = 0;
    markers = [];
    position = motion.matches ? out.steps.length : 0;
    get('chart').scrollTop = 0;
    drawChart();
    updatePosition(position);
    if (!motion.matches) play();
  }

  function renderComparison(outputs) {
    const min = outputs.reduce((best, out) => out.totalMovement < best ? out.totalMovement : best, outputs[0].totalMovement);
    const body = get('compare-rows');
    body.replaceChildren();
    for (const out of outputs) {
      const row = element('tr'), first = element('td');
      const button = element('button', label(out), 'disk-pick');
      button.type = 'button';
      first.append(button);
      if (out.totalMovement === min) {
        row.classList.add('best');
        first.append(element('span', 'Least movement', 'badge'));
      }
      row.append(first);
      for (const value of [out.serviced, out.totalMovement, average(out), fmt(out.totalSeekTime) + ' ms', fmt(out.averageSeekTime) + ' ms', out.finalHead]) row.append(element('td', value));
      function select() {
        for (const other of body.rows) {
          other.classList.toggle('sel', other === row);
          other.querySelector('button').setAttribute('aria-pressed', String(other === row));
        }
        get('algorithm').value = out.algorithm;
        render(out);
      }
      row.onclick = select;
      const selected = get('algorithm').value === out.algorithm;
      row.classList.toggle('sel', selected);
      button.setAttribute('aria-pressed', String(selected));
      body.append(row);
    }
    get('comparison').hidden = false;
  }

  function clearResults() {
    pause();
    result = null;
    markers = [];
    get('empty').hidden = false;
    get('results').hidden = true;
    get('comparison').hidden = true;
  }

  function syncDirection() {
    get('direction').disabled = !comparing && get('algorithm').value !== 'SCAN';
  }

  function simulate(compare) {
    comparing = compare;
    syncDirection();
    const algorithm = get('algorithm').value;
    const requests = get('requests').value.split(/[\s,]+/).filter(Boolean).map(readNumber);
    const seek = readDecimal(get('seekTime').value);
    const args = [requests, readNumber(get('head').value), readNumber(get('maxTrack').value), get('direction').value];
    const errors = DiskScheduling.validate(algorithm, ...args, compare, seek);
    feedback(errors);
    if (Object.keys(errors).length) {
      clearResults();
      get(Object.keys(errors)[0]).focus();
      return;
    }
    const outputs = (compare ? algorithms : [algorithm]).map(name => DiskScheduling.run(name, ...args, seek));
    if (compare) renderComparison(outputs);
    else get('comparison').hidden = true;
    render(outputs.find(out => out.algorithm === algorithm));
  }

  get('settings').onsubmit = event => { event.preventDefault(); simulate(false); };
  get('compare').onclick = () => simulate(true);
  get('algorithm').onchange = () => { comparing = false; syncDirection(); clearResults(); feedback({}); };
  get('direction').onchange = () => { if (comparing) simulate(true); else clearResults(); };
  for (const field of ['requests', 'head', 'maxTrack', 'seekTime']) get(field).oninput = clearResults;
  get('example').onclick = () => {
    const algorithm = get('algorithm').value;
    get('settings').reset();
    get('algorithm').value = algorithm;
    simulate(comparing);
  };
  get('reset').onclick = () => {
    get('settings').reset();
    comparing = false;
    syncDirection();
    feedback({});
    clearResults();
  };
  get('play').onclick = () => { if (timer !== null) pause(); else play(); };
  get('prev').onclick = () => { pause(); updatePosition(position - 1, true); };
  get('next').onclick = () => { pause(); updatePosition(position + 1, true); };
  get('replay').onclick = () => { pause(); updatePosition(0, true); play(); };
  motion.addEventListener('change', () => {
    if (result && motion.matches) updatePosition(result.steps.length);
  });
  new ResizeObserver(drawChart).observe(get('chart'));
})();
