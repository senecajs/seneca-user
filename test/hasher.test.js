const { test } = require('node:test')
const assert = require('node:assert/strict')

const Seneca = require('seneca')

var Hasher = require('../lib/hasher')

test('happy-test', async () => {
  var seneca = Seneca().test().quiet()
  return new Promise((resolve, reject) => {
    Hasher(seneca, { src: 'foo', test: true }, function (err, out) {
      try {
        assert.ok(null == err)
        assert.equal(typeof out.hash, 'string')
      } catch (e) {
        return reject(e)
      }
      seneca.close(resolve)
    })
  })
})

test('happy-real', async () => {
  var seneca = Seneca().test().quiet()
  return new Promise((resolve, reject) => {
    setTimeout(function () {
      Hasher(seneca, { src: 'foo', interval: 1111 }, function (err, out1) {
        try {
          assert.ok(null == err)
          assert.equal(typeof out1.hash, 'string')
        } catch (e) {
          return reject(e)
        }

        Hasher(seneca, { src: 'bar', interval: 1111 }, function (err, out2) {
          try {
            assert.ok(null == err)
            assert.equal(typeof out1.hash, 'string')
            assert.notEqual(out1.hash, out2.has)
          } catch (e) {
            return reject(e)
          }
          seneca.close(resolve)
        })
      })
    }, 555)
  })
})

test('close', async () => {
  Hasher.close()
})

test('accept_msg', async () => {
  await Hasher.accept_msg({ src: 'foo', rounds: 1 })

  // Zero rounds is not rejected: runhash() passes the source through
  // unhashed. hasher() never sends it, as it turns 0 into 1. The test has no
  // parent process, so nothing is sent and the call resolves to undefined.
  assert.equal(await Hasher.accept_msg({ src: 'foo', rounds: 0 }), undefined)
  assert.equal(
    await Hasher.accept_msg({ test: false, src: 'foo', rounds: 0 }),
    undefined,
  )
})

test('prepare_close', async () => {
  var seneca = Seneca().test().quiet()
  assert.equal(Hasher.prepare_close(false, seneca), true)
  assert.equal(Hasher.prepare_close(true, seneca), true)
})

test('clean_waiting', async () => {
  var waiting = { a: { when: Date.now() }, b: { when: Date.now() - 222 } }
  Hasher.make_clean_waiting(waiting, 111)()
  assert.deepEqual(Object.keys(waiting), ['a'])
})

test('handle_exit', async () => {
  var seneca = Seneca().test().quiet()
  Hasher.make_handle_exit(seneca)()
  Hasher.make_handle_exit(seneca, {})()
})

test('handle_message', async () => {
  await Hasher.make_handle_message({})({})
  await Hasher.make_handle_message({})({ id: 1 })
  await Hasher.make_handle_message({
    2: function (err, out) {
      assert.ok(null == err)
      assert.equal(out.hash, 'h0')
    },
  })({ id: 2, hash: 'h0' })
})
