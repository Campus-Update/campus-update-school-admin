import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from '../components/Icons.jsx';
import DataTable from '../components/DataTable.jsx';
import RowMenu from '../components/RowMenu.jsx';
import EmptyState from '../components/EmptyState.jsx';
import ItemDetailsDialog from '../components/ItemDetailsDialog.jsx';
import { StatusPill } from '../components/Pills.jsx';
import { ConfirmDialog, Modal } from '../components/Modal.jsx';
import { useData } from '../context/DataContext.jsx';
import { CATEGORIES } from '../data/metrics.js';
import { fmtShort, toDate } from '../lib/format.js';

function CategoryDropdown({ value, onChange }) {
  const id = useId();
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const optionRefs = useRef([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('mousedown', closeOnOutsideClick);
    return () => document.removeEventListener('mousedown', closeOnOutsideClick);
  }, [open]);

  const focusOption = (index) => optionRefs.current[index]?.focus();
  const handleTriggerKeyDown = (event) => {
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      requestAnimationFrame(() => focusOption(event.key === 'ArrowDown' ? 0 : CATEGORIES.length - 1));
    }
  };
  const handleOptionKeyDown = (event, index) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      focusOption((index + (event.key === 'ArrowDown' ? 1 : -1) + CATEGORIES.length) % CATEGORIES.length);
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      focusOption(event.key === 'Home' ? 0 : CATEGORIES.length - 1);
    }
  };

  return (
    <div
      className="schedule-field schedule-select-field"
      ref={rootRef}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <span>Category</span>
      <button
        ref={triggerRef}
        id={`${id}-trigger`}
        type="button"
        className="schedule-select-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-options`}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={handleTriggerKeyDown}
      >
        <span>{value === 'Public Holiday' ? 'Public holiday' : value}</span>
        <Icon n="down" s={16} />
      </button>
      {open && (
        <div id={`${id}-options`} className="schedule-select-menu" role="listbox" aria-label="Category">
          {CATEGORIES.map((category, index) => (
            <button
              key={category}
              ref={(element) => { optionRefs.current[index] = element; }}
              type="button"
              role="option"
              aria-selected={value === category}
              className="schedule-select-option"
              onClick={() => {
                onChange(category);
                setOpen(false);
                triggerRef.current?.focus();
              }}
              onKeyDown={(event) => handleOptionKeyDown(event, index)}
            >
              {category === 'Public Holiday' ? 'Public holiday' : category}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ScheduleEditor({ item, onBack, onSave }) {
  const { saveError, setSaveError } = useData();
  useEffect(() => { setSaveError(''); }, []);
  const editing = !!item;
  const [schedule, setSchedule] = useState({
    title: item?.title || '',
    date: item?.date || '',
    category: item?.category || 'Academic Session',
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    const action = event.nativeEvent.submitter?.value;
    if (schedule.title.trim().length < 3) {
      setError('Enter a schedule headline of at least 3 characters.');
      return;
    }
    if (!schedule.date) {
      setError('Choose the schedule date.');
      return;
    }
    setError('');
    setSaveError('');
    setSaving(true);
    const saved = await onSave({
      ...item,
      ...schedule,
      title: schedule.title.trim(),
      status: action === 'publish' ? 'Live' : editing ? item.status : 'Draft',
    });
    setSaving(false);
    if (saved !== false) onBack();
  };

  return (
    <form className="schedule-editor" onSubmit={submit} noValidate>
      <button type="button" className="schedule-back" onClick={onBack}><Icon n="left" s={16} w={1.8} /> Back to Calendar</button>
      <h2>{editing ? 'Edit Schedule' : 'Post New Schedule'}</h2>
      <div className="schedule-fields">
        <label className="schedule-field schedule-field-full">
          <span>Schedule Headline</span>
          <input
            autoFocus
            value={schedule.title}
            onChange={(event) => setSchedule((current) => ({ ...current, title: event.target.value }))}
            placeholder="Enter compelling headline..."
            aria-invalid={!!error && schedule.title.trim().length < 3}
          />
        </label>
        <label className="schedule-field">
          <span>Date</span>
          <div className="schedule-input-wrap">
            <input type="date" value={schedule.date} onChange={(event) => setSchedule((current) => ({ ...current, date: event.target.value }))} aria-invalid={!!error && !schedule.date} />
            <Icon n="calendar" s={16} w={1.7} c="#6b7280" />
          </div>
        </label>

        <CategoryDropdown
          value={schedule.category}
          onChange={(category) => setSchedule((current) => ({ ...current, category }))}
        />
      </div>

      {error && <p className="schedule-error" role="alert">{error}</p>}
      {saveError && <p className="schedule-error" role="alert">{saveError}</p>}
      <div className="schedule-actions">
        <button type="submit" name="action" value="draft" className="btn btn-line" disabled={saving}>{editing ? 'Save Changes' : 'Save Draft'} <Icon n="save" s={15} /></button>
        <button type="submit" name="action" value="publish" className="btn btn-primary" disabled={saving}>{saving ? 'Publishing...' : editing ? 'Save & Publish' : 'Publish now'} <Icon n="send" s={16} /></button>
      </div>
    </form>
  );
}


export default function Calendar() {
  const { calendar, institution, profile, toast } = useData();
  const canManage = ['LeadSchoolAdmin', 'SuperAdmin'].includes(profile.adminRole);
  const canPublish = canManage || !!profile.permissions?.canPublish;
  const [del, setDel] = useState(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [rejecting, setRejecting] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const pending = calendar.rows.filter((r) => r.apiStatus === 'PendingApproval');
  const rows = [...calendar.rows].sort((a, b) => toDate(a.date) - toDate(b.date));

  const columns = [
    { key: 'date', label: 'Date', sort: true, sortValue: (r) => toDate(r.date).getTime(), render: (r) => fmtShort(r.date) },
    { key: 'title', label: 'Title', sort: true, render: (r) => <strong>{r.title}</strong> },
    { key: 'category', label: 'Category', sort: true, render: (r) => <span className="pill cat">{r.category}</span> },
    { key: 'status', label: 'Status', sort: true, render: (r) => <StatusPill status={r.status} /> },
    {
      key: 'action', label: 'Action',
      render: (r) => (
        <RowMenu label={r.title} items={[
          { label: 'View Details', icon: 'eye', dividerAfter: true, run: () => setViewing(r) },
          ...(r.status === 'Draft' ? [
            { label: 'Edit', icon: 'edit', run: () => setEditing(r) },
            { label: 'Publish now', icon: 'send', run: () => calendar.publish(r.id) },
            ...(canManage ? [{ label: 'Delete', icon: 'trash', run: () => setDel(r) }] : []),
          ] : []),
          ...(r.status === 'Live' && canManage ? [
            { label: 'Unpublish', icon: 'edit', run: () => calendar.unpublish(r.id) },
            { label: 'Delete', icon: 'trash', run: () => setDel(r) },
          ] : []),
        ]} />
      ),
    },
  ];

  const add = canPublish ? <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}><Icon n="plus" s={20} w={1.5} />Add schedule</button> : null;

  if (creating || editing) {
    return (
      <ScheduleEditor
        item={editing}
        onBack={() => { setCreating(false); setEditing(null); }}
        onSave={async (data) => {
          const saved = editing
            ? await calendar.update(editing.id, data)
            : await calendar.add(data);
          if (saved !== false) toast(data.status === 'Live' ? 'Published' : editing ? 'Changes saved' : 'Draft saved');
          return saved;
        }}
      />
    );
  }

  return (
    <div>
      <div className="toolbar">
        <div className="note"><span><b>Calendar dates are institutional.</b> Only administrators at {institution.name} can add or change these. Students can read them but never edit.</span></div>
        {calendar.error && <div className="note"><span><b>Could not load calendars from the staging API.</b> Refresh the page or try again shortly.</span></div>}
        {add}
      </div>
      {pending.length > 0 && (
        <section className="card" aria-label="Legacy pending calendars" style={{ marginBottom: 18 }}>
          <div className="toolbar" style={{ marginBottom: 0 }}>
            <div>
              <b>Legacy pending calendars</b>
              <div style={{ color: '#6B7280', fontSize: 13 }}>{pending.length} calendar(s) were submitted before direct publishing. Publish now or reject with a reason.</div>
            </div>
          </div>
          {pending.map((c) => (
            <div key={c.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', padding: '12px 0', borderTop: '1px solid #E5E7EB' }}>
              <div>
                <b>{c.title}</b>
                <div style={{ color: '#6B7280', fontSize: 13 }}>{c.category} · submitted for review</div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                {canManage && <button type="button" className="btn btn-line" onClick={() => { setRejecting(c); setRejectReason(''); }}>Reject</button>}
                {canPublish && <button type="button" className="btn btn-primary" onClick={() => calendar.publish(c.id)}>Publish</button>}
              </div>
            </div>
          ))}
        </section>
      )}
      <DataTable caption="Academic calendar" columns={columns} rows={rows} empty={<EmptyState title="No dates yet" text="Add the first date for this academic session." action={add} />} />
      {del && <ConfirmDialog title="Delete this draft?" text={`“${del.title}” will be permanently removed.`} confirmLabel="Delete" danger onConfirm={async () => { if (await calendar.remove(del.id)) toast('Draft deleted'); setDel(null); }} onClose={() => setDel(null)} />}
      {rejecting && (
        <Modal title="Send this calendar back?" onClose={() => setRejecting(null)} size="sm">
          <div className="modal-b">
            <p className="confirm-text">Tell the administrator what needs changing. The reason is required.</p>
            <textarea
              className="input"
              rows={3}
              value={rejectReason}
              placeholder="e.g. The session dates are wrong."
              onChange={(e) => setRejectReason(e.target.value)}
            />
          </div>
          <div className="modal-f">
            <button type="button" className="btn btn-line" onClick={() => setRejecting(null)}>Cancel</button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={async () => {
                const ok = await calendar.reject(rejecting.id, rejectReason);
                if (ok) setRejecting(null);
              }}
            >Reject calendar</button>
          </div>
        </Modal>
      )}
      {viewing && <ItemDetailsDialog item={viewing} fields={[
        { label: 'Date', value: viewing.date ? new Intl.DateTimeFormat(undefined, { month: 'numeric', day: 'numeric', year: 'numeric' }).format(toDate(viewing.date)) : '—' },
        { label: 'Status', value: viewing.status },
        { label: 'Category', value: viewing.category },
      ]} placeholderIcon="calendar" onClose={() => setViewing(null)} />}
    </div>
  );
}
