"""Trusted-group WebSocket relay. The first browser simulates the shared match."""
import asyncio
from pathlib import Path
import re
from aiohttp import web, WSMsgType

ROOT = Path(__file__).parent.resolve()
rooms = {}


async def files(request):
    name = request.match_info.get("name") or "index.html"
    path = (ROOT / name).resolve()
    if not path.is_relative_to(ROOT) or not path.is_file() or (name not in {"textures/CREDITS.txt","textures/Tektur-OFL.txt"} and path.suffix not in {".js",".png",".webmanifest",".html",".glb",".webp",".ttf",".jpg",".wav",".mp3",".ogg"}):
        raise web.HTTPNotFound()
    return web.FileResponse(path)


async def match(request):
    name = request.match_info["room"]
    if not re.fullmatch(r"[a-zA-Z0-9_-]{1,48}", name):
        raise web.HTTPBadRequest()
    if request.headers.get("Origin") not in {"http://"+request.host,"https://"+request.host}:
        raise web.HTTPForbidden()
    ws = web.WebSocketResponse(heartbeat=25, max_msg_size=262144)
    await ws.prepare(request)
    peers = rooms.setdefault(name, {})
    slot = next((n for n in range(25) if n not in peers), None)
    if slot is None:
        await ws.close(code=1008, message=b"Match full")
        return ws
    peers[slot] = ws
    try:
        await ws.send_json({"slot":slot})
        async for msg in ws:
            if msg.type != WSMsgType.TEXT:
                break
            if slot == 0:
                await asyncio.gather(*(c.send_str(msg.data) for n,c in list(peers.items()) if n), return_exceptions=True)
            elif len(msg.data)<1024 and 0 in peers:
                await peers[0].send_json({"slotId":slot,"input":msg.data})
    finally:
        peers.pop(slot,None)
        if slot==0:
            rooms.pop(name,None)
            await asyncio.gather(*(c.close(code=1001,message=b"Host left") for c in list(peers.values())),return_exceptions=True)
        elif 0 in peers:
            await peers[0].send_json({"left":slot})
    return ws


if __name__ == "__main__":
    app=web.Application()
    app.router.add_get("/match/{room}",match)
    app.router.add_get("/{name:.*}",files)
    web.run_app(app,port=8091)
