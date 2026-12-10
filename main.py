"""GET / — try each client against Entra through the egress proxy; answer what reached it."""
import asyncio
import os
import sys
import urllib.request

import aiohttp
import httpx
import requests
from fastapi import FastAPI

URL = "https://login.microsoftonline.com/common/v2.0/.well-known/openid-configuration"
T = 8
HARD = 12  # a hard cap per client: a connect that never answers must not hold the page
app = FastAPI()


def fail(e: BaseException) -> dict:
    return {"ok": False, "error": f"{type(e).__name__}: {e}"[:200]}


def sync_probe(fn):
    try:
        return {"ok": fn() == 200}
    except BaseException as e:  # noqa: BLE001 - every failure is the answer
        return fail(e)


async def aiohttp_probe(trust_env: bool) -> dict:
    try:
        async with aiohttp.ClientSession(trust_env=trust_env, timeout=aiohttp.ClientTimeout(total=T)) as s:
            async with s.get(URL) as r:
                return {"ok": r.status == 200}
    except BaseException as e:  # noqa: BLE001
        return fail(e)


async def within(coro) -> dict:
    try:
        return await asyncio.wait_for(coro, HARD)
    except asyncio.TimeoutError:
        return {"ok": False, "error": "HARD_TIMEOUT_12S"}


@app.get("/health")
def health():
    return {"ok": True}


@app.get("/")
async def probe():
    loop = asyncio.get_running_loop()
    sync = {
        "requests": lambda: requests.get(URL, timeout=T).status_code,
        "httpx": lambda: httpx.get(URL, timeout=T).status_code,
        "urllib": lambda: urllib.request.urlopen(URL, timeout=T).status,
    }
    names = list(sync) + ["aiohttpTrustEnv", "aiohttpDefault"]
    tasks = [within(loop.run_in_executor(None, sync_probe, f)) for f in sync.values()]
    tasks += [within(aiohttp_probe(True)), within(aiohttp_probe(False))]
    results = dict(zip(names, await asyncio.gather(*tasks)))
    return {"python": sys.version.split()[0], "proxyConfigured": bool(os.environ.get("HTTPS_PROXY")), "results": results}
