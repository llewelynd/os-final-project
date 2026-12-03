// Deterministic differential tests. Run with node tests/invariants.test.js.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const CPU = require('../js/algorithms');
const Pages = require('../js/pagereplacement');
const Disk = require('../js/diskscheduling');

function generator(seed) {
  let state = seed;
  return limit => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) % limit;
  };
}

// One decision per clock tick. At a slice boundary, arrivals join before the previous runner.
function cpuTicks(policy, rows, quantum) {
  const remaining = rows.map(p => p.bt), ready = [], ticks = [];
  let current = null, preempted = null, used = 0;
  while (remaining.some(x => x > 0)) {
    rows.forEach((p, i) => { if (p.at === ticks.length) ready.push(i); });
    if (preempted !== null) { ready.push(preempted); preempted = null; }
    if (current === null && ready.length) {
      if (policy === 'SJF') ready.sort((a,b) => rows[a].bt - rows[b].bt || rows[a].at - rows[b].at || a-b);
      current = ready.shift();
      used = 0;
    }
    ticks.push(current === null ? 'IDLE' : rows[current].pid);
    if (current === null) continue;
    remaining[current]--;
    used++;
    if (!remaining[current]) current = null;
    else if (policy === 'RR' && used === quantum) { preempted = current; current = null; }
  }
  return ticks;
}

test('CPU: 200 seeded workloads × 3 policies match a one-tick scheduler', () => {
  const draw = generator(3104);
  for (let round=0; round<200; round++) {
    const rows = Object.freeze(Array.from({length: 1+draw(8)}, (_,i) =>
      Object.freeze({pid:'P'+i, at:draw(15), bt:1+draw(9)})));
    const q = 1+draw(8);
    for (const policy of ['FCFS','SJF','RR']) {
      const expected = cpuTicks(policy,rows,q), out = CPU.run(policy,rows,q), actual = [];
      for (const segment of out.gantt) {
        assert.equal(segment.start, actual.length);
        assert.ok(segment.end > segment.start);
        actual.push(...Array(segment.end - segment.start).fill(segment.pid));
      }
      assert.deepEqual(actual,expected,policy+' round '+round);
      assert.equal(out.results.length, rows.length);
      rows.forEach((p,i) => {
        assert.equal(actual.filter(x => x === p.pid).length,p.bt);
        assert.ok(actual.indexOf(p.pid) >= p.at);
        const ct = expected.lastIndexOf(p.pid)+1, tat = ct-p.at, wt = tat-p.bt;
        assert.deepEqual(out.results[i],{...p, ct,tat,wt});
        assert.ok(wt>=0 && tat>=0);
      });
      assert.equal(out.avgWt,out.results.reduce((s,p)=>s+p.wt,0)/rows.length);
      assert.equal(out.avgTat,out.results.reduce((s,p)=>s+p.tat,0)/rows.length);
    }
  }
});

// Enumerate every legal eviction on a miss. Memoize by offset and resident set.
function minimumFaults(refs, capacity) {
  const memo = new Map();
  function cost(i, residents) {
    if (i === refs.length) return 0;
    const key = i+'|'+residents.join(',');
    if (memo.has(key)) return memo.get(key);
    const page = refs[i];
    let result;
    if (residents.includes(page)) result = cost(i+1,residents);
    else if (residents.length < capacity) result = 1+cost(i+1,[...residents,page].sort());
    else result = 1+Math.min(...residents.map(victim => cost(i+1,[...residents.filter(v=>v!==victim),page].sort())));
    memo.set(key,result);
    return result;
  }
  return cost(0,[]);
}

test('paging: 200 seeded workloads × 3 policies, legal frame transitions and exhaustive OPT', () => {
  const draw = generator(3105);
  for (let round=0; round<200; round++) {
    const refs = Object.freeze(Array.from({length:1+draw(16)},()=>draw(7))), capacity=1+draw(5);
    const optimum = minimumFaults(refs,capacity);
    for (const policy of ['FIFO','LRU','OPT']) {
      const out = Pages.run(policy,refs,capacity), loadOrder = [];
      let previous = Array(capacity).fill(null), hits=0;
      assert.equal(out.steps.length,refs.length);
      out.steps.forEach((st,i) => {
        const page=refs[i], hit=previous.includes(page);
        assert.equal(st.page,page);assert.equal(st.hit,hit);
        const expected = previous.slice();
        if (hit) { hits++; assert.equal(st.loadedIn,-1); assert.equal(st.replaced,null); }
        else {
          let slot=previous.indexOf(null);
          if(slot<0) {
            if(policy==='FIFO') slot=previous.indexOf(loadOrder.shift());
            else {
              // Rank slots by history or future references, with lowest slot breaking a tie.
              const ranks=previous.map(v=>{
                if(policy==='LRU') return refs.slice(0,i).lastIndexOf(v);
                const next=refs.slice(i+1).indexOf(v);
                return next<0 ? -Infinity : -next;
              });
              slot=ranks.indexOf(Math.min(...ranks));
            }
          }
          if(policy==='FIFO') loadOrder.push(page);
          assert.equal(st.loadedIn,slot);assert.equal(st.replaced,previous[slot]);expected[slot]=page;
        }
        assert.deepEqual(st.frames,expected); previous=expected;
      });
      assert.equal(out.hits,hits);assert.equal(out.faults,refs.length-hits);
      assert.ok(Math.abs(out.hitRatio+out.faultRatio-1)<1e-12);
      assert.ok(out.faults>=optimum);
      if(policy==='OPT') assert.equal(out.faults,optimum);
    }
  }
});

// Move a physical head one track at a time. Record services and turns only.
function scanWalk(requests, head, max, direction) {
  const indices = new Set(requests.keys()), path=[head], order=[], turns=[];
  let delta=direction==='left'?-1:1;
  while(indices.size) {
    for(const i of indices) {
      if(requests[i]===head) { path.push(head); order.push(i); indices.delete(i); }
    }
    if(!indices.size) break;
    if(head+delta<0 || head+delta>max) {
      if(path.at(-1)!==head) path.push(head);
      turns.push({step:path.length-1,track:head});
      delta=-delta;
    }
    head+=delta;
  }
  return {path,order,turns};
}

test('disk: 200 seeded workloads × 4 runs, independent sweep and nearest-request checks', () => {
  const draw=generator(3106);
  for(let round=0; round<200; round++) {
    const max=1+draw(20), head=draw(max+1);
    const requests=Object.freeze(Array.from({length:1+draw(25)},()=>draw(max+1)));
    for(const [policy,dir] of [['FCFS'],['SSTF'],['SCAN','left'],['SCAN','right']]) {
      const out=Disk.run(policy,requests,head,max,dir);
      const pending=new Set(requests.keys()), order=[];
      let current=head, total=0;
      assert.equal(out.path[0],head);assert.equal(out.path.length,out.steps.length+1);
      out.steps.forEach((step,i)=>{
        assert.equal(step.from,current);assert.equal(step.to,out.path[i+1]);assert.ok(step.to>=0 && step.to<=max);
        if(step.kind==='request') {
          if(policy==='SSTF') {
            const indices=[...pending], distances=indices.map(j=>Math.abs(requests[j]-current));
            assert.equal(step.requestIndex,indices[distances.indexOf(Math.min(...distances))]);
          }
          assert.ok(pending.delete(step.requestIndex));assert.equal(step.to,requests[step.requestIndex]);
          order.push(step.requestIndex);
        } else assert.equal(step.requestIndex,null);
        assert.equal(step.distance,Math.abs(current-step.to));total+=step.distance;
        assert.equal(step.cumulative,total);current=step.to;
      });
      assert.equal(pending.size,0);assert.equal(out.totalMovement,total);assert.equal(out.serviced,requests.length);
      assert.equal(out.averageMovement,total/requests.length);assert.equal(out.finalHead,current);
      assert.deepEqual(out.serviceOrder,order.map(i=>requests[i]));
      if(policy==='FCFS') assert.deepEqual(order,[...requests.keys()]);
      if(policy==='SCAN') {
        const expected=scanWalk(requests,head,max,dir);
        assert.deepEqual(out.path,expected.path);assert.deepEqual(order,expected.order);assert.deepEqual(out.boundaryEvents,expected.turns);
      }
    }
  }
});

