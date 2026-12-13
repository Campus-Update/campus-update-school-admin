import { useState } from 'react';
import { Icon } from '../components/Icons.jsx';
import DataTable from '../components/DataTable.jsx';
import RowMenu from '../components/RowMenu.jsx';
import EmptyState from '../components/EmptyState.jsx';
import { StatusPill } from '../components/Pills.jsx';
import { AdminModal, AdminSuccessModal } from '../components/forms.jsx';
import { AdminDetailsDialog, DeactivateAdminDialog, SuspendAdminDialog } from '../components/AdminActionDialogs.jsx';
import { useData } from '../context/DataContext.jsx';
import { initials, relativeTime } from '../lib/format.js';

export default function Users() {
  const { admins, institution, audienceOptions = [], collegeOptions = [], toast } = useData();
  const [modal, setModal] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [deactivating, setDeactivating] = useState(null);
  const [suspending, setSuspending] = useState(null);

  const scopeName = (r) => {
    if (r.collegeId) return (collegeOptions.find((o) => o.id === r.collegeId) || {}).label || '—';
    if (r.departmentId) return (audienceOptions.find((o) => o.departmentId === r.departmentId && !o.programmeId) || {}).label || '—';
    if (r.facultyId) return (audienceOptions.find((o) => o.facultyId === r.facultyId && !o.departmentId) || {}).label || '—';
    return 'Entire institution';
  };

  const activate = (admin) => {
    admins.update(admin.id, { isActive: true })
      .then(() => toast('Administrator activated'))
      .catch((e) => toast(`Could not activate: ${e.message}`));
  };

  const deactivate = (admin, reason) => {
    setDeactivating(null);
    admins.update(admin.id, { isActive: false })
      .then(() => toast('Administrator deactivated'))
      .catch((e) => toast(`Could not deactivate: ${e.message}`));
  };

  const suspend = (admin) => {
    setSuspending(null);
    admins.update(admin.id, { isActive: false })
      .then(() => toast('Administrator suspended — sign-in blocked'))
      .catch((e) => toast(`Could not suspend: ${e.message}`));
  };

  const columns = [
    { key: 'name', label: 'Administrator', sort: true, render: (r) => (
      <div className="adm"><span className="avatar-i" aria-hidden="true">{initials(r.name)}</span><div><b>{r.name}</b><small>{r.email}</small></div></div>
    ) },
    { key: 'role', label: 'Role', sort: true },
    {
      key: 'scope', label: 'Scope', sort: true,
      sortValue: (r) => scopeName(r),
      render: (r) => scopeName(r),
    },
    { key: 'status', label: 'Status', sort: true, render: (r) => <StatusPill status={r.status} /> },
    { key: 'lastActive', label: 'Last active', sort: true, sortValue: (r) => (r.lastActive ? new Date(r.lastActive).getTime() : 0), render: (r) => relativeTime(r.lastActive) },
    {
      key: 'action', label: 'Action',
      render: (r) => (
        <RowMenu label={r.name} items={[
          { label: 'View Details', icon: 'eye', dividerAfter: true, run: () => setViewing(r) },
          { label: 'Edit Administrator', icon: 'edit', run: () => setModal({ item: r }) },
          ...(r.status === 'Active'
            ? [{ label: 'Suspend User', icon: 'pause', danger: true, run: () => setSuspending(r) }]
            : [{ label: 'Activate', icon: 'power', variant: 'success', run: () => activate(r) }]),
          ...(r.status === 'Deactivated' ? [] : [{ label: 'Deactivate User', icon: 'deactivate', danger: true, run: () => setDeactivating(r) }]),
        ]} />
      ),
    },
  ];

  const add = <button type="button" className="btn btn-primary" onClick={() => setModal({})}><Icon n="plus" s={20} w={1.5} />Send invite</button>;

  return (
    <div>
      <div className="toolbar">
        <div className="note"><span><b>Publishing rights are scoped.</b> A department administrator can only reach their own department. Nobody at a school can publish to another institution.</span></div>
        {add}
      </div>
      <DataTable caption="Administrators" columns={columns} rows={admins.rows} empty={<EmptyState title="No administrators" text="Add someone who can publish on behalf of your institution." action={add} />} />
      {modal && (
        modal.success
          ? <AdminSuccessModal item={modal.success} onClose={() => setModal(null)} />
          : <AdminModal
            item={modal.item}
            existing={admins.rows}
            audiences={audienceOptions}
            colleges={collegeOptions}
            institutionName={institution.name}
            onClose={() => setModal(null)}
            onSave={(data) => {
              if (modal.item) {
                admins.update(modal.item.id, data)
                  .then(() => toast('Changes saved'))
                  .catch((e) => toast(`Could not save: ${e.message}`));
                setModal(null);
                return;
              }
              admins.add(data)
                .then((created) => setModal({ success: { ...created, role: data.role, password: data.password } }))
                .catch((e) => toast(`Could not add administrator: ${e.message}`));
            }}
          />
      )}
      {viewing && (
        <AdminDetailsDialog
          item={viewing}
          onClose={() => setViewing(null)}
          onDeactivate={() => { setViewing(null); setDeactivating(viewing); }}
        />
      )}
      {deactivating && (
        <DeactivateAdminDialog
          item={deactivating}
          onClose={() => setDeactivating(null)}
          onConfirm={(reason) => deactivate(deactivating, reason)}
        />
      )}
      {suspending && (
        <SuspendAdminDialog
          item={suspending}
          onClose={() => setSuspending(null)}
          onConfirm={() => suspend(suspending)}
        />
      )}
    </div>
  );
}
