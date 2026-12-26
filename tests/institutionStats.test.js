import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startInstitutionStatsPolling } from '../src/lib/institutionStats.js';

const eventTarget = () => {
  const handlers = new Map();
  return {
    addEventListener: (name, handler) => handlers.set(name, handler),
    removeEventListener: (name, handler) => { if (handlers.get(name) === handler) handlers.delete(name); },
    emit: (name) => handlers.get(name)?.(),
    has: (name) => handlers.has(name),
  };
};

const setup = (options = {}) => {
  const win = eventTarget();
  const doc = { ...eventTarget(), visibilityState: 'visible' };
  let timer;
  let cleared;
  win.setInterval = (callback, ms) => { timer = { callback, ms }; return timer; };
  win.clearInterval = (id) => { cleared = id; };
  const changes = [];
  const stop = startInstitutionStatsPolling({
    win, doc,
    users: options.users || { list: async ({ role }) => ({ totalCount: role === 'Student' ? 10 : 2 }) },
    stats: options.stats || { weeklyActiveStudents: async () => ({ activeStudentCount: 4 }) },
    onChange: (key, value) => changes.push([key, value]),
  });
  return { win, doc, changes, stop, tick: () => timer.callback(), interval: () => timer.ms, cleared: () => cleared, timer: () => timer };
};

const settle = () => new Promise((resolve) => setImmediate(resolve));
const byKey = (changes) => Object.fromEntries(changes);

test('fetches on mount, on each interval, and when the tab is focused or visible again', async () => {
  let students = 10;
  let weekly = 4;
  const calls = [];
  const polling = setup({
    users: { list: async (params) => { calls.push(params); return { totalCount: params.role === 'Student' ? students : 2 }; } },
    stats: { weeklyActiveStudents: async () => ({ activeStudentCount: weekly }) },
  });
  await settle();
  assert.equal(polling.interval(), 15000);
  assert.deepEqual(calls, [{ role: 'Student', page: 1, pageSize: 1 }, { role: 'Staff', page: 1, pageSize: 1 }]);
  assert.deepEqual(byKey(polling.changes), {
    students: { value: 10, error: '' }, staff: { value: 2, error: '' }, weeklyActive: { value: 4, error: '' },
  });

  students = 11;
  weekly = 0;
  await polling.tick();
  assert.deepEqual(byKey(polling.changes.slice(-3)), {
    students: { value: 11, error: '' }, staff: { value: 2, error: '' }, weeklyActive: { value: 0, error: '' },
  });
  polling.doc.visibilityState = 'hidden';
  await polling.tick();
  polling.win.emit('focus');
  polling.doc.emit('visibilitychange');
  await settle();
  assert.equal(calls.length, 4);
  polling.doc.visibilityState = 'visible';
  polling.doc.emit('visibilitychange');
  await settle();
  polling.win.emit('focus');
  await settle();
  assert.equal(calls.length, 8);
  polling.stop();
  assert.equal(polling.cleared(), polling.timer());
  assert.equal(polling.win.has('focus'), false);
  assert.equal(polling.doc.has('visibilitychange'), false);
  await polling.tick();
  assert.equal(calls.length, 8);
});

test('keeps last known values on failure, reports invalid responses, and recovers independently', async () => {
  let students = 10;
  let failStaff = false;
  let weekly = 4;
  const polling = setup({
    users: { list: async ({ role }) => {
      if (role === 'Staff' && failStaff) throw new Error('Staff unavailable');
      return { totalCount: role === 'Student' ? students : 2 };
    } },
    stats: { weeklyActiveStudents: async () => ({ activeStudentCount: weekly }) },
  });
  await settle();
  students = 0;
  failStaff = true;
  weekly = undefined;
  await polling.tick();
  assert.deepEqual(byKey(polling.changes.slice(-3)), {
    students: { value: 0, error: '' }, staff: { value: 2, error: 'Staff unavailable' }, weeklyActive: { value: 4, error: 'The server returned an invalid count.' },
  });
  failStaff = false;
  weekly = '8';
  await polling.tick();
  assert.deepEqual(byKey(polling.changes.slice(-3)), {
    students: { value: 0, error: '' }, staff: { value: 2, error: '' }, weeklyActive: { value: 8, error: '' },
  });
  polling.stop();
});

test('falls back to department totals when user totals are restricted and does not use them for server failures', async () => {
  let status = 403;
  let departmentCalls = 0;
  const polling = setup({
    users: { list: async () => { throw Object.assign(new Error('Unavailable'), { status }); } },
    stats: {
      registrationsByDepartment: async () => {
        departmentCalls++;
        return [{ studentRegistrations: 3, staffRegistrations: '2' }, { studentRegistrations: 4, staffRegistrations: 0 }];
      },
      weeklyActiveStudents: async () => ({ activeStudentCount: 0 }),
    },
  });
  await settle();
  assert.equal(departmentCalls, 1);
  assert.deepEqual(byKey(polling.changes), {
    weeklyActive: { value: 0, error: '' }, students: { value: 7, error: '' }, staff: { value: 2, error: '' },
  });
  status = 500;
  await polling.tick();
  assert.equal(departmentCalls, 1);
  assert.deepEqual(byKey(polling.changes.slice(-3)), {
    students: { value: 7, error: 'Unavailable' }, staff: { value: 2, error: 'Unavailable' }, weeklyActive: { value: 0, error: '' },
  });
  polling.stop();
});

test('does not overlap pending requests and ignores late responses after cleanup', async () => {
  const finish = [];
  let calls = 0;
  const polling = setup({
    users: { list: () => { calls++; return new Promise((resolve) => { finish.push(resolve); }); } },
  });
  await settle();
  const refresh = polling.tick();
  await settle();
  assert.equal(calls, 2);
  polling.stop();
  finish.forEach((resolve) => resolve({ totalCount: 99 }));
  await refresh;
  assert.equal(polling.changes.some(([key]) => key === 'students' || key === 'staff'), false);
});

test('an empty department list means zero while invalid or failed initial responses stay unavailable', async () => {
  let rows = [];
  const polling = setup({
    users: { list: async () => { throw Object.assign(new Error('Forbidden'), { status: 403 }); } },
    stats: {
      registrationsByDepartment: async () => rows,
      weeklyActiveStudents: async () => { throw new Error('Weekly unavailable'); },
    },
  });
  await settle();
  assert.deepEqual(byKey(polling.changes), {
    students: { value: 0, error: '' }, staff: { value: 0, error: '' }, weeklyActive: { value: null, error: 'Weekly unavailable' },
  });
  rows = [{ studentRegistrations: null, staffRegistrations: 1 }];
  await polling.tick();
  assert.deepEqual(byKey(polling.changes.slice(-3)), {
    students: { value: 0, error: 'The server returned an invalid count.' }, staff: { value: 0, error: 'The server returned an invalid count.' }, weeklyActive: { value: null, error: 'Weekly unavailable' },
  });
  polling.stop();
});
