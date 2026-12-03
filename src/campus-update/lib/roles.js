// Roles, scopes and permission switches for school administrators.
// The API role names below are our best match for the backend's role names.
// If the backend uses different names, change `value` here and nowhere else.

export const ROLE_DEFS = [
  { value: 'LeadSchoolAdmin', label: 'Lead School Admin', level: 'school', blurb: 'The whole school. Adds sub-admins and controls what they can do.' },
  { value: 'FacultyAdmin', label: 'Faculty Admin', level: 'faculty', blurb: 'One faculty, including its departments and levels.' },
  { value: 'DepartmentAdmin', label: 'Department Admin', level: 'department', blurb: 'One department only.' },
  { value: 'CourseRep', label: 'Course Rep', level: 'level', blurb: 'One course level, e.g. Computer Science 200L.' },
];

export const ROLE_OPTIONS = ROLE_DEFS.map((r) => ({ value: r.value, label: r.label }));

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z]/g, '');

// Older names that should still show as the right new role.
const ALIASES = {
  schooladmin: 'LeadSchoolAdmin',
  institutionadmin: 'LeadSchoolAdmin',
  institutionadministrator: 'LeadSchoolAdmin',
  facultyadministrator: 'FacultyAdmin',
  departmentadministrator: 'DepartmentAdmin',
  coursereprensentative: 'CourseRep',
  courserepresentative: 'CourseRep',
  courselevel: 'CourseRep',
};
const PLATFORM = { superadmin: 'Platform administrator', staff: 'Staff' };

export function findRole(raw) {
  const n = norm(raw);
  if (!n) return null;
  const direct = ROLE_DEFS.find((r) => norm(r.value) === n || norm(r.label) === n);
  if (direct) return direct;
  const alias = ALIASES[n];
  return alias ? ROLE_DEFS.find((r) => r.value === alias) : null;
}

// Who is logged in: role, area and permissions. Permissions come from the server when it
// provides them; otherwise they start from the role's usual settings.
export function meFromProfile(p) {
  const def = findRole(p?.role);
  const roleValue = def?.value || null;
  return {
    roleValue,
    level: def?.level || null,
    facultyId: p?.facultyId || null,
    departmentId: p?.departmentId || null,
    programmeId: p?.programmeId || null,
    academicLevelId: p?.academicLevelId || null,
    permissions: p?.permissions ? permissionsFromApi(p.permissions, roleValue) : defaultPermissions(roleValue || 'CourseRep'),
  };
}

// Roles this person may hand out: the Lead School Admin any role, others only roles below their own.
export function allowedRoleOptions(me) {
  const mine = ROLE_DEFS.findIndex((r) => r.value === me?.roleValue);
  if (mine <= 0) return ROLE_OPTIONS;
  return ROLE_OPTIONS.filter((_, i) => i > mine);
}

// Keeps only the audiences this person may post to.
export function scopeAudienceOptions(options, me) {
  const level = me?.level;
  if (!level) return [];
  const wide = level === 'school' || !!me.permissions?.canPublishInstitutionWide;
  return options.filter((o) => {
    if (!o.facultyId) return wide; // "Entire institution"
    if (level === 'school') return true;
    if (level === 'faculty') return o.facultyId === me.facultyId;
    if (level === 'department') return !!o.departmentId && o.departmentId === me.departmentId;
    return !!o.academicLevelId && o.academicLevelId === me.academicLevelId && o.programmeId === me.programmeId;
  });
}

export const roleLabel = (raw) => findRole(raw)?.label || PLATFORM[norm(raw)] || (raw == null ? '' : String(raw));

/* ---------- Permission switches (match the API's permissions object) ---------- */
export const PERMISSIONS = [
  { key: 'canCreate', label: 'Create', hint: 'Write new news, events and announcements.' },
  { key: 'canEdit', label: 'Edit', hint: 'Change posts in their area.' },
  { key: 'canPublish', label: 'Publish without approval', hint: 'Posts in their area go live straight away.' },
  { key: 'canApprove', label: 'Approve', hint: 'Review and approve posts from others in their area.' },
  { key: 'canManage', label: 'Manage administrators', hint: 'Add and manage the administrators below them.' },
  { key: 'canPublishInstitutionWide', label: 'Institution-wide announcements', hint: 'Post to the whole school.' },
  { key: 'canPublishUrgent', label: 'Urgent notices', hint: 'Send notices marked Urgent.' },
  { key: 'canBroadcastEmergency', label: 'Emergency alerts', hint: 'Broadcast emergency alerts.' },
];

const make = (on) => Object.fromEntries(PERMISSIONS.map((p) => [p.key, on.includes(p.key)]));
export const NO_PERMISSIONS = make([]);
const ALL = PERMISSIONS.map((p) => p.key);
const SUB = ['canCreate', 'canEdit', 'canPublish', 'canApprove', 'canManage'];

// Starting points only. The Lead School Admin can change any switch.
export const DEFAULT_PERMISSIONS = {
  LeadSchoolAdmin: make(ALL),
  FacultyAdmin: make(SUB),
  DepartmentAdmin: make(SUB),
  CourseRep: make(['canCreate', 'canEdit']),
};
export const defaultPermissions = (roleValue) => ({ ...(DEFAULT_PERMISSIONS[roleValue] || NO_PERMISSIONS) });

export function permissionsFromApi(p, roleValue) {
  if (!p || typeof p !== 'object') return defaultPermissions(roleValue);
  return Object.fromEntries(PERMISSIONS.map((x) => [x.key, !!p[x.key]]));
}

export const permissionSummary = (p) => {
  const on = PERMISSIONS.filter((x) => p && p[x.key]).map((x) => x.label);
  return on.length ? on.join(', ') : 'None';
};

/* ---------- Faculties, departments, programmes, levels ---------- */
// Built from GET /departments (faculty > department > programme > level).
export function buildAcademicIndex(depts) {
  const faculties = [];
  const departments = [];
  const programmes = [];
  const levels = [];
  (Array.isArray(depts) ? depts : []).forEach((d) => {
    if (d.facultyId && !faculties.some((f) => f.id === d.facultyId)) {
      faculties.push({ id: d.facultyId, name: d.facultyName || 'Faculty' });
    }
    departments.push({ id: d.id, name: d.name, facultyId: d.facultyId });
    (d.programmes || []).forEach((pr) => {
      programmes.push({ id: pr.id, name: pr.name, departmentId: d.id });
      (pr.levels || []).forEach((l) => levels.push({ id: l.id, name: l.name, programmeId: pr.id }));
    });
  });
  return { faculties, departments, programmes, levels };
}

// A readable description of what an administrator is responsible for.
export function scopeLabel(a, idx) {
  const role = findRole(a.roleValue ?? a.role);
  if (!role) return '—';
  if (role.level === 'school') return 'Whole school';
  const faculty = idx.faculties.find((f) => f.id === a.facultyId)?.name || a.facultyName;
  const dept = idx.departments.find((d) => d.id === a.departmentId)?.name || a.departmentName;
  const prog = idx.programmes.find((p) => p.id === a.programmeId)?.name || a.programmeName;
  const level = idx.levels.find((l) => l.id === a.academicLevelId)?.name || a.academicLevelName;
  if (role.level === 'faculty') return faculty || '—';
  if (role.level === 'department') return dept || '—';
  return prog && level ? `${prog} · ${level}` : prog || level || '—';
}

// Which scope ids to send to the API for a given role.
export function scopeBody(a) {
  const level = findRole(a.roleValue)?.level;
  const has = (...ls) => ls.includes(level);
  return {
    facultyId: has('faculty', 'department', 'level') ? a.facultyId || null : null,
    departmentId: has('department', 'level') ? a.departmentId || null : null,
    programmeId: has('level') ? a.programmeId || null : null,
    academicLevelId: has('level') ? a.academicLevelId || null : null,
  };
}
