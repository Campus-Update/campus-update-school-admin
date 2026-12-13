import { useState } from 'react';
import { FormModal, Modal } from './Modal.jsx';
import { AreaField, CheckField, SelectField, StatusField, TextField } from './Fields.jsx';
import { AUDIENCES, CATEGORIES, CONTENT_TYPES, PRIORITIES, ROLES } from '../data/metrics.js';
import { isEmail } from '../lib/format.js';
import { Icon } from './Icons.jsx';

const focusFirstError = () =>
  requestAnimationFrame(() => document.querySelector('.modal [aria-invalid="true"]')?.focus());

function useFormState(initial, validate, onValid) {
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState({});
  const set = (patch) => setV((s) => ({ ...s, ...patch }));
  const submit = (e) => {
    e.preventDefault();
    const errs = validate(v);
    setErrors(errs);
    if (Object.keys(errs).length) return focusFirstError();
    onValid(v);
  };
  return { v, set, errors, submit };
}

const scheduleError = (v) => (v.status === 'Scheduled' && !v.scheduledFor ? 'Choose when this should go live.' : undefined);
const clean = (errs) => Object.fromEntries(Object.entries(errs).filter(([, m]) => m));

/* ---------- News / announcements ---------- */
export function ContentModal({ item, onClose, onSave }) {
  const editing = !!item;
  const { v, set, errors, submit } = useFormState(
    item || { title: '', type: 'News', priority: 'Normal', source: 'FOCIT Comms', audience: AUDIENCES[0], status: 'Draft', scheduledFor: '', push: false },
    (s) => clean({
      title: s.title.trim().length < 3 ? 'Enter a title of at least 3 characters.' : undefined,
      source: !s.source.trim() ? 'Enter who is publishing this.' : undefined,
      scheduledFor: scheduleError(s),
    }),
    (s) => {
      const now = new Date().toISOString();
      const goingLive = s.status === 'Live' && !s.publishedAt;
      onSave({
        ...s,
        title: s.title.trim(),
        source: s.source.trim(),
        scheduledFor: s.status === 'Scheduled' ? s.scheduledFor : null,
        updatedAt: now,
        publishedAt: goingLive ? now : s.publishedAt ?? null,
        reach: s.reach ?? 0, open: s.open ?? 0, readSec: s.readSec ?? 0,
      });
    },
  );
  return (
    <FormModal title={editing ? 'Edit news item' : 'New news article'} onClose={onClose} onSubmit={submit} submitLabel={editing ? 'Save changes' : 'Create'}>
      <div className="grid2">
        <TextField label="Title" full value={v.title} onChange={(x) => set({ title: x })} error={errors.title} />
        <SelectField label="Type" value={v.type} options={CONTENT_TYPES} onChange={(x) => set({ type: x })} />
        <SelectField label="Priority" value={v.priority} options={PRIORITIES} onChange={(x) => set({ priority: x })} />
        <SelectField label="Audience" value={v.audience} options={AUDIENCES.includes(v.audience) ? AUDIENCES : [v.audience, ...AUDIENCES]} onChange={(x) => set({ audience: x })} />
        <TextField label="Published by" value={v.source} onChange={(x) => set({ source: x })} error={errors.source} />
        <StatusField status={v.status} scheduledFor={v.scheduledFor} onChange={set} error={errors.scheduledFor} />
        <CheckField label="Send a push notification" hint="Students get an alert when this goes live." checked={v.push} onChange={(x) => set({ push: x })} />
      </div>
    </FormModal>
  );
}

/* ---------- Events ---------- */
export function EventModal({ item, onClose, onSave }) {
  const editing = !!item;
  const { v, set, errors, submit } = useFormState(
    item || { title: '', when: '', venue: '', status: 'Draft', scheduledFor: '' },
    (s) => clean({
      title: s.title.trim().length < 3 ? 'Enter an event name of at least 3 characters.' : undefined,
      when: !s.when ? 'Choose the date and time of the event.' : undefined,
      venue: !s.venue.trim() ? 'Enter where the event will take place.' : undefined,
      scheduledFor: scheduleError(s),
    }),
    (s) => onSave({ ...s, title: s.title.trim(), venue: s.venue.trim(), type: 'Official', scheduledFor: s.status === 'Scheduled' ? s.scheduledFor : null, saved: s.saved ?? 0 }),
  );
  return (
    <FormModal title={editing ? 'Edit event' : 'New event'} onClose={onClose} onSubmit={submit} submitLabel={editing ? 'Save changes' : 'Create'}>
      <div className="grid2">
        <TextField label="Event name" full value={v.title} onChange={(x) => set({ title: x })} error={errors.title} />
        <TextField label="Date and time" type="datetime-local" value={v.when} onChange={(x) => set({ when: x })} error={errors.when} />
        <TextField label="Venue" value={v.venue} onChange={(x) => set({ venue: x })} error={errors.venue} />
        <StatusField status={v.status} scheduledFor={v.scheduledFor} onChange={set} error={errors.scheduledFor} />
      </div>
    </FormModal>
  );
}

/* ---------- Calendar ---------- */
export function CalendarModal({ item, onClose, onSave }) {
  const editing = !!item;
  const { v, set, errors, submit } = useFormState(
    item || { title: '', date: '', category: CATEGORIES[0], status: 'Draft', scheduledFor: '' },
    (s) => clean({
      title: s.title.trim().length < 3 ? 'Enter a title of at least 3 characters.' : undefined,
      date: !s.date ? 'Choose a date.' : undefined,
      scheduledFor: scheduleError(s),
    }),
    (s) => onSave({ ...s, title: s.title.trim(), scheduledFor: s.status === 'Scheduled' ? s.scheduledFor : null }),
  );
  return (
    <FormModal title={editing ? 'Edit schedule' : 'Add schedule'} onClose={onClose} onSubmit={submit} submitLabel={editing ? 'Save changes' : 'Add schedule'}>
      <div className="grid2">
        <TextField label="Title" full value={v.title} onChange={(x) => set({ title: x })} error={errors.title} />
        <TextField label="Date" type="date" value={v.date} onChange={(x) => set({ date: x })} error={errors.date} />
        <SelectField label="Category" value={v.category} options={CATEGORIES} onChange={(x) => set({ category: x })} />
        <StatusField status={v.status} scheduledFor={v.scheduledFor} onChange={set} error={errors.scheduledFor} />
      </div>
    </FormModal>
  );
}

/* ---------- Administrators ---------- */
const ADMIN_ROLES = [
  { label: 'College administrator', api: 'CollegeAdmin', scope: 'college' },
  { label: 'Faculty administrator', api: 'FacultyAdmin', scope: 'faculty' },
  { label: 'Department administrator', api: 'DepartmentAdmin', scope: 'department' },
];

// The invite endpoint still requires first and last name, so they are derived from the email
// instead of being asked for. Remove this once the API makes the name fields optional.
function namesFromEmail(email) {
  const local = String(email || '').split('@')[0].replace(/[^a-zA-Z0-9]+/g, ' ').trim();
  const words = local.split(/\s+/).filter(Boolean).map((w) => w.charAt(0).toUpperCase() + w.slice(1));
  return { firstName: words[0] || 'New', lastName: words.slice(1).join(' ') || 'Administrator' };
}

export function AdminModal({ item, existing, institutionName, audiences = [], colleges = [], onClose, onSave }) {
  const editing = !!item;
  const [firstName = '', ...lastNameParts] = (item?.name || '').split(/\s+/);
  const initialKind = (ADMIN_ROLES.find((r) => r.label === item?.role) || {}).scope || '';
  const initialOptions = initialKind === 'college'
    ? colleges
    : audiences.filter((o) => (initialKind === 'faculty'
      ? o.facultyId && !o.departmentId
      : o.departmentId && !o.programmeId));
  const initialScope = (initialOptions.find((o) => (item?.departmentId
    ? o.departmentId === item.departmentId
    : item?.facultyId ? o.facultyId === item.facultyId && !o.departmentId
      : item?.collegeId ? o.id === item.collegeId
        : false)) || {}).label || '';
  const { v, set, errors, submit } = useFormState(
    item ? {
      firstName,
      lastName: lastNameParts.join(' '),
      email: item.email,
      role: item.role,
      scope: initialScope,
      status: item.status,
      scopeKind: initialKind,
      scopeFaculty: item.facultyId || '',
      lastActive: item.lastActive,
    } : { firstName: '', lastName: '', email: '', role: '', scope: '', scopeFaculty: '', scopeKind: '', scopeName: '', status: 'Active', lastActive: null, password: '' },
    (s) => clean({
      email: !isEmail(s.email.trim())
        ? 'Enter a valid email address.'
        : existing.some((a) => a.id !== item?.id && a.email.toLowerCase() === s.email.trim().toLowerCase())
          ? 'An administrator with this email already exists.'
          : undefined,
      role: !s.role ? 'Select an administrator role.' : undefined,
      scope: (ADMIN_ROLES.find((r) => r.label === s.role) || {}).scope && !s.scope
        ? 'Choose the college, faculty, or department this administrator covers.' : undefined,
    }),
    (s) => {
      const kind = (ADMIN_ROLES.find((r) => r.label === s.role) || {}).scope || '';
      const options = kind === 'college'
        ? colleges
        : kind === 'faculty'
          ? audiences.filter((o) => o.facultyId && !o.departmentId)
          : audiences.filter((o) => o.departmentId && !o.programmeId);
      const picked = options.find((o) => o.label === s.scope) || {};
      return onSave({
        ...namesFromEmail(s.email),
        name: `${namesFromEmail(s.email).firstName} ${namesFromEmail(s.email).lastName}`,
        email: s.email.trim(),
        role: s.role,
        apiRole: (ADMIN_ROLES.find((r) => r.label === s.role) || {}).api || 'FacultyAdmin',
        collegeId: kind === 'college' ? (picked.id || null) : null,
        facultyId: kind === 'college' ? null : picked.facultyId || null,
        departmentId: kind === 'department' ? (picked.departmentId || null) : null,
        scopeName: s.scope || '',
        password: s.password,
        status: 'Active',
      });
    },
  );
  const scopeKind = (ADMIN_ROLES.find((r) => r.label === v.role) || {}).scope || '';
  const scopeOptions = scopeKind === 'college'
    ? colleges
    : scopeKind === 'faculty'
      ? audiences.filter((o) => o.facultyId && !o.departmentId).map((o) => ({ id: o.facultyId, label: o.label }))
      : audiences.filter((o) => o.departmentId && !o.programmeId).map((o) => ({ id: o.departmentId, facultyId: o.facultyId, label: o.label }));
  return (
    <FormModal title={editing ? 'Edit Administrator' : 'Send invite'} onClose={onClose} onSubmit={submit} submitLabel={editing ? 'Save Changes' : 'Send invite'} size={editing ? 'admin-edit' : 'admin'}>
      <p className="admin-modal-subtitle">
        {editing ? 'Update administrator details' : `They can publish only for ${institutionName}. The invitation link is emailed to them.`}
      </p>
      <div className="grid2 admin-form-grid">
        <TextField label="Email Address *" type="email" full value={v.email} placeholder="Enter email address" onChange={(x) => set({ email: x })} error={errors.email} autoComplete="off" />
        <SelectField label="Role *" full value={v.role} options={ADMIN_ROLES.map((r) => r.label)} placeholder="Select a role" onChange={(x) => set({ role: x, scope: '', scopeFaculty: '', scopeName: '' })} error={errors.role} />
        {scopeKind ? (
          <SelectField
            label={scopeKind === 'college' ? 'College *' : scopeKind === 'faculty' ? 'Faculty *' : 'Department *'}
            full
            value={v.scope}
            options={scopeOptions.map((o) => o.label)}
            placeholder={scopeKind === 'college' ? 'Select a college' : scopeKind === 'faculty' ? 'Select a faculty' : 'Select a department'}
            onChange={(x) => {
              const picked = scopeOptions.find((o) => o.label === x) || {};
              set({ scope: x, scopeFaculty: picked.facultyId || '', scopeName: x, scopeKind });
            }}
            error={errors.scope}
          />
        ) : null}
      </div>
    </FormModal>
  );
}

export function AdminSuccessModal({ item, onClose }) {
  const addedOn = new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(item.createdAt ? new Date(item.createdAt) : new Date());

  return (
    <Modal title="Invitation sent" onClose={onClose} size="admin-success" hideHeader>
      <div className="admin-success">
        <div className="admin-success-mark"><Icon n="check" s={44} w={2.5} /></div>
        <h2>Invitation sent</h2>
        <p className="admin-success-copy">
          We emailed an invitation link to {item.email}. They set their own password from that link and can then sign in to the school admin.
        </p>
        <dl className="admin-success-details">
          <div><dt>Name</dt><dd>{item.name}</dd></div>
          <div><dt>Email</dt><dd>{item.email}</dd></div>
          <div><dt>Role</dt><dd>{item.role.replace(/\b\w/g, (letter) => letter.toUpperCase())}</dd></div>
          <div><dt>Status</dt><dd className="admin-success-active">{item.status}</dd></div>
          <div><dt>Added on</dt><dd>{addedOn}</dd></div>
        </dl>
        <div className="admin-success-actions">
          <button type="button" className="btn btn-line" onClick={onClose}>Close</button>
          {item.email ? (
            <a
              className="btn btn-primary"
              href={`mailto:${item.email}?subject=${encodeURIComponent('You have been invited to Campus Update')}&body=${encodeURIComponent(`Hello,\n\nYou have been invited as ${item.role} for this institution on Campus Update. Open the invitation link we emailed you to set your password, then sign in with ${item.email}.`)}`}
            >
              Email them again
            </a>
          ) : null}
          <button type="button" className="btn btn-line" onClick={onClose}>Back to user management</button>
        </div>
      </div>
    </Modal>
  );
}

/* ---------- Emergency alert ---------- */
export function AlertModal({ onClose, onSave }) {
  const { v, set, errors, submit } = useFormState(
    { title: '', message: '' },
    (s) => clean({
      title: s.title.trim().length < 3 ? 'Enter a short alert title.' : undefined,
      message: s.message.trim().length < 10 ? 'Write what students need to do (at least 10 characters).' : undefined,
    }),
    (s) => onSave({ title: s.title.trim(), message: s.message.trim(), sentAt: new Date().toISOString() }),
  );
  return (
    <FormModal title="Broadcast emergency alert" onClose={onClose} onSubmit={submit} submitLabel="Broadcast alert">
      <p className="confirm-text" style={{ marginBottom: 14 }}>This sends a high-priority notification to every registered student and staff member.</p>
      <div className="grid2">
        <TextField label="Alert title" full value={v.title} onChange={(x) => set({ title: x })} error={errors.title} />
        <AreaField label="Message" value={v.message} onChange={(x) => set({ message: x })} error={errors.message} />
      </div>
    </FormModal>
  );
}
