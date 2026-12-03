import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from '../components/Icons.jsx';
import DataTable from '../components/DataTable.jsx';
import RowMenu from '../components/RowMenu.jsx';
import EmptyState from '../components/EmptyState.jsx';
import ItemDetailsDialog from '../components/ItemDetailsDialog.jsx';
import { StatusPill } from '../components/Pills.jsx';
import { ConfirmDialog } from '../components/Modal.jsx';
import { useData } from '../context/DataContext.jsx';
import Dropdown from '../components/Dropdown.jsx';
import { CATEGORIES } from '../data/metrics.js';
import { fmtShort, toDate } from '../lib/format.js';

const CATEGORY_OPTIONS = CATEGORIES.map((c) => ({ value: c, label: c === 'Public Holiday' ? 'Public holiday' : c }));

function CategoryDropdown({ value, onChange }) {
  return (
    <div className="schedule-field">
      <span>Category</span>
      <Dropdown value={value} options={CATEGORY_OPTIONS} onChange={onChange} ariaLabel="Category" />
    </div>
  );
}

function ScheduleEditor({ item, onBack, onSave }) {
  const editing = !!item;
  const [schedule, setSchedule] = useState({
    title: item?.title || '',
    date: item?.date || '',
    category: item?.category || 'Academic Session',
  });
  const { can } = useData();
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
    setSaving(true);
    const saved = await onSave({
      ...item,
      ...schedule,
      title: schedule.title.trim(),
      status: action === 'approval' ? 'Live' : editing ? item.status : 'Draft',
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
      <div className="schedule-actions">
        <button type="submit" name="action" value="draft" className="btn btn-line" disabled={saving}>{editing ? 'Save Changes' : 'Save Draft'} <Icon n="save" s={15} /></button>
        <button type="submit" name="action" value="approval" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : can('canPublish') ? (editing ? 'Save & Publish' : 'Publish') : editing ? 'Save & Submit for Review' : 'Submit for Approval'} <Icon n="send" s={16} /></button>
      </div>
    </form>
  );
}


export default function Calendar() {
  const { calendar, institution, toast, can } = useData();
  // Calendar dates are for the whole school, so only people allowed to post school-wide can change them.
  const canEdit = can('canPublishInstitutionWide');
  const [del, setDel] = useState(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);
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
          ...(canEdit && r.status === 'Pending' && can('canApprove') ? [{ label: 'Approve & publish', icon: 'send', run: () => calendar.approve(r.id) }] : []),
          ...(canEdit && r.status === 'Draft' ? [
            { label: 'Edit', icon: 'edit', run: () => setEditing(r) },
            { label: can('canPublish') ? 'Publish' : 'Submit for approval', icon: 'send', run: () => calendar.submitRow(r.id) },
            { label: 'Delete', icon: 'trash', run: () => setDel(r) },
          ] : []),
          ...(canEdit && r.status === 'Live' ? [
            { label: 'Unpublish', icon: 'edit', run: () => calendar.unpublish(r.id) },
            { label: 'Delete', icon: 'trash', run: () => setDel(r) },
          ] : []),
        ]} />
      ),
    },
  ];

  const add = canEdit ? <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}><Icon n="plus" s={20} w={1.5} />Add schedule</button> : null;

  if (creating || editing) {
    return (
      <ScheduleEditor
        item={editing}
        onBack={() => { setCreating(false); setEditing(null); }}
        onSave={async (data) => {
          const saved = editing
            ? await calendar.update(editing.id, data)
            : await calendar.add(data);
          if (saved !== false) toast(data.status === 'Draft' ? (editing ? 'Changes saved' : 'Draft saved') : saved === 'Live' ? 'Published' : 'Submitted for approval');
          return saved;
        }}
      />
    );
  }

  return (
    <div>
      <div className="toolbar">
        <div className="note"><span><b>Calendar dates are institutional.</b> Only administrators at {institution.name} can add or change these. Students can read them but never edit.{!canEdit && ' You can view these dates, but your role cannot change them.'}</span></div>
        {calendar.error && <div className="note"><span><b>Could not load calendars from the staging API.</b> Refresh the page or try again shortly.</span></div>}
        {add}
      </div>
      <DataTable caption="Academic calendar" columns={columns} rows={rows} empty={<EmptyState title="No dates yet" text="Add the first date for this academic session." action={add} />} />
      {del && <ConfirmDialog title="Delete this draft?" text={`“${del.title}” will be permanently removed.`} confirmLabel="Delete" danger onConfirm={async () => { if (await calendar.remove(del.id)) toast('Draft deleted'); setDel(null); }} onClose={() => setDel(null)} />}
      {viewing && <ItemDetailsDialog item={viewing} fields={[
        { label: 'Date', value: viewing.date ? new Intl.DateTimeFormat(undefined, { month: 'numeric', day: 'numeric', year: 'numeric' }).format(toDate(viewing.date)) : '—' },
        { label: 'Status', value: viewing.status },
        { label: 'Category', value: viewing.category },
      ]} placeholderIcon="calendar" onClose={() => setViewing(null)} />}
    </div>
  );
}
