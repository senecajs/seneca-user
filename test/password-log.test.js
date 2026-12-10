/* Copyright (c) 2026 Richard Rodger and other contributors, MIT License. */
'use strict'

// Measurement for issue #123: how many debug log lines carry the plain text
// password for one register and one login.
//
// Core redaction is switched off in the first test so that the count is the
// raw one from the issue: seneca 3.38 had no redactor, and the plugin's own
// contribution is what this issue is about. The second test keeps core
// redaction on, which is the default in seneca 4.

const { test } = require('node:test')
const Assert = require('node:assert')

const Seneca = require('seneca')

const PASS = 'canary-1Xz-7731-pw'

async function run_register_login(options) {
  const entries = []

  const seneca = Seneca({
    legacy: false,
    ...options,
    log: {
      level: 'debug',
      logger: (entry) => entries.push(entry),
    },
  })
    .use('@seneca/entity')
    .use('../user', { test: true, password: { minlen: 3 } })

  await seneca.ready()

  const reg = await seneca.post('sys:user,register:user', {
    handle: 'canary',
    email: 'canary@example.com',
    pass: PASS,
  })
  Assert.equal(reg.ok, true)

  const login = await seneca.post('sys:user,login:user', {
    handle: 'canary',
    pass: PASS,
  })
  Assert.equal(login.ok, true)
  Assert.equal(login.why, 'pass')

  await seneca.close()

  const text = entries.map((entry) => JSON.stringify(entry)).join('\n')
  const count = text.split(PASS).length - 1

  const patterns = [
    ...new Set(
      entries
        .filter((entry) => JSON.stringify(entry).includes(PASS))
        .map((entry) => entry.pattern),
    ),
  ].sort()

  return { count, patterns }
}

test('password log count: plugin adds no lines', async () => {
  const { count, patterns } = await run_register_login({
    redact: { active: false },
  })

  console.log('PASSWORD OCCURRENCES:', count, 'in patterns:', patterns)

  // The four remaining lines are the core's own act IN/OUT entries for the
  // two inbound messages, which no plugin can redact.
  Assert.equal(count, 4)
  Assert.deepEqual(patterns, ['login:user,sys:user', 'register:user,sys:user'])
})

test('password log count: nothing under core redaction', async () => {
  const { count, patterns } = await run_register_login({})

  console.log('PASSWORD OCCURRENCES WITH REDACTION:', count, patterns)

  Assert.equal(count, 0)
})
