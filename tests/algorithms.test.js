// Run with: node tests/algorithms.test.js
const assert = require('assert');
const S = require('../js/algorithms.js');
const P = [{ pid: 'P1', at: 0, bt: 5 }, { pid: 'P2', at: 2, bt: 3 }, { pid: 'P3', at: 8, bt: 2 }];
const ct = o => o.results.map(r => r.ct);
const segs = o => o.gantt.map(s => `${s.pid}:${s.start}-${s.end}`).join(' ');

let o = S.fcfs(P);
assert.deepStrictEqual(ct(o), [5, 8, 10]);
assert.strictEqual(segs(o), 'P1:0-5 P2:5-8 P3:8-10');
assert.deepStrictEqual(o.results.map(r => r.wt), [0, 3, 0]);

o = S.fcfs([{ pid: 'A', at: 3, bt: 2 }]);
assert.strictEqual(segs(o), 'IDLE:0-3 A:3-5');

o = S.sjf([{ pid: 'A', at: 0, bt: 6 }, { pid: 'B', at: 1, bt: 4 }, { pid: 'C', at: 2, bt: 1 }]);
assert.strictEqual(segs(o), 'A:0-6 C:6-7 B:7-11');

o = S.rr([{ pid: 'A', at: 0, bt: 5 }, { pid: 'B', at: 1, bt: 3 }, { pid: 'C', at: 2, bt: 1 }], 2);
assert.strictEqual(segs(o), 'A:0-2 B:2-4 C:4-5 A:5-7 B:7-8 A:8-9');
assert.deepStrictEqual(ct(o), [9, 8, 5]);
assert.ok(Math.abs(o.avgTat - 19 / 3) < 1e-9);

o = S.rr([{ pid: 'A', at: 0, bt: 1 }, { pid: 'B', at: 4, bt: 1 }], 3);
assert.strictEqual(segs(o), 'A:0-1 IDLE:1-4 B:4-5');
console.log('Legacy CPU assertions passed.');

const { test } = require('node:test');
const standard = [5, 3, 8, 6].map((bt, at) => ({pid: 'P' + (at + 1), at, bt}));
for (const [policy, timeline, completion, tat, wt, averages] of [
  ['FCFS','P1:0-5 P2:5-8 P3:8-16 P4:16-22',[5,8,16,22],[5,7,14,19],[0,4,6,13],[11.25,5.75]],
  ['SJF','P1:0-5 P2:5-8 P4:8-14 P3:14-22',[5,8,22,14],[5,7,20,11],[0,4,12,5],[10.75,5.25]],
  ['RR','P1:0-2 P2:2-4 P3:4-6 P1:6-8 P4:8-10 P2:10-11 P3:11-13 P1:13-14 P4:14-16 P3:16-18 P4:18-20 P3:20-22',
    [14,11,22,20],[14,10,20,17],[9,7,12,11],[15.25,9.75]]
]) {
  test(policy + ' independent standard timeline and metrics', () => {
    const out = S.run(policy, standard, 2);
    assert.strictEqual(segs(out), timeline);
    assert.deepStrictEqual(ct(out), completion);
    assert.deepStrictEqual(out.results.map(p=>p.tat),tat);
    assert.deepStrictEqual(out.results.map(p=>p.wt),wt);
    assert.deepStrictEqual([out.avgTat,out.avgWt],averages);
  });
}
test('all CPU APIs reject invalid workloads', () => {
  const p = {pid:'A',at:0,bt:1};
  for (const invalid of [null, [], [p,p], [null], Array(1), ...[
    {pid:'iDlE'}, {pid:''}, {at:-1}, {at:0.2}, {at:'0'}, {at:2**53},
    {bt:0}, {bt:-1}, {bt:2.5}, {bt:'x'}, {bt:Infinity}
  ].map(fields=>[{...p,...fields}])]) {
    for (const algorithm of [S.fcfs,S.sjf,S.rr]) assert.throws(()=>algorithm(invalid,2), RangeError);
  }
  for (const q of [undefined,NaN,0,-1,1.1,'2',Infinity]) assert.throws(()=>S.rr([p],q),RangeError);
  assert.throws(()=>S.run('unknown',[p]));
});
test('unsorted arrivals, equal bursts and idle intervals', () => {
  const rows = [{pid:'late',at:10,bt:1},{pid:'B',at:2,bt:2},{pid:'A',at:2,bt:2}];
  for (const algorithm of ['FCFS','SJF','RR']) {
    assert.strictEqual(segs(S.run(algorithm,rows,50)),'IDLE:0-2 B:2-4 A:4-6 IDLE:6-10 late:10-11');
  }
});
test('RR arrivals on a slice boundary precede requeue', () => {
  assert.strictEqual(segs(S.rr([{pid:'A',at:0,bt:5},{pid:'B',at:2,bt:1}],2)), 'A:0-2 B:2-3 A:3-6');
});
test('large RR burst jumps across uncontested slices and still admits later arrivals', () => {
  const burst=10**12;
  assert.strictEqual(segs(S.rr([{pid:'A',at:0,bt:burst},{pid:'B',at:burst-6,bt:1}],3)),
    'A:0-999999999996 B:999999999996-999999999997 A:999999999997-1000000000001');
  assert.strictEqual(ct(S.rr([{pid:'A',at:0,bt:Number.MAX_SAFE_INTEGER}],1))[0],Number.MAX_SAFE_INTEGER);
});
test('large sums preserve mean and unsafe completion is rejected', () => {
  const max=Number.MAX_SAFE_INTEGER;
  const rows=[{pid:'A',at:0,bt:max-4},...['B','C','D','E'].map(pid=>({pid,at:0,bt:1}))];
  assert.strictEqual(S.fcfs(rows).avgTat,max-2);
  for(const algorithm of ['FCFS','SJF','RR']) {
    assert.throws(()=>S.run(algorithm,[{pid:'A',at:max,bt:2}],1),/safe integer/);
  }
});
test('valid IDs are independent of JavaScript object property names', () => {
  const rows=['__proto__','constructor','toString'].map(pid=>({pid,at:0,bt:1}));
  for(const algorithm of ['FCFS','SJF','RR']) assert.deepStrictEqual(ct(S.run(algorithm,rows,1)),[1,2,3]);
});
test('explicit limit on actual Gantt intervals', () => {
  const rows=['A','B'].map(pid=>({pid,at:0,bt:5000}));
  assert.strictEqual(S.rr(rows,1).gantt.length,10000);
  assert.throws(()=>S.rr([...rows,{pid:'C',at:10000,bt:1}],1),/10,000/);
});
