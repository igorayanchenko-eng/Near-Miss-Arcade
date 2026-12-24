#!/usr/bin/env python3
"""Near Miss Arcade: races between two players, and showing everyone at the same place to each other.

It keeps nothing: no accounts, no names, no saved games. A room lives only in memory while someone is in it.
Caddy sends https://nearmissarcade.com/race here. Look at what it is doing with: journalctl -u near-miss-race

From a player (JSON):   {"t":"join","game":"ski","how":"new" | "code" | "any","code":"BCDF"}
                        {"t":"start","data":{...}}    ask for a race. Both players get the same start
                        {"t":"ready","k":3}           race 3 is loaded. When both are ready, both get "go"
Anything starting with "~" is passed on to the other player as it is.
To a player (JSON):     room, full, none, left, start, go, bye

How many people are online, on a connection of its own (shared/online.js):
From a page:            {"t":"on","at":"ski" | "surf" | "home"}    this visitor is looking at this page now
To a page:              {"t":"online","all":5,"ski":2,"surf":1}   once, and to "home" again whenever a number changes

Everyone on the same slope or wave (a "crowd"), on a connection of its own:
From a player:          {"t":"here","place":"ski-1","look":{...}}   and {"t":"away"}
                        then 40 bytes, several times a second: where they are. Only the games know what is in them
To a player:            crowd (your number, and who is here), in, out, away, and all the new positions together:
                        for each player 2 bytes with their number and the 40 bytes they sent"""
import asyncio, json, os, random, re, struct, time
import websockets

PORT = int(os.environ.get("PORT", 8765))
ORIGINS = os.environ.get("ORIGINS", "https://nearmissarcade.com,https://www.nearmissarcade.com").split(",")
GAMES = ("ski", "surf")
LETTERS = "BCDFGHJKLMNPQRSTVWXZ"      # no vowels, so a code is never a word
MOST_PLAYERS, MOST_PER_ADDRESS = 2000, int(os.environ.get("PER_ADDRESS", 120))      # connections. Someone playing has two or three. A phone network or a school can share one address
PAGES = ("home", "ski", "surf")
MOST_PER_SECOND, LONGEST = 60, 2000   # messages from one player, and characters in one message
ALONE = 30 * 60                       # seconds someone may wait by themselves
MOST_IN_CROWD = 60                    # players who see each other. With more at one place, a second crowd starts
SPOT = 40                             # bytes in one position
TICK, SMALL, BUSY = .06, 8, 25        # seconds between two rounds of positions. Crowds up to SMALL get every round, up to BUSY every second, larger ones every fourth
QUIET = 60                            # seconds without a position before someone is taken out of the crowd
FULL_PIPE = 60000                     # bytes still waiting for a slow connection. It then skips a round
LOADING = 40                          # seconds a race may take to load before a new start is allowed

rooms, players, addresses = {}, set(), {}
online = {page: set() for page in PAGES}       # who is looking at which page
crowds, numbers = {}, {}              # place: list of crowds, and number: player


class Room:
    def __init__(self, key, public):
        self.key, self.public, self.seats = key, public, [None, None]
        self.race, self.asked, self.ready = 0, 0, set()

    def other(self, player):
        return self.seats[1 - player.seat]


class Player:
    def __init__(self, ws):
        self.ws, self.room, self.seat = ws, None, 0
        self.crowd, self.number, self.look, self.spot, self.moved = None, 0, {}, None, 0.0
        self.at = None
        self.tokens, self.last, self.alone = 2.0 * MOST_PER_SECOND, time.monotonic(), time.monotonic()

    def busy(self, cost=1):
        """True if this player sends far more than the game ever does."""
        now = time.monotonic()
        self.tokens = min(2.0 * MOST_PER_SECOND, self.tokens + (now - self.last) * MOST_PER_SECOND) - cost
        self.last = now
        return self.tokens < 0


async def send(player, message):
    if player is None:
        return
    try:
        await asyncio.wait_for(player.ws.send(message if isinstance(message, str) else json.dumps(message)), 5)
    except (asyncio.TimeoutError, websockets.ConnectionClosed):
        drop(player)


def drop(player):
    """Let go of a connection that is stuck, without waiting for it."""
    transport = getattr(player.ws, "transport", None)
    if transport:
        transport.abort()


async def leave(player):
    room, player.room = player.room, None
    if not room:
        return
    other = room.other(player)
    room.seats[player.seat] = None
    room.ready.clear()
    room.asked = 0
    if other:
        other.alone = time.monotonic()
        await send(other, {"t": "left"})
    elif rooms.get(room.key) is room:
        del rooms[room.key]


async def join(player, ask):
    game, how = ask.get("game"), ask.get("how")
    if game not in GAMES or how not in ("new", "code", "any"):
        return
    await leave(player)
    room = None
    if how == "code":
        room = rooms.get((game, str(ask.get("code", ""))[:8].upper()))
        if not room:
            return await send(player, {"t": "none"})
        if all(room.seats):
            return await send(player, {"t": "full"})
    elif how == "any":
        # whoever arrived last is the most likely to still be at their screen
        waiting = [r for r in rooms.values() if r.public and r.key[0] == game and not all(r.seats)]
        room = max(waiting, key=lambda r: max(p.alone for p in r.seats if p), default=None)
    if not room:
        while True:
            key = (game, "".join(random.SystemRandom().choices(LETTERS, k=4)))
            if key not in rooms:
                break
        room = rooms[key] = Room(key, how == "any")
    player.seat = 0 if room.seats[0] is None else 1
    room.seats[player.seat], player.room, player.alone = player, room, time.monotonic()
    other = room.other(player)
    for p in (player, other):
        if p:
            await send(p, {"t": "room", "code": room.key[1], "public": room.public, "seat": p.seat, "both": bool(other)})


class Crowd:
    def __init__(self, place):
        self.place, self.members = place, set()

    def tell(self, message, but=None):
        shout([p for p in self.members if p is not but], message)


def shout(group, message):
    """Send the same to many, without waiting for anyone. Someone with a slow connection misses it."""
    if isinstance(message, dict):
        message = json.dumps(message)
    ready = [p.ws for p in group if waiting(p) < FULL_PIPE]
    if ready:
        websockets.broadcast(ready, message)


def waiting(player):
    transport = getattr(player.ws, "transport", None)
    return transport.get_write_buffer_size() if transport and not transport.is_closing() else FULL_PIPE


def go_away(player):
    crowd, player.crowd, player.spot = player.crowd, None, None
    if not crowd:
        return
    crowd.members.discard(player)
    numbers.pop(player.number, None)
    if crowd.members:
        crowd.tell({"t": "out", "id": player.number})
    else:
        crowds[crowd.place].remove(crowd)
        if not crowds[crowd.place]:
            del crowds[crowd.place]


async def come_here(player, ask):
    place, look = ask.get("place"), ask.get("look")
    if not isinstance(place, str) or not re.fullmatch(r"[a-z0-9-]{1,24}", place) or not isinstance(look, dict):
        return
    go_away(player)
    there = crowds.setdefault(place, [])
    crowd = next((c for c in there if len(c.members) < MOST_IN_CROWD), None)
    if not crowd:
        crowd = Crowd(place)
        there.append(crowd)
    while True:
        player.number = random.randrange(1, 65536)
        if player.number not in numbers:
            break
    numbers[player.number], player.look, player.moved = player, look, time.monotonic()
    here = [[p.number, p.look] for p in crowd.members]
    crowd.tell({"t": "in", "id": player.number, "look": look})
    crowd.members.add(player)
    player.crowd = crowd
    await send(player, {"t": "crowd", "me": player.number, "who": here})


def count():
    return {"t": "online", "all": sum(map(len, online.values())), "ski": len(online["ski"]), "surf": len(online["surf"])}


async def look_at(player, page):
    if page not in PAGES:
        return
    if player.at:
        online[player.at].discard(player)
    player.at = page
    online[page].add(player)
    await send(player, count())


async def counting():
    """Tell the homepages when a number changed, at most once a second."""
    told = None
    while True:
        await asyncio.sleep(1)
        now = count()
        if now != told:
            told = now
            shout(online["home"], now)


async def rounds():
    """Several times a second: give everyone in a crowd all the new positions at once."""
    head, due, turn = struct.Struct("<H"), time.monotonic(), 0
    while True:
        due = max(due + TICK, time.monotonic())
        await asyncio.sleep(due - time.monotonic())
        turn += 1
        for crowd in [c for there in crowds.values() for c in there]:
            size = len(crowd.members)
            if size < 2 or turn % (1 if size <= SMALL else 2 if size <= BUSY else 4):
                continue
            fresh = b""
            for p in crowd.members:
                if p.spot:
                    fresh += head.pack(p.number) + p.spot
                    p.spot = None
            if fresh:
                shout(crowd.members, fresh)


async def handle(player, text):
    room = player.room
    if text.startswith("~"):
        if room:
            await send(room.other(player), text)
        return
    ask = json.loads(text)
    if not isinstance(ask, dict):
        return
    kind = ask.get("t")
    if kind == "join":
        await join(player, ask)
    elif kind == "on":
        await look_at(player, ask.get("at"))
    elif kind == "here":
        await come_here(player, ask)
    elif kind == "away":
        go_away(player)
    elif kind == "leave":
        await leave(player)
    elif not room or not all(room.seats):
        return
    elif kind == "start":
        if time.monotonic() - room.asked < LOADING:      # both pressed start: the first one counts
            return
        room.asked, room.ready, room.race = time.monotonic(), set(), room.race + 1
        data = ask.get("data")
        for p in list(room.seats):
            await send(p, {"t": "start", "k": room.race, "data": data if isinstance(data, dict) else {}})
    elif kind == "ready" and ask.get("k") == room.race and room.asked:
        room.ready.add(player.seat)
        if len(room.ready) == 2:
            room.asked, room.ready = 0, set()
            await asyncio.gather(*(send(p, {"t": "go", "k": room.race}) for p in room.seats))


def headers(ws):
    request = getattr(ws, "request", None)
    return request.headers if request is not None else ws.request_headers     # newer and older versions of the library


async def connected(ws, *_):
    # Caddy adds the visitor's address at the end
    address = headers(ws).get("X-Forwarded-For", "").split(",")[-1].strip() or "local"
    if len(players) >= MOST_PLAYERS or addresses.get(address, 0) >= MOST_PER_ADDRESS:
        return await ws.close(1013, "busy")
    player = Player(ws)
    players.add(player)
    addresses[address] = addresses.get(address, 0) + 1
    try:
        async for text in ws:
            if isinstance(text, bytes) and len(text) == SPOT and not player.busy():
                player.alone = player.moved = time.monotonic()
                player.spot = text if player.crowd else None
                continue
            if not isinstance(text, str) or player.busy(8 if '"here"' in text[:30] else 1):
                await ws.close(1008, "too much")
                break
            try:
                await handle(player, text)
            except (ValueError, TypeError, RecursionError):
                pass                                    # not a message from the game
    except websockets.ConnectionClosed:
        pass
    finally:
        players.discard(player)
        if player.at:
            online[player.at].discard(player)
        addresses[address] -= 1
        if not addresses[address]:
            del addresses[address]
        go_away(player)
        await leave(player)


async def tidy():
    """Close connections of people who have been waiting alone for a very long time."""
    while True:
        await asyncio.sleep(30)
        for player in list(players):
            room = player.room
            if player.crowd and time.monotonic() - player.moved > QUIET:
                go_away(player)
                await send(player, {"t": "away"})
            if time.monotonic() - player.alone > ALONE and not player.at and not (room and room.other(player)):
                await send(player, {"t": "bye"})
                try:
                    await asyncio.wait_for(player.ws.close(1000), 5)
                except (asyncio.TimeoutError, websockets.ConnectionClosed):
                    drop(player)


async def main():
    async with websockets.serve(connected, "127.0.0.1", PORT, origins=ORIGINS, max_size=LONGEST, max_queue=64,
                                ping_interval=15, ping_timeout=15, compression=None):
        print("Ready on port", PORT, flush=True)
        await asyncio.gather(tidy(), rounds(), counting())


if __name__ == "__main__":
    asyncio.run(main())
