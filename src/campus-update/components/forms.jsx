import { useState } from 'react';
import { FormModal, Modal } from './Modal.jsx';
import { Icon } from './Icons.jsx';
import { AreaField, CheckField, SelectField, StatusField, TextField } from './Fields.jsx';
import { AUDIENCES, CATEGORIES, CONTENT_TYPES, PRIORITIES } from '../data/metrics.js';
import { NO_PERMISSIONS, PERMISSIONS, allowedRoleOptions, defaultPermissions, findRole } from '../lib/roles.js';
import { isEmail } from '../lib/format.js';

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
function PermissionSwitch({ on, label, onChange }) {
  return <button type="button" className={'sw' + (on ? ' on' : '')} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />;
}

export function AdminModal({ item, existing, institutionName, academic, me, onClose, onSave }) {
  const editing = !!item;
  const [busy, setBusy] = useState(false);
  const none = { faculties: [], departments: [], programmes: [], levels: [] };
  const idx = academic || none;
  const { v, set, errors, submit } = useFormState(
    item ? {
      firstName: item.firstName || item.name,
      lastName: item.lastName || '',
      email: item.email,
      password: '',
      roleValue: item.roleValue,
      facultyId: item.facultyId || '',
      departmentId: item.departmentId || '',
      programmeId: item.programmeId || '',
      academicLevelId: item.academicLevelId || '',
      permissions: { ...item.permissions },
    } : {
      firstName: '', lastName: '', email: '', password: '', roleValue: '',
      facultyId: '', departmentId: '', programmeId: '', academicLevelId: '',
      permissions: { ...NO_PERMISSIONS },
    },
    (s) => {
      const level = findRole(s.roleValue)?.level;
      return clean({
        firstName: !editing && s.firstName.trim().length < 1 ? 'Enter the administrator’s first name.' : undefined,
        lastName: !editing && s.lastName.trim().length < 1 ? 'Enter the administrator’s last name.' : undefined,
        email: editing ? undefined : !isEmail(s.email.trim())
          ? 'Enter a valid email address.'
          : existing.some((a) => a.id !== item?.id && a.email.toLowerCase() === s.email.trim().toLowerCase())
            ? 'An administrator with this email already exists.'
            : undefined,
        password: !editing && s.password.length < 12 ? 'Use at least 12 characters.' : undefined,
        roleValue: !s.roleValue ? 'Select an administrator role.' : undefined,
        facultyId: level && level !== 'school' && !s.facultyId ? 'Select a faculty.' : undefined,
        departmentId: (level === 'department' || level === 'level') && !s.departmentId ? 'Select a department.' : undefined,
        programmeId: level === 'level' && !s.programmeId ? 'Select a programme.' : undefined,
        academicLevelId: level === 'level' && !s.academicLevelId ? 'Select a level.' : undefined,
      });
    },
    async (s) => {
      if (busy) return;
      setBusy(true);
      try {
        await onSave({
          firstName: s.firstName.trim(),
          lastName: s.lastName.trim(),
          email: s.email.trim(),
          password: s.password,
          roleValue: s.roleValue,
          facultyId: s.facultyId,
          departmentId: s.departmentId,
          programmeId: s.programmeId,
          academicLevelId: s.academicLevelId,
          permissions: s.permissions,
        });
      } finally {
        setBusy(false);
      }
    },
  );

  const level = findRole(v.roleValue)?.level;
  const chooseRole = (roleValue) => set({
    roleValue, facultyId: me?.facultyId || '', departmentId: me?.departmentId || '', programmeId: '', academicLevelId: '',
    permissions: roleValue ? defaultPermissions(roleValue) : { ...NO_PERMISSIONS },
  });
  const opts = (list) => list.map((x) => ({ value: x.id, label: x.name }));

  return (
    <FormModal title={editing ? 'Edit Administrator' : 'Add administrator'} onClose={onClose} onSubmit={submit} submitLabel={busy ? 'Saving…' : editing ? 'Save Changes' : 'Add administrator'} size="admin-edit">
      <p className="admin-modal-subtitle">
        {editing ? 'Change the role, area and permissions for this administrator.' : `They can publish only for ${institutionName}, inside the area you choose.`}
      </p>
      <div className="grid2 admin-form-grid">
        <TextField label="First name *" value={v.firstName} placeholder="e.g. Aisha" autoComplete="given-name" disabled={editing} onChange={(x) => set({ firstName: x })} error={errors.firstName} />
        <TextField label="Last name *" value={v.lastName} placeholder="e.g. Bello" autoComplete="family-name" disabled={editing} onChange={(x) => set({ lastName: x })} error={errors.lastName} />
        <TextField label="Email Address *" type="email" full value={v.email} placeholder="Enter email address" disabled={editing} onChange={(x) => set({ email: x })} error={errors.email} autoComplete="off" />
        {!editing && (
          <TextField label="Temporary password *" type="password" full value={v.password} placeholder="At least 12 characters" onChange={(x) => set({ password: x })} error={errors.password} autoComplete="new-password" hint="Share this with them securely. They can change it after signing in." />
        )}
        <SelectField label="Role *" full value={v.roleValue} options={allowedRoleOptions(me)} placeholder="Select a role" onChange={chooseRole} error={errors.roleValue} />
        {level && <p className="role-blurb full">{findRole(v.roleValue).blurb}</p>}
        {level && level !== 'school' && (
          <SelectField label="Faculty *" full value={v.facultyId} options={opts(idx.faculties.filter((f) => !me?.facultyId || f.id === me.facultyId))} placeholder="Select a faculty"
            onChange={(x) => set({ facultyId: x, departmentId: '', programmeId: '', academicLevelId: '' })} error={errors.facultyId} />
        )}
        {(level === 'department' || level === 'level') && (
          <SelectField label="Department *" full value={v.departmentId} options={opts(idx.departments.filter((d) => d.facultyId === v.facultyId && (!me?.departmentId || d.id === me.departmentId)))} placeholder="Select a department" disabled={!v.facultyId}
            onChange={(x) => set({ departmentId: x, programmeId: '', academicLevelId: '' })} error={errors.departmentId} />
        )}
        {level === 'level' && (
          <>
            <SelectField label="Programme *" value={v.programmeId} options={opts(idx.programmes.filter((p) => p.departmentId === v.departmentId))} placeholder="Select a programme" disabled={!v.departmentId}
              onChange={(x) => set({ programmeId: x, academicLevelId: '' })} error={errors.programmeId} />
            <SelectField label="Level *" value={v.academicLevelId} options={opts(idx.levels.filter((l) => l.programmeId === v.programmeId))} placeholder="Select a level" disabled={!v.programmeId}
              onChange={(x) => set({ academicLevelId: x })} error={errors.academicLevelId} />
          </>
        )}
        {level && (
          <div className="fld full perm-box">
            <p className="perm-title">What can they do?</p>
            <p className="hint">These start from the role’s usual settings. Change any switch. Everything applies only inside their area.</p>
            <div className="perm-list">
              {PERMISSIONS.map((p) => (
                <div className="perm-row" key={p.key}>
                  <div><b>{p.label}</b><small>{p.hint}</small></div>
                  <PermissionSwitch on={!!v.permissions[p.key]} label={p.label} onChange={(on) => set({ permissions: { ...v.permissions, [p.key]: on } })} />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </FormModal>
  );
}

function inviteMessage(item, institutionName) {
  const url = `${window.location.origin}/`;
  const subject = `You have been invited to Campus Update (${institutionName})`;
  const body = [
    `Hello ${item.firstName || item.name},`,
    '',
    `You have been added as ${item.role} for ${institutionName} on Campus Update.`,
    '',
    `Sign in here: ${url}`,
    `Email: ${item.email}`,
    `Temporary password: ${item.tempPassword}`,
    '',
    'For your security, please choose your own password as soon as you sign in. Do not share this password with anyone.',
  ].join('\n');
  return { subject, body };
}

export function AdminSuccessModal({ item, institutionName, onClose }) {
  const [copied, setCopied] = useState(false);
  const invite = item.tempPassword ? inviteMessage(item, institutionName) : null;
  const mailto = invite ? `mailto:${encodeURIComponent(item.email)}?subject=${encodeURIComponent(invite.subject)}&body=${encodeURIComponent(invite.body)}` : '';
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${invite.subject}\n\n${invite.body}`);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  const created = new Date(item.createdAt || Date.now());
  const addedOn = new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(Number.isNaN(created.getTime()) ? new Date() : created);

  return (
    <Modal title="Administrator Added Successfully" onClose={onClose} size="admin-success" hideHeader>
      <div className="admin-success">
        <div className="admin-success-mark"><Icon n="check" s={44} w={2.5} /></div>
        <h2>Administrator Added Successfully</h2>
        <p className="admin-success-copy">
          {item.name} has been added. Send them the invitation below so they can sign in with the temporary password and then choose their own.
        </p>
        {invite && (
          <div className="invite-box">
            <p className="invite-title">Send the invitation</p>
            <p className="invite-text">It has the sign-in link, their email and the temporary password.</p>
            <div className="invite-actions">
              <a className="btn btn-primary" href={mailto} style={{ textDecoration: 'none' }}>Send by email</a>
              <button type="button" className="btn btn-line" onClick={copy}>{copied ? 'Copied' : 'Copy message'}</button>
            </div>
          </div>
        )}
        <dl className="admin-success-details">
          <div><dt>Name</dt><dd>{item.name}</dd></div>
          <div><dt>Email</dt><dd>{item.email}</dd></div>
          <div><dt>Role</dt><dd>{item.role}</dd></div>
          <div><dt>Area</dt><dd>{item.scope}</dd></div>
          <div><dt>Status</dt><dd className="admin-success-active">{item.status}</dd></div>
          <div><dt>Added on</dt><dd>{addedOn}</dd></div>
        </dl>
        <div className="admin-success-actions">
          <button type="button" className="btn btn-line" onClick={onClose}>Close</button>
          <button type="button" className="btn btn-primary" onClick={onClose}>Back to user management</button>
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
