import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { contentApi, emergencyApi, institutionUsersApi, statsApi } from '../src/lib/api.js'

const storage = new Map()
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key),
  },
})
globalThis.window = { location: { hash: '', reload: () => { throw new Error('Unexpected reload') } } }

beforeEach(() => {
  storage.clear()
  localStorage.setItem('cu-school-token', 'access')
  localStorage.setItem('cu-school-refresh', 'refresh')
  localStorage.setItem('cu-school-profile', '{"role":"FacultyAdmin"}')
  window.location.hash = ''
})

test('permission denials do not refresh or clear the session', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 403 }))
  for (const request of [
    () => contentApi.create({ title: 'News' }),
    () => contentApi.setStatus('id', 'Published'),
    () => emergencyApi.send({ title: 'Alert' }),
  ]) {
    await assert.rejects(request, { status: 403, message: 'Request failed (403)' })
  }
  assert.equal(fetch.mock.callCount(), 3)
  assert.equal(localStorage.getItem('cu-school-token'), 'access')
  assert.equal(localStorage.getItem('cu-school-refresh'), 'refresh')
  assert.equal(localStorage.getItem('cu-school-profile'), '{"role":"FacultyAdmin"}')
  assert.equal(window.location.hash, '')
})

test('an expired session still refreshes and retries after a 401', async (t) => {
  const requests = []
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    requests.push({ path, authorization: options.headers.Authorization })
    if (requests.length === 1) return new Response(null, { status: 401 })
    if (requests.length === 2) {
      return Response.json({ accessToken: 'new-access', refreshToken: 'new-refresh' })
    }
    return Response.json({ id: 'created' })
  })

  assert.deepEqual(await contentApi.create({ title: 'News' }), { id: 'created' })
  assert.deepEqual(requests, [
    { path: '/api/v1/content/json', authorization: 'Bearer access' },
    { path: '/api/v1/auth/refresh', authorization: undefined },
    { path: '/api/v1/content/json', authorization: 'Bearer new-access' },
  ])
  assert.equal(localStorage.getItem('cu-school-refresh'), 'new-refresh')
})

test('publishing uses the created status and avoids redundant requests', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ id: 'draft', status: 'Published' }))
  const published = { id: 'live', status: 'Published' }
  assert.deepEqual(await contentApi.publishCreated(published), published)
  assert.equal(fetch.mock.callCount(), 0)

  assert.deepEqual(await contentApi.publishCreated({ id: 'draft', status: 'Draft' }), { id: 'draft', status: 'Published' })
  assert.equal(fetch.mock.callCount(), 1)
  assert.equal(fetch.mock.calls[0].arguments[0], '/api/v1/content/draft/status')
  assert.equal(fetch.mock.calls[0].arguments[1].method, 'PATCH')
  assert.deepEqual(JSON.parse(fetch.mock.calls[0].arguments[1].body), { status: 'Published' })
})

test('a failed publish of a newly created draft is surfaced', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 403 }))
  await assert.rejects(() => contentApi.publishCreated({ id: 'draft', status: 'Draft' }), { status: 403 })
})

test('institution registrations request totals by role without limiting them to active users', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ totalCount: 0 }))
  await institutionUsersApi.list({ role: 'Student', page: 1, pageSize: 1 })
  await institutionUsersApi.list({ role: 'Staff', page: 1, pageSize: 1 })
  await statsApi.registrationsByDepartment()
  await statsApi.weeklyActiveStudents()
  assert.deepEqual(fetch.mock.calls.map((call) => call.arguments[0]), [
    '/api/v1/institution/users?role=Student&page=1&pageSize=1',
    '/api/v1/institution/users?role=Staff&page=1&pageSize=1',
    '/api/v1/institution/stats/registrations-by-department',
    '/api/v1/institution/stats/weekly-active-students',
  ])
})
