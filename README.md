# egress-probe (plan EG, dev proof for E3c-2 and E3t)

Two tiny apps for App Platform on dev. `GET /` tries every client against Microsoft Entra's public OpenID
configuration through the platform's egress proxy (the four values the platform writes) and answers JSON:
which client reached it, and the error for each that did not. Nothing is stored; no secret is read or printed.

- `node/`: Node 24, no dependencies beyond axios and got (the third-party clients E3t could not measure).
- `python/`: FastAPI + uvicorn, with requests, httpx and aiohttp (trust_env on and off).

Expected with the default access (Public): every client "ok" except an own https.Agent without proxyEnv,
http2 and aiohttp without trust_env, which have no way out of the domain.
