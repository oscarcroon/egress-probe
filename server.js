// GET / — try each client against Entra through the egress proxy; answer what reached it.
import { createServer } from 'node:http'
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
    const done = (v) => { c.close(); resolve(v) }
    c.on('error', (e) => done(fail(e)))
    const s = c.request({ ':path': '/common/v2.0/.well-known/openid-configuration' })
    s.on('response', (h) => done(ok(h[':status'])))
    s.setTimeout(T, () => done(fail(new Error('TIMEOUT'))))
    s.end()
  })
}
createServer(async (req, res) => {
  if (req.url !== '/' && req.url !== '/health') { res.writeHead(404).end(); return }
  if (req.url === '/health') { res.writeHead(200).end('ok'); return }
  const results = {}
  await Promise.all(Object.entries(probes).map(async ([k, f]) => { results[k] = await f().catch(fail) }))
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ node: process.version, proxyConfigured: Boolean(process.env.HTTPS_PROXY), results }, null, 2))
}).listen(Number(process.env.PORT ?? 3000), '0.0.0.0')
