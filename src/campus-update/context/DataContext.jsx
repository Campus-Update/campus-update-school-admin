import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { usePersistentState } from '../lib/storage.js';
import { nextId } from '../lib/format.js';
import { canCreateContentDraft } from '../lib/audience.js';
import {
  DEFAULT_INSTITUTION, DEFAULT_PREFS, DEFAULT_PROFILE,
  makeAlerts,
} from '../data/seed.js';
import { adminsApi, authApi, calendarApi, contentApi, departmentsApi, institutionUsersApi, institutionsApi, mediaApi, schoolsApi, statsApi } from '../../lib/api.js';
import { INITIAL_INSTITUTION_STATS, startInstitutionStatsPolling } from '../../lib/institutionStats.js';

const Ctx = createContext(null);
export const useData = () => useContext(Ctx);

// School administrators publish directly; legacy Pending rows save back as Draft.
const TARGET_AUDIENCE = {
  all: 0,
  'entire institution': 0,
  'all students': 1,
  students: 1,
  staff: 2,
  'all staff': 2,
};
const STATUS_TO_API = { Live: 'Published', Draft: 'Draft', Scheduled: 'Draft', Pending: 'Draft', Rejected: 'Rejected' };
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
  apiStatus: c.status,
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

const toApi = (r, withType, institutionId, audienceOpts, defaultCollegeId = null) => {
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
      ? [{
        institutionId,
        collegeId: opt.collegeId || defaultCollegeId || null,
        facultyId: opt.facultyId || null,
        departmentId: opt.departmentId || null,
        programmeId: opt.programmeId || null,
        academicLevelId: opt.academicLevelId || null,
        // TargetAudience is an integer enum: 0 = students + staff, 1 = students, 2 = staff.
        targetAudience: Number.isInteger(opt.target)
          ? opt.target
          : TARGET_AUDIENCE[String(opt.target || r.audience || 'all').trim().toLowerCase()] ?? 0,
      }]
      : [],
  };
  if (withType) body.type = r.type || 'News';
  return body;
};

// Contract §17: administrator rows come from /admin/administrators.
const ADMIN_ROLE_LABEL = { CollegeAdmin: 'College administrator', FacultyAdmin: 'Faculty administrator', DepartmentAdmin: 'Department administrator', CourseRep: 'Course representative', SchoolAdmin: 'Institution administrator', LeadSchoolAdmin: 'Lead administrator', NewsAdmin: 'News administrator', CalendarAdmin: 'Calendar administrator', Staff: 'Staff', Student: 'Student', SuperAdmin: 'Platform administrator' };
const adminFromApi = (a) => ({
  id: a.id,
  name: `${a.firstName || ''} ${a.lastName || ''}`.trim() || a.email,
  email: a.email,
  role: ADMIN_ROLE_LABEL[a.role] || a.role,
  apiRole: a.role,
  collegeId: a.collegeId || null,
  facultyId: a.facultyId || null,
  departmentId: a.departmentId || null,
  status: a.isActive === false ? 'Deactivated' : 'Active',
  lastActive: a.lastActiveAt || null,
  createdAt: a.createdAt || null,
});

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

const ROLE_LABEL = { LeadSchoolAdmin: 'Institution administrator', CollegeAdmin: 'College administrator', FacultyAdmin: 'Faculty administrator', DepartmentAdmin: 'Department administrator', NewsAdmin: 'News administrator', CalendarAdmin: 'Calendar administrator', SchoolAdmin: 'Institution administrator', InstitutionAdmin: 'Institution administrator', Staff: 'Staff', SuperAdmin: 'Platform administrator' };

export function DataProvider({ children }) {
  const [items, setItems] = useState([]);
  const [contentError, setContentError] = useState('');
  const [audienceOptions, setAudienceOptions] = useState([]);
  const [collegeOptions, setCollegeOptions] = useState([]);
  const audienceRef = useRef([]);
  const [calendarRows, setCalendarRows] = useState([]);
  const [calendarError, setCalendarError] = useState(false);
  const contentRequest = useRef(null);
  const contentRefreshQueued = useRef(null);
  const calendarRequest = useRef(null);
  const [institutionStats, setInstitutionStats] = useState(INITIAL_INSTITUTION_STATS);
  const alerts = useLocalCollection('alerts', makeAlerts);
  const [profile, setProfileState] = usePersistentState('profile', DEFAULT_PROFILE);
  const [institution, setInstitution] = usePersistentState('institution', DEFAULT_INSTITUTION);
  const [prefs, setPrefsState] = usePersistentState('prefs', DEFAULT_PREFS);

  const acadRef = useRef({});
  const [toastMsg, setToastMsg] = useState('');
  const [saveError, setSaveError] = useState('');
  const timer = useRef();
  const toast = useCallback((msg) => {
    setToastMsg(msg);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToastMsg(''), 2400);
  }, []);

  // Contract §17: delegated administrators live on the server, not in this browser.
  const [adminRows, setAdminRows] = useState([]);
  const [adminsLoaded, setAdminsLoaded] = useState(false);
  const adminInstitution = useRef('');
  const loadAdmins = useCallback((institutionId) => {
    if (!institutionId) return Promise.resolve();
    adminInstitution.current = institutionId;
    return adminsApi.list(institutionId)
      .then((rows) => setAdminRows((Array.isArray(rows) ? rows : (rows && rows.items) || []).map(adminFromApi)))
      .catch((e) => toast(`Administrators failed to load: ${e.message}`))
      .finally(() => setAdminsLoaded(true));
  }, [toast]);
  const admins = useMemo(() => ({
    rows: adminRows,
    loaded: adminsLoaded,
    reload: () => loadAdmins(adminInstitution.current),
    add: (r) => {
      if (!adminInstitution.current) return Promise.reject(new Error('No institution is linked to this account.'));
      return adminsApi.invite({
        email: r.email,
        password: null,
        firstName: r.firstName,
        lastName: r.lastName,
        role: r.apiRole,
        institutionId: adminInstitution.current,
        collegeId: r.collegeId || null,
        facultyId: r.facultyId || null,
        departmentId: r.departmentId || null,
      }).then((created) => loadAdmins(adminInstitution.current).then(() => created));
    },
    update: (id, patch) => {
      // Repeating role makes the API validate scope, so retain every assigned scope ID.
      const current = adminRows.find((x) => x.id === id) || {};
      const body = {
        role: patch.apiRole || current.apiRole || 'FacultyAdmin',
        collegeId: (patch.collegeId !== undefined ? patch.collegeId : current.collegeId) || null,
        facultyId: (patch.facultyId !== undefined ? patch.facultyId : current.facultyId) || null,
        departmentId: (patch.departmentId !== undefined ? patch.departmentId : current.departmentId) || null,
      };
      if (typeof patch.isActive === 'boolean') body.isActive = patch.isActive;
      else if (patch.status) body.isActive = patch.status === 'Active';
      setAdminRows((c) => c.map((x) => (x.id === id ? { ...x, ...patch } : x)));
      return adminsApi.update(id, body).then(() => loadAdmins(adminInstitution.current));
    },
  }), [adminRows, adminsLoaded, loadAdmins]);

  const loadContent = useCallback((force = false) => {
    if (contentRequest.current) {
      if (force && !contentRefreshQueued.current) {
        contentRefreshQueued.current = contentRequest.current.then(() => {
          contentRefreshQueued.current = null;
          return loadContent();
        });
      }
      return contentRefreshQueued.current || contentRequest.current;
    }
    const request = contentApi
      .list({ pageSize: 200 })
      .then((rows) => {
        setItems((Array.isArray(rows) ? rows : []).map(fromApi));
        setContentError('');
      })
      .catch((e) => setContentError(e.message))
      .finally(() => {
        if (contentRequest.current === request) contentRequest.current = null;
      });
    contentRequest.current = request;
    return request;
  }, []);

  const loadCalendar = useCallback(() => {
    const institutionId = profile.institutionId;
    if (!institutionId) return Promise.resolve();
    if (calendarRequest.current?.institutionId === institutionId) return calendarRequest.current.promise;
    const request = calendarApi.manage(institutionId)
      .then((rows) => {
        setCalendarRows((Array.isArray(rows) ? rows : []).map(calendarFromApi));
        setCalendarError(false);
      })
      .catch(() => setCalendarError(true))
      .finally(() => {
        if (calendarRequest.current?.promise === request) calendarRequest.current = null;
      });
    calendarRequest.current = { institutionId, promise: request };
    return request;
  }, [profile.institutionId]);

  const publishCalendar = useCallback(async (id) => {
    try {
      await calendarApi.publish(id);
      toast('Calendar published.');
      const institutionId = acadRef.current.institutionId;
      if (institutionId) {
        const rows = await calendarApi.manage(institutionId);
        setCalendarRows((Array.isArray(rows) ? rows : []).map(calendarFromApi));
      }
      return true;
    } catch (e) {
      toast(`Publish failed: ${e.message}`);
      return false;
    }
  }, [toast]);

  useEffect(() => {
    loadCalendar();
  }, [loadCalendar]);

  useEffect(() => startInstitutionStatsPolling({
    users: institutionUsersApi,
    stats: statsApi,
    onChange: (key, result) => setInstitutionStats((prev) => ({ ...prev, [key]: result })),
  }), []);

  useEffect(() => {
    const refreshVisibleData = () => {
      if (document.visibilityState !== 'visible') return;
      loadContent();
      loadCalendar();
    };
    const interval = window.setInterval(refreshVisibleData, 15000);
    window.addEventListener('focus', refreshVisibleData);
    document.addEventListener('visibilitychange', refreshVisibleData);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshVisibleData);
      document.removeEventListener('visibilitychange', refreshVisibleData);
    };
  }, [loadContent, loadCalendar]);

  useEffect(() => {
    loadContent();
    authApi
      .profile()
      .then((p) => {
        setProfileState((prev) => ({
          ...prev,
          first: p.firstName || prev.first,
          last: p.lastName || prev.last,
          email: p.email || prev.email,
          role: ROLE_LABEL[p.role] || p.role || '',
          adminRole: p.role || '',
          permissions: p.permissions || null,
          institutionId: p.institutionId || null,
          collegeId: p.collegeId || null,
          facultyId: p.facultyId || p.faculty?.id || null,
          facultyName: p.facultyName || p.faculty?.name || null,
          departmentId: p.departmentId || p.department?.id || null,
          departmentName: p.departmentName || p.department?.name || null,
        }));
        acadRef.current = {
          institutionId: p.institutionId,
          eventsEnabled: p.eventsEnabled,
          advertisementsEnabled: p.advertisementsEnabled,
        };
        // Real academic tree → audience options stop at department level (Trello: Remove Programme).
        departmentsApi
          .list()
          .then((depts) => {
            const opts = [{ label: 'Entire institution' }];
            const seenFac = new Set();
            (Array.isArray(depts) ? depts : []).forEach((d) => {
              if (d.facultyName && !seenFac.has(d.facultyId)) { seenFac.add(d.facultyId); opts.push({ label: d.facultyName, facultyId: d.facultyId }); }
              opts.push({ label: d.name, facultyId: d.facultyId, departmentId: d.id });

            });
            const uniq = opts.filter((o, i) => opts.findIndex((x) => x.label === o.label) === i);
            setAudienceOptions(uniq);
            audienceRef.current = uniq;
          })
          .catch((e) => toast(`Audience options failed to load: ${e.message}`));
        loadAdmins(p.institutionId);
        setPrefsState((prev) => ({
          ...prev,
          push: p.pushNotificationsEnabled ?? prev.push,
          email: p.newsEnabled ?? prev.email,
          urgent: p.announcementsEnabled ?? prev.urgent,
          digest: p.allCampusFeed ?? prev.digest,
        }));
        if (p.institutionId) {
          institutionsApi
            .list({ institutionId: p.institutionId })
            .then((institutions) => {
              const institutionRow = (Array.isArray(institutions) ? institutions : []).find((row) => row.id === p.institutionId);
              setCollegeOptions((institutionRow?.colleges || [])
                .filter((college) => college.isActive !== false)
                .map((college) => ({ id: college.id, label: college.name })));
            })
            .catch((e) => toast(`Colleges failed to load: ${e.message}`));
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

  const content = useMemo(
    () => ({
      rows: items.filter((r) => r.type !== 'Advertisement' && r.status !== 'Archived'),
      error: contentError,
      add: async (r) => {
        const requestedStatus = STATUS_TO_API[r.status] || 'Draft';
        if (requestedStatus === 'Draft' && !canCreateContentDraft(profile)) {
          const message = 'Drafts are unavailable for this account because new content is published immediately.';
          setSaveError(message);
          toast(message);
          return false;
        }
        let created;
        try {
          created = await contentApi.create(toApi(
            { ...r, type: r.type || 'News' },
            true,
            acadRef.current.institutionId,
            audienceRef.current,
            profile?.adminRole === 'CollegeAdmin' ? profile?.collegeId : null,
          ));
        } catch (e) {
          setSaveError(`Could not save: ${e.message}`);
          toast(`Could not save: ${e.message}`);
          return false;
        }

        const createdItem = fromApi(created);
        let savedItem = createdItem;
        let imageError = '';
        setItems((c) => [createdItem, ...c.filter((item) => item.id !== createdItem.id)]);
        if (r.imageFile) {
          const form = new FormData();
          form.append('file', r.imageFile);
          await mediaApi.content(created.id, form).catch((e) => { imageError = e.message; });
        }
        if (requestedStatus !== 'Draft') {
          try {
            const published = await contentApi.publishCreated(created);
            const publishedItem = fromApi(published);
            savedItem = publishedItem;
            setItems((c) => c.map((item) => item.id === created.id ? publishedItem : item));
          } catch (e) {
            const message = e.status
              ? `Draft saved, but publishing failed: ${e.message}`
              : `Draft saved, but publishing could not be confirmed. Check its status before retrying: ${e.message}`;
            const error = imageError ? `${message} Image upload also failed: ${imageError}` : message;
            setSaveError(error);
            toast(error);
            loadContent();
            return { saved: false, item: savedItem };
          }
        }
        return { saved: true, item: savedItem, imageError };
      },
      update: async (id, patch) => {
        const prev = items.find((x) => x.id === id);
        const next = { ...prev, ...patch };
        const statusOnly = Object.keys(patch).length === 1 && !!patch.status;
        let contentSaved = false;
        try {
          if (!statusOnly) {
            await contentApi.update(id, toApi(
              next,
              false,
              acadRef.current.institutionId,
              audienceRef.current,
              profile?.adminRole === 'CollegeAdmin' ? profile?.collegeId : null,
            ));
            contentSaved = true;
            if (patch.imageFile) {
              const form = new FormData();
              form.append('file', patch.imageFile);
              await mediaApi.content(id, form).catch((e) => toast(`Saved, but image upload failed: ${e.message}`));
            }
          }
          if (patch.status && patch.status !== prev?.status) {
            const updated = await contentApi.setStatus(id, STATUS_TO_API[patch.status] || patch.status);
            setItems((c) => c.map((x) => x.id === id ? fromApi(updated) : x));
          } else if (contentSaved) {
            setItems((c) => c.map((x) => x.id === id ? next : x));
          }
          return true;
        } catch (e) {
          if (contentSaved) {
            setSaveError(e.status
              ? `Changes saved, but publishing failed: ${e.message}`
              : `Changes saved, but publishing could not be confirmed. Check its status before retrying: ${e.message}`);
          } else {
            setSaveError(`Could not ${statusOnly ? 'publish' : 'save'}: ${e.message}`);
          }
          toast(`Save failed: ${e.message}`);
          loadContent();
          return false;
        }
      },
      remove: (id) =>
        contentApi
          .remove(id)
          .then(() => setItems((c) => c.filter((x) => x.id !== id)))
          .catch((e) => toast(`Delete failed: ${e.message}`)),
    }),
    [items, contentError, toast, profile, loadContent],
  );

  const events = useMemo(
    () => ({
      rows: items.filter((r) => r.type === 'Event'),
      error: contentError,
      add: (r) => content.add({ ...r, type: 'Event' }),
      update: (id, patch) => content.update(id, patch),
      remove: (id) => content.remove(id),
    }),
    [items, content, contentError],
  );

  const calendar = useMemo(
    () => ({
      rows: calendarRows,
      error: calendarError,
      add: async (r) => {
        const institutionId = acadRef.current.institutionId;
        if (!institutionId) { toast('Your account is not linked to an institution.'); return false; }
        const publishNow = r.status !== 'Draft';
        const publishedAt = new Date(`${r.date}T08:00:00Z`).toISOString();
        try {
          let saved = await calendarApi.create({ institutionId, title: r.title, academicSession: r.category || 'General', imageUrl: '', publishedAt, isOfficial: false, status: 'Draft' });
          if (publishNow) {
            await calendarApi.publish(saved.id);
            await loadCalendar();
          } else {
            setCalendarRows((rows) => [calendarFromApi(saved), ...rows]);
          }
          return true;
        } catch (e) {
          setSaveError(`Nothing was saved — the server rejected the request (${e.message}).`);
          toast(`Calendar save failed: ${e.message}`);
          return false;
        }
      },
      update: async (id, patch) => {
        const row = calendarRows.find((x) => x.id === id);
        if (!row) return false;
        const institutionId = acadRef.current.institutionId;
        const publishNow = patch.status !== 'Draft';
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
          const saved = await calendarApi.update(id, body);
          if (publishNow) {
            return publishCalendar(id);
          } else {
            setCalendarRows((rows) => rows.map((x) => x.id === id ? calendarFromApi(saved) : x));
          }
          return true;
        } catch (e) {
          setSaveError(`Nothing was saved — the server rejected the request (${e.message}).`);
          toast(`Calendar save failed: ${e.message}`);
          return false;
        }
      },
      reload: async () => {
        return loadCalendar();
      },
      // Contract §17: Lead or SuperAdmin publish a submitted calendar; reject needs a reason.
      publish: publishCalendar,
      reject: async (id, reason) => {
        if (!reason || !reason.trim()) { toast('A reason is required to reject.'); return false; }
        try {
          await calendarApi.reject(id, reason.trim());
          toast('Calendar sent back to the administrator.');
          const institutionId = acadRef.current.institutionId;
          if (institutionId) {
            const rows = await calendarApi.manage(institutionId);
            setCalendarRows((Array.isArray(rows) ? rows : []).map(calendarFromApi));
          }
          return true;
        } catch (e) { toast(`Reject failed: ${e.message}`); return false; }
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
    [calendarRows, calendarError, toast, loadCalendar, publishCalendar],
  );

  const value = {
    content, events, calendar, admins, alerts, audienceOptions, collegeOptions,
    profile, setProfile, institution, setInstitution, prefs, setPrefs, loadContent, institutionStats,
    toast, toastMsg, saveError, setSaveError,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
