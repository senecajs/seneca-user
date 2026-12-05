/* Copyright (c) 2020 Richard Rodger and other contributors, MIT License */
'use strict'

const { test, after } = require('node:test')
const assert = require('node:assert/strict')

const Seneca = require('seneca')

var User = require('..')
var Hasher = require('../lib/hasher')
var intern = User.intern

// The password hasher runs in a child process, which keeps this test process
// alive while it runs. The tests here do not close their Seneca instances, so
// stop it after the last test.
after(() => Hasher.close())

// The default options as Seneca resolves them from the defaults shape.
function default_options() {
  return Seneca.valid(User.defaults({ valid: Seneca.valid }))({})
}

test('make_seneca', async () => {
  var si = await make_seneca()
  assert.ok(null != si)
  await si.close()
})

test('make_handle', async () => {
  var h0 = intern.make_handle()
  assert.equal(typeof h0, 'string')
  assert.equal(h0.length, 12)
  assert.ok(null != h0.match(/^[a-z]+$/))
})

test('ensure_handle', async () => {
  var opts0 = default_options()

  var msg0 = { handle: 'foo' }
  assert.equal(intern.ensure_handle(msg0, opts0), 'foo')

  // downcasing
  var ud0D = { handle: 'Foo' }
  assert.equal(intern.ensure_handle(ud0D, opts0), 'foo')

  var ud1 = { handle: 'foo' }
  assert.equal(intern.ensure_handle(ud1, opts0), 'foo')

  var ud2 = { email: 'foo@example.com' }
  assert.ok(intern.ensure_handle(ud2, opts0).startsWith('foo'))

  var opts1 = Seneca.util.deep({}, default_options(), {
    handle: { downcase: false },
  })

  var ud6 = { handle: 'Foo' }
  assert.equal(intern.ensure_handle(ud6, opts1), 'Foo')
})

test('fix_nick_handle', async () => {
  var o = { handle: { downcase: true } }

  assert.equal(intern.fix_nick_handle(null, o), null)
  assert.deepEqual(intern.fix_nick_handle({}, o), {})

  assert.deepEqual(intern.fix_nick_handle({ handle: 'foo' }, o), {
    handle: 'foo',
  })
  assert.deepEqual(
    intern.fix_nick_handle({ user_data: { handle: 'foo' } }, o),
    {
      user_data: { handle: 'foo' },
    },
  )
  assert.deepEqual(intern.fix_nick_handle({ user: { handle: 'foo' } }, o), {
    user: { handle: 'foo' },
  })
  assert.deepEqual(intern.fix_nick_handle({ q: { handle: 'foo' } }, o), {
    q: { handle: 'foo' },
  })

  assert.deepEqual(intern.fix_nick_handle({ nick: 'foo' }, o), {
    handle: 'foo',
  })
  assert.deepEqual(intern.fix_nick_handle({ nick: 'Foo' }, o), {
    handle: 'foo',
  })
  assert.deepEqual(intern.fix_nick_handle({ user_data: { nick: 'foo' } }, o), {
    user_data: { handle: 'foo' },
  })
  assert.deepEqual(intern.fix_nick_handle({ user: { nick: 'foo' } }, o), {
    user: { handle: 'foo' },
  })
  assert.deepEqual(
    intern.fix_nick_handle({ user: { nick: 'bar', handle: 'foo' } }, o),
    { user: { handle: 'foo' } },
  )
  assert.deepEqual(intern.fix_nick_handle({ q: { nick: 'foo' } }, o), {
    q: { handle: 'foo' },
  })

  assert.deepEqual(intern.fix_nick_handle({ user_data: {} }, o), {
    user_data: {},
  })
  assert.deepEqual(intern.fix_nick_handle({ user: {} }, o), { user: {} })
  assert.deepEqual(intern.fix_nick_handle({ q: {} }, o), { q: {} })

  var o2 = { handle: { downcase: false } }
  assert.deepEqual(intern.fix_nick_handle({ nick: 'Foo' }, o2), {
    handle: 'Foo',
  })
  assert.deepEqual(intern.fix_nick_handle({ user: { nick: 'Foo' } }, o2), {
    user: { handle: 'Foo' },
  })
  assert.deepEqual(intern.fix_nick_handle({ user_data: { nick: 'Foo' } }, o2), {
    user_data: { handle: 'Foo' },
  })
  assert.deepEqual(intern.fix_nick_handle({ q: { nick: 'Foo' } }, o2), {
    q: { handle: 'Foo' },
  })
})

test('find_user', async () => {
  var si = make_seneca()

  var alice = await si.post('sys:user,register:user', {
    user_data: {
      handle: 'alice',
      foo: 1,
    },
  })
  assert.equal(alice.ok, true)

  var bob = await si.post('sys:user,register:user', {
    user_data: {
      handle: 'bob',
      foo: 1,
      bar: 2,
    },
  })
  assert.equal(bob.ok, true)

  var ctx = intern.make_ctx({}, default_options())

  var msg0 = { handle: 'alice' }
  var found = await intern.find_user(si, msg0, ctx)
  assert.equal(found.ok, true)
  assert.equal(found.user.handle, 'alice')
  assert.deepEqual(found.user.data$(), {
    entity$: {
      base: 'sys',
      name: 'user',
      zone: undefined,
    },
    handle: 'alice',
    id: alice.user.id,
    active: true,
    name: 'alice',
  })
  assert.equal(found.why, undefined)

  var msg1 = { handle: 'bob' }
  found = await intern.find_user(si, msg1, ctx)
  assert.equal(found.ok, true)
  assert.equal(found.user.handle, 'bob')
  assert.deepEqual(found.user.data$(), {
    entity$: {
      base: 'sys',
      name: 'user',
      zone: undefined,
    },
    handle: 'bob',
    id: bob.user.id,
    active: true,
    name: 'bob',
  })
  assert.equal(found.why, undefined)

  var msg2 = { handle: 'not-bob' }
  found = await intern.find_user(si, msg2, ctx)
  assert.equal(found.ok, false)
  assert.equal(found.user, null)
  assert.equal(found.why, 'user-not-found')

  var msg3 = { q: { foo: 1 } }
  found = await intern.find_user(si, msg3, ctx)
  assert.equal(found.ok, false)
  assert.equal(found.user, null)
  assert.equal(found.why, 'multiple-matching-users')

  var msg4 = {}
  found = await intern.find_user(si, msg4, ctx)
  assert.equal(found.ok, false)
  assert.equal(found.user, null)
  assert.equal(found.why, 'no-user-query')

  // unique field works
  var msg5 = { q: { bar: 2 } }
  found = await intern.find_user(si, msg5, ctx)
  assert.equal(found.ok, true)
  assert.equal(found.user.handle, 'bob')

  // nobody matches
  var msg5 = { q: { 'not-a-field': 3 } }
  found = await intern.find_user(si, msg5, ctx)
  assert.equal(found.ok, false)
  assert.equal(found.why, 'user-not-found')

  // by id
  var msg6 = { id: alice.user.id }
  var found = await intern.find_user(si, msg6, ctx)
  assert.equal(found.ok, true)
  contains(alice.user.data$(), found.user.data$())
  assert.equal(found.why, undefined)

  // by user
  var msg7 = { user: alice.user }
  var found = await intern.find_user(si, msg7, ctx)
  assert.equal(found.ok, true)
  assert.deepEqual(alice.user.data$(), found.user.data$())
  assert.equal(found.why, undefined)

  // by user as query
  var msg8 = { user: alice.user.data$(false) }
  var found = await intern.find_user(si, msg8, ctx)
  assert.equal(found.ok, true)
  contains(alice.user.data$(), found.user.data$())
  assert.equal(found.why, undefined)
})

test('make_login', async () => {
  var si = await make_seneca().ready()

  var alice = await si.post('sys:user,register:user', {
    user_data: {
      handle: 'alice',
      email: 'alice@example.com',
    },
  })

  // onetime login
  var spec = {
    seneca: si,
    user: alice.user,
    ctx: intern.make_ctx({}, si.find_plugin('user').options),
    why: 'onetime-test-0',
    login_data: { foo: 1 },
    onetime: true,
  }

  var login = await intern.make_login(spec)
  contains(login.data$(), {
    entity$: { zone: undefined, base: 'sys', name: 'login' },
    foo: 1,
    handle: 'alice',
    email: 'alice@example.com',
    user_id: alice.user.id,
    active: true,
    why: 'onetime-test-0',
    onetime_active: true,
  })

  assert.equal(typeof login.token, 'string')
  assert.ok(login.token.length > 31)
  //token: '252f1fb7-9725-4994-99c0-25054b95c36a',

  assert.equal(typeof login.when, 'string')
  assert.ok(login.when.length > 22)
  //when: '2020-02-16T12:32:45.303Z',

  assert.equal(typeof login.onetime_token, 'string')
  assert.ok(login.onetime_token.length > 31)
  //onetime_token: '9dfbcfb4-6aaf-4abd-9b12-959c9192a0c8',

  assert.equal(typeof login.onetime_expiry, 'number')
  assert.ok(login.onetime_expiry > Date.now())
  //onetime_expiry: 1581857265303,

  // auto login
  spec = {
    seneca: si,
    user: alice.user,
    ctx: intern.make_ctx({}, si.find_plugin('user').options),
    why: 'auto-test-0',
  }

  var login = await intern.make_login(spec)
  contains(login.data$(), {
    entity$: { zone: undefined, base: 'sys', name: 'login' },
    handle: 'alice',
    email: 'alice@example.com',
    user_id: alice.user.id,
    active: true,
    why: 'auto-test-0',
  })
  assert.ok(null == login.onetime_active)
})

test('build_pass_fields', async () => {
  var si = make_seneca()

  var ctx = intern.make_ctx({}, default_options())

  var msg0 = { pass: 'abcabcabc' }
  var pf0 = await intern.build_pass_fields(si, msg0, ctx)
  assert.equal(pf0.ok, true)
  assert.ok(pf0.fields.pass.length > 32)
  assert.ok(pf0.fields.salt.length > 16)

  var msg1 = { pass: 'abc' }
  var pf1 = await intern.build_pass_fields(si, msg1, ctx)
  assert.deepEqual(pf1, {
    ok: false,
    why: 'password-too-short',
    details: { password_length: 3, minimum: 8 },
  })

  var msg2 = { pass: 'abcabcabc' }
  var pf2 = await intern.build_pass_fields(si, msg2, ctx)
  assert.equal(pf2.ok, true)
  assert.ok(pf2.fields.pass.length > 32)
  assert.ok(pf2.fields.salt.length > 16)
  assert.notEqual(pf2.fields.salt, pf0.fields.salt)
  assert.notEqual(pf2.fields.pass, pf0.fields.pass) // as salts differ

  var msg3 = { pass: 'abcabcabc', salt: 'foo' }
  var pf3 = await intern.build_pass_fields(si, msg3, ctx)
  assert.equal(pf3.ok, true)

  var msg4 = { pass: 'abcabcabc', salt: 'foo' }
  var pf4 = await intern.build_pass_fields(si, msg4, ctx)
  assert.equal(pf4.ok, true)

  assert.equal(pf3.fields.salt, pf4.fields.salt)
  assert.equal(pf3.fields.pass, pf4.fields.pass)

  var msg5 = { pass: 'abcabcabc', repeat: 'abcabcabc' }
  var pf5 = await intern.build_pass_fields(si, msg5, ctx)
  assert.equal(pf5.ok, true)

  var msg6 = { pass: 'abcabcabc', repeat: 'xyzxyzxyz' }
  var pf6 = await intern.build_pass_fields(si, msg6, ctx)
  assert.deepEqual(pf6, {
    ok: false,
    why: 'repeat-password-mismatch',
  })
})

test('load_user_field', () => {
  assert.deepEqual(intern.load_user_fields({}), { q: { fields$: [] } })
  assert.deepEqual(intern.load_user_fields({ a: 1 }), {
    a: 1,
    q: { fields$: [] },
  })
  assert.deepEqual(intern.load_user_fields({ a: 1 }), {
    a: 1,
    q: { fields$: [] },
  })
  assert.deepEqual(intern.load_user_fields({ a: 1 }, null), {
    a: 1,
    q: { fields$: [] },
  })
  assert.deepEqual(intern.load_user_fields({ a: 1 }, ''), {
    a: 1,
    q: { fields$: [] },
  })
  assert.deepEqual(intern.load_user_fields({ a: 1 }, 1), {
    a: 1,
    q: { fields$: [] },
  })
  assert.deepEqual(intern.load_user_fields({ a: 1 }, 'x'), {
    a: 1,
    q: { fields$: ['x'] },
  })
  assert.deepEqual(intern.load_user_fields({ a: 1 }, 'x', 'y'), {
    a: 1,
    q: { fields$: ['x', 'y'] },
  })
  assert.deepEqual(intern.load_user_fields({ a: 1 }, ['x', 'y']), {
    a: 1,
    q: { fields$: ['x', 'y'] },
  })
  assert.deepEqual(intern.load_user_fields({ a: 1 }, 'x', ['y', 'z']), {
    a: 1,
    q: { fields$: ['x', 'y', 'z'] },
  })

  assert.deepEqual(intern.load_user_fields({ a: 1, q: {} }, 'x', ['y', 'z']), {
    a: 1,
    q: { fields$: ['x', 'y', 'z'] },
  })
  assert.deepEqual(
    intern.load_user_fields({ a: 1, q: { k: 1 } }, 'x', ['y', 'z']),
    { a: 1, q: { k: 1, fields$: ['x', 'y', 'z'] } },
  )

  assert.deepEqual(
    intern.load_user_fields({ a: 1, q: { fields$: [] } }, 'x', ['y', 'z']),
    { a: 1, q: { fields$: ['x', 'y', 'z'] } },
  )
  assert.deepEqual(
    intern.load_user_fields({ a: 1, q: { k: 1, fields$: [] } }, 'x', [
      'y',
      'z',
    ]),
    { a: 1, q: { k: 1, fields$: ['x', 'y', 'z'] } },
  )

  assert.deepEqual(
    intern.load_user_fields({ a: 1, q: { fields$: ['q'] } }, 'x', ['y', 'z']),
    { a: 1, q: { fields$: ['q', 'x', 'y', 'z'] } },
  )
  assert.deepEqual(
    intern.load_user_fields({ a: 1, q: { k: 1, fields$: ['q'] } }, 'x', [
      'y',
      'z',
    ]),
    { a: 1, q: { k: 1, fields$: ['q', 'x', 'y', 'z'] } },
  )

  assert.deepEqual(
    intern.load_user_fields({ a: 1, q: { fields$: ['q', 'x'] } }, 'x', [
      'y',
      'z',
    ]),
    { a: 1, q: { fields$: ['q', 'x', 'y', 'z'] } },
  )
  assert.deepEqual(
    intern.load_user_fields({ a: 1, q: { k: 1, fields$: ['q', 'x'] } }, 'x', [
      'y',
      'z',
    ]),
    { a: 1, q: { k: 1, fields$: ['q', 'x', 'y', 'z'] } },
  )
})

test('valid_handle', async () => {
  var si = make_seneca()

  await si.ready()

  var ctx = intern.make_ctx({}, si.find_plugin('user').options)

  // console.dir(ctx)

  // naughty naughty
  assert.deepEqual(await intern.valid_handle(si, '\x73\x68\x69\x74', ctx), {
    ok: false,
    why: 'disallowed',
    details: {
      handle_base64: 'c2hpdA==',
    },
  })

  assert.deepEqual(await intern.valid_handle(si, 'guest', ctx), {
    ok: false,
    why: 'reserved',
    details: {
      handle: 'guest',
    },
  })

  assert.deepEqual(await intern.valid_handle(si, 'aa', ctx), {
    ok: false,
    why: 'handle-too-short',
    details: {
      handle: 'aa',
      handle_length: 2,
      minimum: 3,
    },
  })

  assert.deepEqual(await intern.valid_handle(si, '0123456789123456', ctx), {
    ok: false,
    why: 'handle-too-long',
    details: {
      handle: '0123456789123456',
      handle_length: 16,
      maximum: 15,
    },
  })

  assert.deepEqual(await intern.valid_handle(si, 'aaa', ctx), {
    handle: 'aaa',
    ok: true,
  })

  assert.deepEqual(await intern.valid_handle(si, '012345678912345', ctx), {
    handle: '012345678912345',
    ok: true,
  })

  assert.deepEqual(await intern.valid_handle(si, null, ctx), {
    ok: false,
    why: 'not-string',
    details: {
      handle: null,
    },
  })

  assert.deepEqual(await intern.valid_handle(si, {}, ctx), {
    ok: false,
    why: 'not-string',
    details: {
      handle: {},
    },
  })

  assert.deepEqual(await intern.valid_handle(si, 'AAA', ctx), {
    handle: 'aaa',
    ok: true,
  })

  assert.deepEqual(await intern.valid_handle(si, '***', ctx), {
    ok: false,
    why: 'invalid-chars',
    details: { handle: '***' },
  })

  var ctx0 = ctx
  ctx0.options = si.util.deep({}, ctx.options, {
    handle: {
      must_match: (handle) => handle.match(/^[A-Za-z0-9_]+$/),
      downcase: false,
    },
  })
  assert.deepEqual(await intern.valid_handle(si, 'AAA', ctx0), {
    handle: 'AAA',
    ok: true,
  })
})

test('valid_email', async () => {
  var si = make_seneca()

  await si.ready()

  var ctx = intern.make_ctx({}, si.find_plugin('user').options)

  assert.deepEqual(await intern.valid_email(si, 'aaa@example.com', ctx), {
    ok: true,
    email: 'aaa@example.com',
    why: null,
  })

  assert.deepEqual(await intern.valid_email(si, 'example.com', ctx), {
    ok: false,
    email: 'example.com',
    why: 'email-invalid-format',
  })

  var alice = await si.post('sys:user,register:user', {
    email: 'alice@example.com',
  })

  assert.deepEqual(await intern.valid_email(si, 'alice@example.com', ctx), {
    ok: false,
    email: 'alice@example.com',
    why: 'email-exists',
  })
})

test('normalize_user_data', async () => {
  var si = await make_seneca().ready()
  var ctx = intern.make_ctx({}, si.find_plugin('user').options)

  var nud = (x) => intern.normalize_user_data(x, ctx)

  // convenience field
  var r0 = { name: 'a' }
  assert.deepEqual(nud({ name: 'a' }), r0)
  assert.deepEqual(nud({ user: { name: 'a' } }), r0)
  assert.deepEqual(nud({ user_data: { name: 'a' } }), r0)
  assert.deepEqual(nud({ name: 'a', user_data: { name: 'c' } }), r0)
  assert.deepEqual(nud({ user: { name: 'b' }, user_data: { name: 'a' } }), r0)
  assert.deepEqual(
    nud({ name: 'a', user: { name: 'b' }, user_data: { name: 'c' } }),
    r0,
  )
  assert.deepEqual(nud({ name: 'a', email: void 0 }), r0)

  // normal field
  var r1a = { foo: 1 }
  var r1b = {}
  assert.deepEqual(nud({ foo: 3 }), r1b)
  assert.deepEqual(nud({ user: { foo: 1 } }), r1a)
  assert.deepEqual(nud({ user_data: { foo: 1 } }), r1a)
  assert.deepEqual(nud({ foo: 2, user_data: { foo: 1 } }), r1a)
  assert.deepEqual(nud({ user: { foo: 2 }, user_data: { foo: 1 } }), r1a)
  assert.deepEqual(
    nud({ foo: 3, user: { foo: 2 }, user_data: { foo: 1 } }),
    r1a,
  )
  assert.deepEqual(nud({ foo: 3, bar: undefined }), r1b)
  assert.deepEqual(nud({ user: { foo: 1, bar: undefined } }), r1a)

  // pass field
  var r2 = { pass: 'a' }
  assert.deepEqual(nud({ pass: 'a' }), r2)
  assert.deepEqual(nud({ user: { pass: 'a' } }), r2)
  assert.deepEqual(nud({ user_data: { pass: 'a' } }), r2)
  assert.deepEqual(nud({ pass: 'a', user_data: { pass: 'c' } }), r2)
  assert.deepEqual(nud({ user: { pass: 'b' }, user_data: { pass: 'a' } }), r2)
  assert.deepEqual(
    nud({ pass: 'a', user: { pass: 'b' }, user_data: { pass: 'c' } }),
    r2,
  )

  // password -> pass
  var r3 = { pass: 'a' }
  assert.deepEqual(nud({ password: 'a' }), r3)
  assert.deepEqual(nud({ user: { password: 'a' } }), r3)
  assert.deepEqual(nud({ user_data: { password: 'a' } }), r3)
  assert.deepEqual(nud({ password: 'a', user_data: { password: 'c' } }), r3)
  assert.deepEqual(
    nud({ user: { password: 'b' }, user_data: { password: 'a' } }),
    r3,
  )
  assert.deepEqual(
    nud({
      password: 'a',
      user: { password: 'b' },
      user_data: { password: 'c' },
    }),
    r3,
  )
  assert.deepEqual(nud({ password: 'b', pass: 'a' }), r3)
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

function make_seneca() {
  var seneca = Seneca({ legacy: false })
    .test()
    .quiet()
    .use('@seneca/entity')
    .use('../user')
  return seneca
}
