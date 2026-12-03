import { useState } from 'react';
import { Icon } from '../components/Icons.jsx';
import DataTable from '../components/DataTable.jsx';
import RowMenu from '../components/RowMenu.jsx';
import EmptyState from '../components/EmptyState.jsx';
import { StatusPill } from '../components/Pills.jsx';
import { AdminModal, AdminSuccessModal } from '../components/forms.jsx';
import { AdminDetailsDialog, DeactivateAdminDialog } from '../components/AdminActionDialogs.jsx';
import { roleLabel } from '../lib/roles.js';
import { useData } from '../context/DataContext.jsx';
import { initials, relativeTime } from '../lib/format.js';

export default function Users() {
  const { admins, academic, institution, me, toast } = useData();
  const [modal, setModal] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [deactivating, setDeactivating] = useState(null);

  const activate = async (admin) => {
    if (await admins.update(admin.id, { status: 'Active' })) toast('Administrator activated');
  };

  // The server records active or not active. The reason is for this screen only.
  const deactivate = async (admin) => {
    if (await admins.update(admin.id, { status: 'Deactivated' })) {
      setDeactivating(null);
      toast('Administrator deactivated');
    }
  };

  const columns = [
    { key: 'name', label: 'Administrator', sort: true, render: (r) => (
      <div className="adm"><span className="avatar-i" aria-hidden="true">{initials(r.name)}</span><div><b>{r.name}</b><small>{r.email}</small></div></div>
    ) },
    { key: 'role', label: 'Role', sort: true },
    { key: 'scope', label: 'Area', sort: true },
    { key: 'status', label: 'Status', sort: true, render: (r) => <StatusPill status={r.status} /> },
    { key: 'lastActive', label: 'Last active', sort: true, sortValue: (r) => (r.lastActive ? new Date(r.lastActive).getTime() : 0), render: (r) => relativeTime(r.lastActive) },
    {
      key: 'action', label: 'Action',
      render: (r) => (
        <RowMenu label={r.name} items={[
          { label: 'View Details', icon: 'eye', dividerAfter: true, run: () => setViewing(r) },
          { label: 'Edit Administrator', icon: 'edit', run: () => setModal({ item: r }) },
          ...(r.status === 'Active'
            ? [{ label: 'Deactivate User', icon: 'deactivate', danger: true, run: () => setDeactivating(r) }]
            : [{ label: 'Activate', icon: 'power', variant: 'success', run: () => activate(r) }]),
        ]} />
      ),
    },
  ];

  const add = <button type="button" className="btn btn-primary" onClick={() => setModal({})}><Icon n="plus" s={20} w={1.5} />Add new administrator</button>;

  return (
    <div>
      <div className="toolbar">
        <div className="note"><span><b>Publishing rights are scoped.</b> Faculty admins reach their faculty, department admins their department, and course reps only their level. Nobody at a school can publish to another institution.</span></div>
        {add}
      </div>
      {admins.sample && !admins.error && <p className="muted-text" style={{ margin: '0 0 10px' }}>Rows with a “.example” email are sample administrators, shown for illustration. They are not saved to the server.</p>}
      {admins.error && <p className="err" role="alert" style={{ margin: '0 0 10px' }}>Could not load administrators: {admins.error}</p>}
      <DataTable caption="Administrators" columns={columns} rows={admins.rows} empty={<EmptyState title="No administrators" text="Add someone who can publish on behalf of your institution." action={add} />} />
      {modal && (
        modal.success
          ? <AdminSuccessModal item={modal.success} institutionName={institution.name} onClose={() => setModal(null)} />
          : <AdminModal
            item={modal.item}
            existing={admins.rows}
            academic={academic}
            me={me}
            institutionName={institution.name}
            onClose={() => setModal(null)}
            onSave={async (data) => {
              if (modal.item) {
                const ok = await admins.update(modal.item.id, {
                  roleValue: data.roleValue,
                  role: roleLabel(data.roleValue),
                  facultyId: data.facultyId || null,
                  departmentId: data.departmentId || null,
                  programmeId: data.programmeId || null,
                  academicLevelId: data.academicLevelId || null,
                  permissions: data.permissions,
                });
                if (ok) {
                  toast('Changes saved');
                  setModal(null);
                }
                return;
              }
              const created = await admins.add(data);
              if (created) setModal({ success: { ...created, tempPassword: data.password } });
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
          onConfirm={() => deactivate(deactivating)}
        />
      )}
    </div>
  );
}
