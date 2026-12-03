import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { usePersistentState } from '../lib/storage.js';
import { nextId } from '../lib/format.js';
import {
  DEFAULT_INSTITUTION, DEFAULT_PREFS, DEFAULT_PROFILE,
  makeAdmins, makeAlerts,
} from '../data/seed.js';
import { adminsApi, authApi, calendarApi, contentApi, departmentsApi, getProfile, mediaApi, schoolsApi } from '../../lib/api.js';
import { AUDIENCES } from '../data/metrics.js';
import { buildAcademicIndex, findRole, meFromProfile, permissionsFromApi, roleLabel, scopeAudienceOptions, scopeBody, scopeLabel } from '../lib/roles.js';

const Ctx = createContext(null);
export const useData = () => useContext(Ctx);

const STATUS_TO_API = { Live: 'PendingApproval', Draft: 'Draft', Scheduled: 'Draft', Pending: 'PendingApproval', Rejected: 'Rejected' };
// A post goes straight to Published only for admins who may publish; everyone else needs approval.
const toApiStatus = (s, canPublish) => (s === 'Live' ? (canPublish ? 'Published' : 'PendingApproval') : STATUS_TO_API[s] || s);
// Contract §4: Published→Live, PendingApproval→Pending; Archived rows are hidden (delete = archive).
const STATUS_FROM_API = (s) => (s === 'Published' ? 'Live' : s === 'PendingApproval' ? 'Pending' : s);
const calendarFromApi = (c) => ({
  id: c.id,
  title: c.title,
  body: '',
  createdAt: c.createdAt || null,
  date: (c.publishedAt || '').slice(0, 10),
  category: c.academicSession || 'General',
  imageUrl: c.imageUrl || null,
  status: c.status === 'Draft' ? 'Draft' : c.status === 'Submitted' || c.status === 'PendingApproval' ? 'Pending' : c.status === 'Published' ? 'Live' : c.isOfficial ? 'Live' : 'Archived',
});

const fromApi = (it) => ({
  id: it.id,
  title: it.title,
  body: it.body || '',
  imageUrl: it.imageUrl || null,
  articleCategory: it.articleCategory || 'General',
  type: it.type,
  priority: it.urgency || 'Normal',
  source: it.sourceName || '—',
  audience: it.category || 'Entire institution',
  status: STATUS_FROM_API(it.status),
  createdAt: it.createdAt || null,
  updatedAt: it.updatedAt || it.publishedAt,
  publishedAt: it.publishedAt,
  scheduledFor: null,
  push: (it.notificationOpenCount || 0) > 0,
  reach: it.uniqueReachCount || 0,
  open: it.notificationOpenCount || 0,
  readSec: it.views || 0,
  when: (it.eventStartsAt || it.publishedAt || '').slice(0, 16),
  venue: it.eventLocation || it.category || '—',
  saved: it.views || 0,
  // Carry the real event/ad fields so edits round-trip them instead of wiping them.
  eventEndsAt: it.eventEndsAt || null,
  registrationUrl: it.registrationUrl || null,
  sponsorName: it.sponsorName || null,
  targetUrl: it.targetUrl || null,
});

const toApi = (r, withType, institutionId, audienceOpts) => {
  // Map the selected audience label to its real academic-structure ids (GET /departments tree).
  const opt = (audienceOpts || []).find((o) => o.label === (r.audience || 'Entire institution')) || {};
  const body = {
    title: r.title,
    body: r.body || r.title,
    articleCategory: r.articleCategory || null,
    summary: null,
    urgency: r.priority || 'Normal',
    sourceName: r.source && r.source !== '—' ? r.source : 'Institution',
    sourceType: 'Official',
    category: r.audience || null,
    eventStartsAt: r.when ? new Date(r.when).toISOString() : null,
    eventEndsAt: r.eventEndsAt || null,
    eventLocation: r.venue && r.venue !== '—' ? r.venue : null,
    registrationUrl: r.registrationUrl || null,
    sponsorName: r.sponsorName || null,
    targetUrl: r.targetUrl || null,
    // Contract §9: audiences needs at least one entry; ids come from the picked audience.
    audiences: institutionId
      ? [{ institutionId, facultyId: opt.facultyId || null, departmentId: opt.departmentId || null, programmeId: opt.programmeId || null, academicLevelId: opt.academicLevelId || null, targetAudience: opt.target || (r.audience === 'Students' ? 'Students' : r.audience === 'Staff' ? 'Staff' : 'All') }]
      : [],
  };
  if (withType) body.type = r.type || 'News';
  return body;
};

function useLocalCollection(key, seed) {
  const [rows, setRows] = usePersistentState(key, seed);
  return useMemo(
    () => ({
      rows,
      add: (item) => setRows((r) => [{ ...item, id: nextId(r) }, ...r]),
      update: (id, patch) => setRows((r) => r.map((x) => (x.id === id ? { ...x, ...patch } : x))),
      remove: (id) => setRows((r) => r.filter((x) => x.id !== id)),
    }),
    [rows, setRows],
  );
}

// One administrator from GET /admin/administrators, shaped for the screens.
const adminFromApi = (a) => {
  const def = findRole(a.role);
  const roleValue = def?.value ?? String(a.role ?? '');
  const firstName = a.firstName || '';
  const lastName = a.lastName || '';
  return {
    id: a.id ?? a.userId,
    firstName,
    lastName,
    name: a.fullName || a.name || `${firstName} ${lastName}`.trim() || a.email || '—',
    email: a.email || '',
    roleValue,
    role: def?.label || roleLabel(a.role),
    facultyId: a.facultyId || null,
    departmentId: a.departmentId || null,
    programmeId: a.programmeId || null,
    academicLevelId: a.academicLevelId || null,
    facultyName: a.facultyName,
    departmentName: a.departmentName,
    programmeName: a.programmeName,
    academicLevelName: a.academicLevelName || a.levelName,
    permissions: permissionsFromApi(a.permissions, roleValue),
    status: a.isActive === false ? 'Deactivated' : 'Active',
    lastActive: a.lastLoginAt || a.lastActiveAt || null,
    createdAt: a.createdAt || null,
  };
};

export function DataProvider({ children }) {
  const [items, setItems] = useState([]);
  const [contentError, setContentError] = useState('');
  const [audienceOptions, setAudienceOptions] = useState([]);
  const audienceRef = useRef([]);
  const [calendarRows, setCalendarRows] = useState([]);
  const [calendarError, setCalendarError] = useState(false);
  const [adminRows, setAdminRows] = useState([]);
  const [adminsError, setAdminsError] = useState('');
  const [me, setMe] = useState(() => meFromProfile(getProfile()));
  const canPublishRef = useRef(false);
  canPublishRef.current = !!me.permissions.canPublish;
  const can = useCallback((key) => !!me.permissions[key], [me]);
  const [sampleAdmins, setSampleAdmins] = useState(() => makeAdmins().map((a) => ({ ...adminFromApi(a), sample: true })));
  const [academicDepts, setAcademicDepts] = useState([]);
  const academicIndex = useMemo(() => buildAcademicIndex(academicDepts), [academicDepts]);
  const alerts = useLocalCollection('alerts', makeAlerts);
  const [profile, setProfileState] = usePersistentState('profile', DEFAULT_PROFILE);
  const [institution, setInstitution] = usePersistentState('institution', DEFAULT_INSTITUTION);
  const [prefs, setPrefsState] = usePersistentState('prefs', DEFAULT_PREFS);

  const acadRef = useRef({});
  const [toastMsg, setToastMsg] = useState('');
  const timer = useRef();
  const toast = useCallback((msg) => {
    setToastMsg(msg);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToastMsg(''), 2400);
  }, []);

  const loadContent = useCallback(() => {
    contentApi
      .list({ pageSize: 200 })
      .then((rows) => {
        setItems((Array.isArray(rows) ? rows : []).map(fromApi));
        setContentError('');
      })
      .catch((e) => setContentError(e.message));
  }, []);

  const loadAdmins = useCallback((id) => {
    const institutionId = id || acadRef.current.institutionId;
    if (!institutionId) return;
    adminsApi
      .list(institutionId)
      .then((res) => {
        const list = Array.isArray(res) ? res : res?.items || [];
        setAdminRows(list.map(adminFromApi));
        setAdminsError('');
      })
      .catch((e) => setAdminsError(e.message));
  }, []);

  useEffect(() => {
    loadContent();
    authApi
      .profile()
      .then((p) => {
        setMe(meFromProfile(p));
        // If the server lets this person read their own record, use their exact permissions.
        if (p.id) {
          adminsApi.get(p.id)
            .then((a) => { if (a && a.permissions) setMe((m) => ({ ...m, permissions: permissionsFromApi(a.permissions, m.roleValue) })); })
            .catch(() => {});
        }
        setProfileState((prev) => ({
          ...prev,
          first: p.firstName || prev.first,
          last: p.lastName || prev.last,
          email: p.email || prev.email,
          role: roleLabel(p.role) || prev.role,
          institutionId: p.institutionId || prev.institutionId,
        }));
        acadRef.current = {
          institutionId: p.institutionId,
          eventsEnabled: p.eventsEnabled,
          advertisementsEnabled: p.advertisementsEnabled,
        };
        if (p.institutionId) loadAdmins(p.institutionId);
        // Real academic tree → flat audience options (faculties → departments → programmes → levels).
        departmentsApi
          .list()
          .then((depts) => {
            const opts = [{ label: 'Entire institution' }];
            const seenFac = new Set();
            (Array.isArray(depts) ? depts : []).forEach((d) => {
              if (d.facultyName && !seenFac.has(d.facultyId)) { seenFac.add(d.facultyId); opts.push({ label: d.facultyName, facultyId: d.facultyId }); }
              opts.push({ label: d.name, facultyId: d.facultyId, departmentId: d.id });
              (d.programmes || []).forEach((pr) => {
                opts.push({ label: pr.name, facultyId: d.facultyId, departmentId: d.id, programmeId: pr.id });
                (pr.levels || []).forEach((l) => opts.push({ label: `${pr.name} · ${l.name}`, facultyId: d.facultyId, departmentId: d.id, programmeId: pr.id, academicLevelId: l.id }));
              });
            });
            const uniq = opts.filter((o, i) => opts.findIndex((x) => x.label === o.label) === i);
            setAudienceOptions(uniq);
            setAcademicDepts(Array.isArray(depts) ? depts : []);
            audienceRef.current = uniq;
          })
          .catch((e) => toast(`Audience options failed to load: ${e.message}`));
        if (p.institutionId) {
          calendarApi.manage(p.institutionId)
            .then((rows) => {
              setCalendarRows((Array.isArray(rows) ? rows : []).map(calendarFromApi));
              setCalendarError(false);
            })
            .catch(() => { setCalendarRows([]); setCalendarError(true); });
        }
        setPrefsState((prev) => ({
          ...prev,
          push: p.pushNotificationsEnabled ?? prev.push,
          email: p.newsEnabled ?? prev.email,
          urgent: p.announcementsEnabled ?? prev.urgent,
          digest: p.allCampusFeed ?? prev.digest,
        }));
        if (p.institutionId) {
          schoolsApi
            .list()
            .then((list) => {
              const s = (Array.isArray(list) ? list : []).find((x) => x.id === p.institutionId);
              if (s) {
                setInstitution((prev) => ({
                  ...prev,
                  name: s.name,
                  short: s.acronym || s.name.slice(0, 8).toUpperCase(),
                  site: s.slug || prev.site,
                }));
              }
            })
            .catch(() => {});
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setProfile = useCallback(
    (f) => {
      setProfileState(f);
      authApi.updateProfile({ firstName: f.first, lastName: f.last, matriculationOrStaffNumber: null }).catch(() => {});
    },
    [setProfileState],
  );

  const setPrefs = useCallback(
    (f) => {
      setPrefsState((prev) => ({ ...prev, ...f }));
      const base = acadRef.current;
      if (!base.institutionId) return;
      authApi
        .updateAcademicSettings({
          institutionId: base.institutionId,
          facultyId: null,
          departmentId: null,
          programmeId: null,
          academicLevelId: null,
          newsEnabled: !!f.email,
          announcementsEnabled: !!f.urgent,
          eventsEnabled: base.eventsEnabled ?? true,
          advertisementsEnabled: base.advertisementsEnabled ?? true,
          pushNotificationsEnabled: !!f.push,
          allCampusFeed: !!f.digest,
        })
        .catch((e) => {
          toast(`Preferences saved on this device, but could not sync: ${e.message}`);
        });
    },
    [setPrefsState, toast],
  );

  // Administrators live on the server. Adds and edits are saved there, then the list is reloaded.
  const admins = useMemo(
    () => ({
      // Real administrators first, then the sample ones, which always stay.
      sample: sampleAdmins.length > 0,
      rows: [...adminRows, ...sampleAdmins].map((a) => ({ ...a, scope: scopeLabel(a, academicIndex) })),
      error: adminsError,
      add: async (d) => {
        const institutionId = acadRef.current.institutionId;
        if (!institutionId) { toast('Your account is not linked to a school.'); return null; }
        const scope = scopeBody(d);
        try {
          const created = await adminsApi.create({
            email: d.email, password: d.password, firstName: d.firstName, lastName: d.lastName,
            institutionId, role: d.roleValue, ...scope, permissions: d.permissions,
          });
          const row = adminFromApi({
            firstName: d.firstName, lastName: d.lastName, email: d.email, role: d.roleValue,
            ...scope, permissions: d.permissions, isActive: true, createdAt: new Date().toISOString(),
            ...(created && typeof created === 'object' ? created : {}),
          });
          loadAdmins();
          return { ...row, scope: scopeLabel(row, academicIndex) };
        } catch (e) {
          toast(`Could not add administrator: ${e.message}`);
          return null;
        }
      },
      update: async (id, patch) => {
        const prev = [...adminRows, ...sampleAdmins].find((a) => a.id === id);
        if (!prev) return false;
        if (prev.sample) {
          // Sample rows are for show: change them on this screen only.
          setSampleAdmins((rows) => rows.map((a) => (a.id === id ? { ...a, ...patch } : a)));
          return true;
        }
        const next = { ...prev, ...patch };
        try {
          await adminsApi.update(id, {
            role: next.roleValue,
            isActive: next.status === 'Active',
            ...scopeBody(next),
            permissions: next.permissions,
          });
          loadAdmins();
          return true;
        } catch (e) {
          toast(`Could not save changes: ${e.message}`);
          return false;
        }
      },
    }),
    [adminRows, sampleAdmins, adminsError, academicIndex, toast, loadAdmins],
  );

  const content = useMemo(
    () => ({
      rows: items.filter((r) => r.type !== 'Advertisement' && r.status !== 'Archived'),
      error: contentError,
      add: (r) =>
        contentApi
          .create(toApi({ ...r, type: r.type || 'News' }, true, acadRef.current.institutionId, audienceRef.current))
          .then(async (created) => {
            if (r.imageFile) {
              const form = new FormData();
              form.append('file', r.imageFile);
              await mediaApi.content(created.id, form).catch((e) => toast(`Alert saved, but image upload failed: ${e.message}`));
            }
            const requestedStatus = toApiStatus(r.status, canPublishRef.current) || 'Draft';
            const applyStatus = requestedStatus === 'Draft'
              ? Promise.resolve()
              : contentApi.setStatus(created.id, requestedStatus);
            return applyStatus.then(() => {
              setItems((c) => [fromApi({ ...created, status: requestedStatus }), ...c]);
              return true;
            });
          })
          .catch((e) => {
            toast(`Could not save: ${e.message}`);
            return false;
          }),
      update: (id, patch) => {
        const prev = items.find((x) => x.id === id);
        const next = { ...prev, ...patch };
        setItems((c) => c.map((x) => (x.id === id ? next : x)));
        return contentApi
          .update(id, toApi(next, false, acadRef.current.institutionId, audienceRef.current))
          .then(async (updated) => {
            if (patch.imageFile) {
              const form = new FormData();
              form.append('file', patch.imageFile);
              await mediaApi.content(id, form).catch((e) => toast(`Saved, but image upload failed: ${e.message}`));
            }
            return updated;
          })
          .then(() => (patch.status && patch.status !== prev?.status ? contentApi.setStatus(id, toApiStatus(patch.status, canPublishRef.current)) : null))
          .then(() => true)
          .catch((e) => {
            toast(`Save failed: ${e.message}`);
            loadContent(); // revert optimistic row to server truth
            return false;
          });
      },
      approve: async (id) => {
        try {
          await contentApi.setStatus(id, 'Published');
          loadContent();
          toast('Approved and published.');
          return true;
        } catch (e) {
          toast(`Approve failed: ${e.message}`);
          return false;
        }
      },
      remove: (id) =>
        contentApi
          .remove(id)
          .then(() => setItems((c) => c.filter((x) => x.id !== id)))
          .catch((e) => toast(`Delete failed: ${e.message}`)),
    }),
    [items, contentError, toast],
  );

  const events = useMemo(
    () => ({
      rows: items.filter((r) => r.type === 'Event'),
      error: contentError,
      add: (r) => content.add({ ...r, type: 'Event' }),
      update: (id, patch) => content.update(id, patch),
      approve: (id) => content.approve(id),
      remove: (id) => content.remove(id),
    }),
    [items, content, contentError],
  );

  // Submit a calendar entry; publish it right away when this person is allowed to.
  const submitAndMaybePublish = async (id, saved) => {
    await calendarApi.submit(id);
    let next = { ...saved, status: 'Submitted' };
    if (canPublishRef.current) {
      try {
        const pub = await calendarApi.publish(id);
        next = pub && pub.id ? pub : { ...next, status: 'Published' };
      } catch {
        toast('Submitted for approval. Publishing directly was not allowed.');
      }
    }
    return next;
  };

  const calendar = useMemo(
    () => ({
      rows: calendarRows,
      error: calendarError,
      add: async (r) => {
        const institutionId = acadRef.current.institutionId;
        if (!institutionId) { toast('Your account is not linked to an institution.'); return false; }
        const submitting = r.status !== 'Draft';
        const publishedAt = new Date(`${r.date}T08:00:00Z`).toISOString();
        try {
          // Contract update: schools create Draft then submit for approval (direct publish = 400).
          let saved = await calendarApi.create({ institutionId, title: r.title, academicSession: r.category || 'General', imageUrl: '', publishedAt, isOfficial: false, status: 'Draft' });
          if (submitting) saved = await submitAndMaybePublish(saved.id, saved);
          setCalendarRows((rows) => [calendarFromApi(saved), ...rows]);
          return calendarFromApi(saved).status;
        } catch (e) { toast(`Calendar save failed: ${e.message}`); return false; }
      },
      update: async (id, patch) => {
        const row = calendarRows.find((x) => x.id === id);
        if (!row) return false;
        const institutionId = acadRef.current.institutionId;
        const submitting = patch.status !== 'Draft';
        const body = {
          institutionId,
          title: patch.title ?? row.title,
          academicSession: (patch.category ?? row.category) || 'General',
          imageUrl: row.imageUrl || '',
          publishedAt: new Date(`${patch.date ?? row.date}T08:00:00Z`).toISOString(),
          isOfficial: false,
          status: 'Draft',
        };
        try {
          let saved = await calendarApi.update(id, body);
          if (row.status === 'Draft' && submitting) saved = await submitAndMaybePublish(id, saved);
          setCalendarRows((rows) => rows.map((x) => x.id === id ? calendarFromApi(saved) : x));
          return calendarFromApi(saved).status;
        } catch (e) { toast(`Calendar save failed: ${e.message}`); return false; }
      },
      submitRow: async (id) => {
        const row = calendarRows.find((x) => x.id === id);
        if (!row) return false;
        try {
          const out = await submitAndMaybePublish(id, row);
          const live = out.status === 'Published';
          setCalendarRows((rows) => rows.map((x) => (x.id === id ? { ...x, status: live ? 'Live' : 'Pending' } : x)));
          toast(live ? 'Calendar published.' : 'Calendar submitted for approval.');
          return true;
        } catch (e) { toast(`Submit failed: ${e.message}`); return false; }
      },
      approve: async (id) => {
        try {
          await calendarApi.publish(id);
          setCalendarRows((rows) => rows.map((x) => (x.id === id ? { ...x, status: 'Live' } : x)));
          toast('Calendar approved and published.');
          return true;
        } catch (e) { toast(`Approve failed: ${e.message}`); return false; }
      },
      unpublish: async (id) => {
        try {
          const saved = await calendarApi.unpublish(id);
          setCalendarRows((rows) => rows.map((x) => (x.id === id ? calendarFromApi(saved) : x)));
          toast('Calendar returned to Draft.');
          return true;
        } catch (e) { toast(`Unpublish failed: ${e.message}`); return false; }
      },
      remove: async (id) => {
        try {
          await calendarApi.remove(id).catch(async (e) => {
            // Published calendars reject DELETE (409): move back to Draft first, then delete.
            if (e && e.status === 409) {
              // Published calendars must be unpublished (back to Draft) before DELETE.
              await calendarApi.unpublish(id);
              await calendarApi.remove(id);
            } else throw e;
          });
          setCalendarRows((rows) => rows.filter((x) => x.id !== id));
          return true;
        } catch (e) { toast(`Draft delete failed: ${e.message}`); return false; }
      },
    }),
    [calendarRows, calendarError, toast],
  );

  // Only the audiences this person is allowed to post to.
  const scopedAudience = useMemo(() => scopeAudienceOptions(audienceOptions, me), [audienceOptions, me]);
  const audienceLabels = useMemo(
    () => (scopedAudience.length ? scopedAudience.map((o) => o.label) : me.roleValue === 'LeadSchoolAdmin' ? AUDIENCES : []),
    [scopedAudience, me],
  );

  const value = {
    me, can, audienceLabels, loadContent,
    content, events, calendar, admins, alerts, audienceOptions: scopedAudience, academic: academicIndex,
    profile, setProfile, institution, setInstitution, prefs, setPrefs,
    toast, toastMsg,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
