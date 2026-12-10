/* Copyright (c) 2012-2020 Richard Rodger and other contributors, MIT License. */
'use strict'

const { encrypt_pass } = require('./cmd_encrypt.js')

// Compare a proposed plain text password with a stored hash. This is the
// implementation behind hook:password,cmd:pass; login_user calls it directly
// so that the plain text is not forwarded as a new message (issue #123).
async function check_pass(seneca, msg, ctx) {
  var proposed = msg.proposed // proposed plain text
  var pass = msg.pass // password hash
  var salt = msg.salt

  var res = await encrypt_pass(seneca, { pass: proposed, salt: salt }, ctx)

  var ok = res.ok && res.pass === pass

  return ok
    ? { ok: true }
    : {
        ok: false,
        why: res.ok ? 'no-match' : res.why,
        details: res.details || {},
      }
}

module.exports = (ctx) => {
  return async function cmd_pass(msg) {
    // The message action stays available for direct callers. It is not on
    // the path of login any more, so an override of this hook no longer
    // changes how login_user verifies a password.
    return check_pass(this, msg, ctx)
  }
}

module.exports.check_pass = check_pass
