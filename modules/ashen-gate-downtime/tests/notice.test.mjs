import test from 'node:test';
import assert from 'node:assert/strict';
import {createArrivalNotice} from '../scripts/notice.mjs';

test('F4 notice: the first request shows at once; more within five seconds become one notice; then it starts again', () => {
  let clock = 0;
  const shown = [], timers = [];
  const arrived = createArrivalNotice({notify: m => shown.push(m), now: () => clock, schedule: (fn, ms) => timers.push({fn, at: clock + ms})});
  const run = () => { const due = timers.filter(x => x.at <= clock); for (const x of due) { timers.splice(timers.indexOf(x), 1); x.fn(); } };
  arrived({actorName: '[TEST] Mira', activityName: 'Crafting'});
  assert.deepEqual(shown, ['[TEST] Mira asked to do Crafting.']);
  clock = 1000; arrived({actorName: '[TEST] Mira', activityName: 'Research'});
  clock = 2000; arrived({actorName: '[TEST] Bram', activityName: 'Working', pending: false});
  clock = 3000; arrived({actorName: '[TEST] Bram', activityName: 'Scribing'});
  assert.equal(shown.length, 1);
  clock = 5000; run();
  assert.deepEqual(shown.slice(1), ['3 new requests.']);
  clock = 7000; arrived({actorName: '[TEST] Pip', activityName: 'Working', pending: false});
  assert.equal(shown.length, 2, 'still inside the window that followed the batch');
  clock = 10000; run();
  assert.equal(shown.at(-1), '[TEST] Pip will do Working.');
  clock = 15000; run();
  clock = 30000; arrived({actorName: '[TEST] Mira', activityName: 'Crafting'});
  assert.equal(shown.at(-1), '[TEST] Mira asked to do Crafting.', 'a quiet table starts over with an immediate notice');
});
