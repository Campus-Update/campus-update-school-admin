export const INITIAL_INSTITUTION_STATS = {
  students: { value: null, error: '' },
  staff: { value: null, error: '' },
  weeklyActive: { value: null, error: '' },
};

const count = (value) => {
  if ((typeof value !== 'number' && (typeof value !== 'string' || !/^\d+$/.test(value))) || !Number.isSafeInteger(Number(value)) || Number(value) < 0) {
    throw new Error('The server returned an invalid count.');
  }
  return Number(value);
};

const departmentTotals = (rows) => {
  if (!Array.isArray(rows)) throw new Error('The server returned invalid registration totals.');
  return rows.reduce((totals, row) => ({
    students: totals.students + count(row.studentRegistrations),
    staff: totals.staff + count(row.staffRegistrations),
  }), { students: 0, staff: 0 });
};

export function startInstitutionStatsPolling({ users, stats, onChange, intervalMs = 15000, win = window, doc = document }) {
  let stopped = false;
  let departments = null;
  const pending = new Map();
  const values = {};

  const getDepartments = () => {
    if (!departments) {
      departments = stats.registrationsByDepartment().then(departmentTotals);
    }
    return departments;
  };

  const registered = (role, key) => users.list({ role, page: 1, pageSize: 1 })
    .then((result) => count(result?.totalCount))
    .catch((error) => {
      if ([403, 404, 405].includes(error.status)) return getDepartments().then((totals) => totals[key]);
      throw error;
    });

  const load = (key, request) => {
    if (pending.has(key)) return pending.get(key);
    const task = Promise.resolve().then(request).then(
      (value) => {
        if (stopped) return;
        values[key] = value;
        onChange(key, { value, error: '' });
      },
      (error) => {
        if (stopped) return;
        onChange(key, { value: values[key] ?? null, error: error.message || 'Could not refresh institution stats.' });
      },
    ).finally(() => pending.delete(key));
    pending.set(key, task);
    return task;
  };

  const refresh = () => {
    if (stopped || doc.visibilityState === 'hidden') return Promise.resolve();
    if (!pending.has('students') && !pending.has('staff')) departments = null;
    return Promise.all([
      load('students', () => registered('Student', 'students')),
      load('staff', () => registered('Staff', 'staff')),
      load('weeklyActive', () => stats.weeklyActiveStudents().then((result) => count(result?.activeStudentCount))),
    ]);
  };

  const interval = win.setInterval(refresh, intervalMs);
  win.addEventListener('focus', refresh);
  doc.addEventListener('visibilitychange', refresh);
  refresh();

  return () => {
    stopped = true;
    win.clearInterval(interval);
    win.removeEventListener('focus', refresh);
    doc.removeEventListener('visibilitychange', refresh);
  };
}
