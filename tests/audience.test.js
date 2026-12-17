import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getAudienceRole } from '../src/campus-update/lib/audience.js'

test('the current API role takes precedence over stale display labels', () => {
  assert.equal(getAudienceRole({ adminRole: 'CollegeAdmin', role: 'Faculty administrator' }), 'college')
  assert.equal(getAudienceRole({ adminRole: 'FacultyAdmin', role: 'Department administrator' }), 'faculty')
  assert.equal(getAudienceRole({ adminRole: 'LeadSchoolAdmin', role: 'Faculty administrator' }), 'institution')
  assert.equal(getAudienceRole({ role: 'Department administrator' }), 'department')
})
