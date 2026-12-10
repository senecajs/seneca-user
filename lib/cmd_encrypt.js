/* Copyright (c) 2012-2020 Richard Rodger and other contributors, MIT License. */
'use strict'

const Hasher = require('./hasher.js')

// Hash a plain text password. This is the implementation behind
// hook:password,cmd:encrypt. Actions that already hold the password call it
// directly: the plain text must not become a new message, because every
// message is a debug log line (issue #123).
async function encrypt_pass(seneca, msg, ctx) {
  const options = ctx.options

  var salt = msg.salt || options.generate_salt(options)
  var pass = null != msg.password ? msg.password : msg.pass
  var pepper = options.pepper
  var rounds = null == msg.rounds ? options.rounds : msg.rounds
  var fail = true === msg.fail ? true : false

  if (null == pass) {
    return seneca.fail('no_pass', {})
  }

  if (pass.length < options.password.minlen) {
    return {
      ok: false,
      why: 'password-too-short',
      details: {
        password_length: pass.length,
        minimum: options.password.minlen,
      },
    }
  }

  // TODO: use a queue to rate limit
  return new Promise((resolve, reject) => {
    Hasher(
      seneca,
      {
        fail: fail,
        test: options.test,
        src: pepper + pass + salt,
        rounds: rounds,
      },
      function (err, out) {
        if (err) {
          return reject(err)
        } else {
          return resolve({ ok: !err, pass: out.hash, salt: salt })
        }
      },
    )
  })
}

module.exports = (ctx) => {
  return async function cmd_encrypt(msg) {
    // The message action stays available for direct callers. It is not on
    // the path of register, change or login any more, so an override of
    // this hook no longer changes how those actions hash a password.
    return encrypt_pass(this, msg, ctx)
  }
}

module.exports.encrypt_pass = encrypt_pass
