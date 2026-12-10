// GET / — try each client against Entra through the egress proxy; answer what reached it.
import express from 'express'
import https from 'node:https'
import http2 from 'node:http2'
import axios from 'axios'
import got from 'got'

const URL_ = 'https://login.microsoftonline.com/common/v2.0/.well-known/openid-configuration'
const T = 8000
const ok = (status) => ({ ok: status === 200, status })
const fail = (e) => ({ ok: false, error: String(e?.cause?.code ?? e?.code ?? e?.message ?? e).slice(0, 200) })
const viaGet = (agent) => new Promise((resolve) => {
  const req = https.get(URL_, agent ? { agent } : {}, (r) => { r.resume(); resolve(ok(r.statusCode)) })
  req.on('error', (e) => resolve(fail(e)))
  req.setTimeout(T, () => req.destroy(new Error('TIMEOUT')))
})
// A hard cap per client: a connect that never answers must not hold the page (the first version hung > 90 s).
const within = (p) => Promise.race([p, new Promise((resolve) => setTimeout(() => resolve({ ok: false, error: 'HARD_TIMEOUT_12S' }), 12000).unref())])
const probes = {
  fetch: () => fetch(URL_, { signal: AbortSignal.timeout(T) }).then((r) => ok(r.status), fail),
  httpsGet: () => viaGet(null),
  ownAgent: () => viaGet(new https.Agent({ keepAlive: false })),
  ownAgentWithProxyEnv: () => viaGet(new https.Agent({ proxyEnv: process.env })),
  axios: () => axios.get(URL_, { timeout: T }).then((r) => ok(r.status), fail),
  axiosProxyFalse: () => axios.get(URL_, { timeout: T, proxy: false }).then((r) => ok(r.status), fail),
  got: () => got(URL_, { timeout: { request: T } }).then((r) => ok(r.statusCode), fail),
  http2: () => new Promise((resolve) => {
    const c = http2.connect('https://login.microsoftonline.com')
    c.setTimeout(T, () => done(fail(new Error('TIMEOUT'))))
    let settled = false
    const done = (v) => { if (settled) return; settled = true; c.destroy(); resolve(v) }
    c.on('error', (e) => done(fail(e)))
    const s = c.request({ ':path': '/common/v2.0/.well-known/openid-configuration' })
    s.on('response', (h) => done(ok(h[':status'])))
    s.on('error', (e) => done(fail(e)))
    s.setTimeout(T, () => done(fail(new Error('TIMEOUT'))))
    s.end()
  })
}
process.on('uncaughtException', (e) => console.error('probe error kept the process up:', e?.code ?? e?.message))
const app = express()
app.get('/health', (_req, res) => res.type('text').send('ok'))
app.get('/', async (_req, res) => {
  const results = {}
  await Promise.all(Object.entries(probes).map(async ([k, f]) => { results[k] = await within(f().catch(fail)) }))
  res.json({ node: process.version, proxyConfigured: Boolean(process.env.HTTPS_PROXY), results })
})
app.listen(Number(process.env.PORT ?? 3000), '0.0.0.0')
