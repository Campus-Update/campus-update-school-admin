const normalizeAudienceName = (value) => String(value || '').trim().toLowerCase();

export function getAudienceRole(profile) {
  const role = String(profile?.adminRole || profile?.role || '').toLowerCase();
  if (role.includes('department') || role.includes('dept')) return 'department';
  if (role.includes('faculty')) return 'faculty';
  // Trello: Entire College / Specific Faculty / Specific Department belong to College Admin only.
  if (role.includes('college')) return 'college';
  return 'institution';
}

export function canCreateContentDraft(profile) {
  return getAudienceRole(profile) === 'institution';
}

export function getAudienceOptions(profile, options) {
  const departments = options.filter((option) => option.departmentId && !option.programmeId);
  const faculties = options.filter((option) => option.facultyId && !option.departmentId);
  const assignedDepartment = departments.find((option) => (
    (profile?.departmentId && String(option.departmentId) === String(profile.departmentId))
    || normalizeAudienceName(option.label) === normalizeAudienceName(profile?.departmentName || profile?.department)
  )) || null;
  const assignedFaculty = faculties.find((option) => (
    (profile?.facultyId && String(option.facultyId) === String(profile.facultyId))
    || normalizeAudienceName(option.label) === normalizeAudienceName(profile?.facultyName || profile?.faculty)
  )) || null;
  const assignedFacultyId = profile?.facultyId || assignedDepartment?.facultyId || assignedFaculty?.facultyId;
  const scopedDepartments = assignedFacultyId
    ? departments.filter((option) => String(option.facultyId) === String(assignedFacultyId))
    : profile?.facultyName
      ? departments.filter((option) => normalizeAudienceName(option.facultyName) === normalizeAudienceName(profile.facultyName))
      : [];

  return {
    college: options.find((option) => option.label === 'Entire institution') || { label: 'Entire institution' },
    faculties,
    departments,
    assignedFaculty,
    assignedDepartment,
    scopedDepartments,
  };
}
