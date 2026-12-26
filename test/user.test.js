/* Copyright (c) 2019-2020 Richard Rodger and other contributors, MIT License */
'use strict'

const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const Util = require('node:util')

const Seneca = require('seneca')
const Plugin = require('..')
const Hasher = require('../lib/hasher')

const Shared = require('./shared')

// Password tests start the hasher child process; stop it so the run exits.
after(() => Hasher.close())

test('happy', async () => {
  var si = Shared.make_seneca()
  await si.ready()
  assert.ok(null != si.find_plugin('user'))

  // double load works
  si.use('../user')
  await si.ready()
  assert.ok(null != si.find_plugin('user'))
})

test('redact-repeat', async () => {
  var si = Seneca({ legacy: false, redact: { keys: ['badge'] } })
    .test()
    .quiet()
    .use('@seneca/entity')
    .use('../user')
    .use('../user')
  await si.ready()
  assert.deepEqual(si.options().redact.keys, ['badge', 'repeat'])

  si.add('sys:user,change:pass', function (msg, reply) {
    reply(new Error('change-failed'))
  })

  var logs = []
  si.on('log', (entry) => logs.push(Util.inspect(entry, { depth: null })))
  await assert.rejects(
    si.post('sys:user,change:pass', {
      pass: 'open-sesame',
      repeat: 'open-sesame',
      badge: 'open-sesame',
      user_data: { repeat: 'open-sesame' },
      handle: 'alice',
    }),
    /change-failed/,
  )

  var text = logs.join('\n')
  assert.ok(text.includes('alice'))
  assert.ok(!text.includes('open-sesame'))
})

test('export', async () => {
  var si = Shared.make_seneca()
  await si.ready()

  var find_user = si.export('user/find_user')
  assert.equal(typeof find_user, 'function')

  var alice = await si.post('sys:user,register:user', {
    handle: 'alice',
  })

  assert.equal(alice.ok, true)
  assert.equal(alice.user.handle, 'alice')

  var found = await find_user(si, { handle: 'alice' })
  assert.equal(found.ok, true)
  assert.ok(null == found.why)
  contains(alice.user.data$(), found.user.data$())

  found = await find_user(
    si,
    { handle: 'alice' },
    { standard_user_fields: ['name'] },
  )
  assert.equal(found.ok, true)
  assert.ok(null == found.why)
  assert.ok(null == found.user.handle)
  contains(alice.user.data$(), found.user.data$())
})

test('bad-data', async () => {
  var si = Shared.make_seneca()
  await si.ready()

  var bad_login0 = await si
    .entity('sys/login')
    .data$({ token: 'bad0', active: true, user_id: 'not-a-user' })
    .save$()

  var out = await si.post('sys:user,auth:user', { token: 'bad0' })

  assert.deepEqual(out, {
    login_id: bad_login0.id,
    ok: false,
    token: 'bad0',
    why: 'user-not-found',
  })
})

test('legacy-data', async () => {
  var si = Shared.make_seneca()
  await si.ready()

  var alice = await si.post('sys:user,register:user', {
    handle: 'alice',
  })

  var legacy_login0 = await si
    .entity('sys/login')
    .data$({ token: 'al0', handle: 'alice', active: true, user: alice.user.id })
    .save$()

  var out = await si.post('sys:user,auth:user', { token: 'al0' })

  assert.equal(out.ok, true)
  contains(out.user, { handle: 'alice' })
  contains(out.login, { token: 'al0', handle: 'alice' })
})

test('login-reply-no-credentials', async () => {
  var si = Shared.make_seneca()
  await si.ready()

  var registered = await si.post('sys:user,register:user', {
    handle: 'alice',
    email: 'alice@example.com',
    pass: 'secret-pass',
  })
  assert.equal(registered.ok, true)

  var out = await si.post('sys:user,login:user', {
    handle: 'alice',
    pass: 'secret-pass',
  })
  assert.equal(out.ok, true)

  assert.equal(out.user.pass, undefined, 'login reply must not carry pass')
  assert.equal(out.user.salt, undefined, 'login reply must not carry salt')

  // Control: the login reply still carries the user's identity.
  assert.equal(out.user.id, registered.user.id)
  assert.equal(out.user.email, 'alice@example.com')

  await si.close()
})

test('handle-sanitize', async () => {
  var si = Shared.make_seneca()
  await si.ready()

  var opts = si.find_plugin('user').options
  var sanitize = opts.handle.sanitize

  assert.equal(sanitize('alice.anderson'), 'alice_anderson')
})

test('array-options', async () => {
  var make = (options) =>
    Seneca({ legacy: false })
      .test()
      .quiet()
      .use('@seneca/entity')
      .use('../user', options)
      .ready()

  // defaults
  var si = await make({})
  var opts = si.find_plugin('user').options
  assert.deepEqual(opts.handle.reserved, ['guest', 'visitor'])
  assert.deepEqual(opts.fields.standard, [
    'handle',
    'email',
    'name',
    'active',
    'profile',
  ])
  await si.close()

  // a longer list replaces the default list
  si = await make({ handle: { reserved: ['guest', 'visitor', 'admin'] } })
  opts = si.find_plugin('user').options
  assert.deepEqual(opts.handle.reserved, ['guest', 'visitor', 'admin'])
  var admin = await si.post('sys:user,register:user', { handle: 'admin' })
  contains(admin, { ok: false, why: 'reserved' })
  await si.close()

  // an empty list reserves nothing
  si = await make({ handle: { reserved: [] } })
  opts = si.find_plugin('user').options
  assert.deepEqual(opts.handle.reserved, [])
  var guest = await si.post('sys:user,register:user', { handle: 'guest' })
  assert.equal(guest.ok, true)
  assert.equal(guest.user.handle, 'guest')
  await si.close()

  // a shorter list is not filled up from the default list
  si = await make({ fields: { standard: ['handle'] } })
  opts = si.find_plugin('user').options
  assert.deepEqual(opts.fields.standard, ['handle'])
  await si.post('sys:user,register:user', { handle: 'alice' })
  var found = await si.post('sys:user,get:user', { handle: 'alice' })
  assert.equal(found.ok, true)
  assert.equal(found.user.handle, 'alice')
  assert.ok(null == found.user.name)
  await si.close()
})

// @hapi/code's include on an object: every key of the expected object is
// present, with a deep strict equal value.
function contains(actual, expected) {
  assert.partialDeepStrictEqual(actual, expected)
  for (const key of Object.keys(expected)) {
    if (null != expected[key] && 'object' === typeof expected[key]) {
      assert.deepEqual(actual[key], expected[key])
    }
  }
}
