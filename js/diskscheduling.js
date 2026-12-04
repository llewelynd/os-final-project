/* Pure disk scheduling for a fixed queue on tracks 0 through maxTrack, inclusive. */
(function (root) {
  'use strict';

  function validate(algorithm, requests, head, maxTrack, direction, compare = false, seekPerTrack = 1) {
    const errors = {};
    const validMax = Number.isSafeInteger(maxTrack) && maxTrack > 0;
    if (!['FCFS', 'SSTF', 'SCAN'].includes(algorithm)) errors.algorithm = 'Choose FCFS, SSTF, or SCAN.';
    if (!validMax) errors.maxTrack = 'Maximum track must be a positive safe whole number.';
    if (!Number.isSafeInteger(head) || head < 0) errors.head = 'Initial head must be a non-negative safe whole number.';
    else if (validMax && head > maxTrack) errors.head = 'Initial head must be between 0 and ' + maxTrack + '.';
    if (!Array.isArray(requests) || !requests.length) errors.requests = 'Enter at least one disk request.';
    else if (requests.length > 100) errors.requests = 'Enter at most 100 disk requests.';
    else {
      for (const [index, track] of requests.entries()) {
        if (!Number.isSafeInteger(track) || track < 0) {
          errors.requests = 'Request ' + (index + 1) + ' must be a non-negative safe whole number.';
          break;
        }
        if (validMax && track > maxTrack) {
          errors.requests = 'Request ' + (index + 1) + ' (' + track + ') falls outside tracks 0 to ' + maxTrack + '.';
          break;
        }
      }
    }
    if (typeof seekPerTrack !== 'number' || !Number.isFinite(seekPerTrack) || seekPerTrack <= 0 || seekPerTrack > 1e6) {
      errors.seekTime = 'Seek time per track must be a positive number up to 1,000,000 ms.';
    }
    if ((algorithm === 'SCAN' || compare) && !['left', 'right'].includes(direction)) {
      errors.direction = 'Choose left or right for SCAN.';
    }
    return errors;
  }

  // A visit carries its original queue index, or null for an unrequested boundary.
  function fcfs(pending) {
    return pending;
  }

  function sstf(pending, head) {
    const visits = [];
    while (pending.length) {
      let best = 0;
      for (let i = 1; i < pending.length; i++) {
        if (Math.abs(pending[i].track - head) < Math.abs(pending[best].track - head)) best = i;
      }
      const [next] = pending.splice(best, 1);
      visits.push(next);
      head = next.track;
    }
    return visits;
  }

  function scan(pending, head, maxTrack, direction) {
    const left = direction === 'left';
    const boundary = left ? 0 : maxTrack;
    const lower = pending.filter(r => r.track < head).sort((a, b) => b.track - a.track);
    const higher = pending.filter(r => r.track > head).sort((a, b) => a.track - b.track);
    const visits = pending.filter(r => r.track === head);
    visits.push(...(left ? lower : higher));
    const remaining = left ? higher : lower;
    if (!remaining.length) return visits;

    const last = visits[visits.length - 1];
    // A request at the endpoint can also mark the turn. Starting at the
    // endpoint needs no extra movement either (the turn is then at step 0).
    if ((last ? last.track : head) !== boundary) visits.push({ track: boundary, requestIndex: null });
    if (visits.length) visits[visits.length - 1].reverses = true;
    return visits.concat(remaining);
  }

  // Seek time is distance times a constant per-track cost (ms); rounded to hide float noise.
  function ms(value) {
    return Math.round(value * 1e6) / 1e6;
  }

  function run(algorithm, requests, initialHead, maxTrack, direction, seekPerTrack = 1) {
    const errors = validate(algorithm, requests, initialHead, maxTrack, direction, false, seekPerTrack);
    if (Object.keys(errors).length) throw new RangeError(Object.values(errors).join(' '));
    const pending = requests.map((track, requestIndex) => ({ track, requestIndex }));
    const schedule = { FCFS: fcfs, SSTF: sstf, SCAN: scan }[algorithm];
    const visits = schedule(pending, initialHead, maxTrack, direction);
    const path = [initialHead], serviceOrder = [], boundaryEvents = [];
    let head = initialHead, total = 0n;
    if (algorithm === 'SCAN' && initialHead === (direction === 'left' ? 0 : maxTrack)
        && visits[0].track !== initialHead) {
      boundaryEvents.push({ step: 0, track: initialHead });
    }
    const steps = visits.map((visit, i) => {
      const from = head, to = visit.track, distance = Math.abs(to - from);
      head = to;
      total += BigInt(distance);
      path.push(to);
      if (visit.requestIndex !== null) serviceOrder.push(to);
      if (visit.reverses) boundaryEvents.push({ step: i + 1, track: to });
      return {
        step: i + 1, from, to, distance, cumulative: exactTotal(total),
        seekTime: ms(distance * seekPerTrack), cumulativeSeekTime: ms(Number(total) * seekPerTrack),
        kind: visit.requestIndex === null ? 'boundary' : 'request',
        requestIndex: visit.requestIndex, reverses: Boolean(visit.reverses)
      };
    });
    const count = BigInt(serviceOrder.length);
    return {
      algorithm, initialHead, maxTrack, direction: algorithm === 'SCAN' ? direction : null,
      seekTimePerTrack: seekPerTrack,
      totalSeekTime: ms(Number(total) * seekPerTrack),
      averageSeekTime: ms(Number(total) * seekPerTrack / serviceOrder.length),
      requests: requests.slice(), serviceOrder, path, steps, boundaryEvents, finalHead: head,
      serviced: serviceOrder.length, totalMovement: exactTotal(total),
      averageMovement: total <= Number.MAX_SAFE_INTEGER ? Number(total) / serviceOrder.length
        : Number(total / count) + Number(total % count) / serviceOrder.length
    };
  }

  // Individual tracks are safe integers, but up to 100 movements can exceed that range.
  function exactTotal(total) {
    return total <= Number.MAX_SAFE_INTEGER ? Number(total) : total;
  }

  const api = { run, validate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DiskScheduling = api;
})(typeof window !== 'undefined' ? window : this);
