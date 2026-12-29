#!/usr/bin/env python3
"""Near Miss Arcade: races between two players, showing everyone at the same place to each other, and accounts.

Races and crowds are never kept: a room lives only in memory while someone is in it. Accounts are kept, see below.
Caddy sends https://nearmissarcade.com/race here. Look at what it is doing with: journalctl -u near-miss-race

From a player (JSON):   {"t":"join","game":"ski" | "surf" | "football" | "basketball","how":"new" | "code" | "any","code":"BCDF"}
                        {"t":"start","data":{...}}    ask for a race. Both players get the same start
                        {"t":"ready","k":3}           race 3 is loaded. When both are ready, both get "go"
Anything starting with "~" is passed on to the other player as it is.
To a player (JSON):     room, full, none, left, start, go, bye

How many people are online, on a connection of its own (shared/online.js):
From a page:            {"t":"on","at":"ski" | "surf" | "football" | "basketball" | "home"}    this visitor is looking at this page now
To a page:              {"t":"online","all":5,"ski":2,"surf":1,"football":1,"basketball":1}   once, and to "home" again whenever a number changes

Everyone on the same slope or wave (a "crowd"), on a connection of its own:
From a player:          {"t":"here","place":"ski-1","look":{...}}   and {"t":"away"}
                        then 40 bytes, several times a second: where they are. Only the games know what is in them
To a player:            crowd (your number, and who is here), in, out, away, and all the new positions together:
                        for each player 2 bytes with their number and the 40 bytes they sent

Accounts, on a connection of their own (shared/account.js):
From a page:            {"t":"account","n":1,"do":"on" | "signup" | "login" | "forgot" | "change" | "delete" | "hello" | "save" | "logout",...}
To a page:              {"t":"account","n":1,...}   or with "no": the reason it was refused"""
import asyncio, collections, contextlib, hashlib, hmac, ipaddress, json, os, random, re, secrets, sqlite3, struct, time
from concurrent.futures import ThreadPoolExecutor
import websockets

PORT = int(os.environ.get("PORT", 8765))
ORIGINS = os.environ.get("ORIGINS", "https://nearmissarcade.com,https://www.nearmissarcade.com").split(",")
GAMES = ("ski", "surf", "football", "basketball")
LETTERS = "BCDFGHJKLMNPQRSTVWXZ"      # no vowels, so a code is never a word
MOST_PLAYERS, MOST_PER_ADDRESS = 2000, int(os.environ.get("PER_ADDRESS", 120))      # connections. Someone playing has two or three. A phone network or a school can share one address
PAGES = ("home", "ski", "surf", "football", "basketball")
MOST_PER_SECOND, LONGEST = 60, 2000   # messages from one player, and characters in one message
LONGEST_SAVE = 16000                  # characters in a message with everything an account keeps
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
    def __init__(self, ws, net=""):
        self.net = net                # where they are, for the limits on wrong passwords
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
    return {"t": "online", "all": sum(map(len, online.values())), "ski": len(online["ski"]), "surf": len(online["surf"]), "football": len(online["football"]), "basketball": len(online["basketball"])}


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


# ----- accounts -----
# A username and a password, nothing else about anyone. Passwords are kept only as scrypt hashes, and the codes that stand in
# for a forgotten password and the keys that keep a browser logged in only as SHA-256 of long random texts.
# Everything is in one SQLite file in the folder that systemd keeps for this service (StateDirectory in setup.sh). It is
# outside the website and the repo, and stays when the website or this program is updated. Without that folder, accounts are off.
FOLDER = os.environ.get("STATE_DIRECTORY", "").split(":")[0]
SCRYPT = (2 ** 14, 8, 5)              # one try takes about a quarter of a second and 16 MB
NAME, SAVE_KEY = re.compile(r"[A-Za-z0-9_]{3,16}"), re.compile(r"(downhill|downtheline)-[a-z0-9-]{1,40}")
SHORTEST_PASSWORD, LONGEST_PASSWORD = 8, 100
MOST_ACCOUNTS, MOST_DEVICES = 100000, 20
DEVICE_DAYS = 400                     # a browser not seen for this long has to log in again
MINUTE = 60
LIMITS = {                            # how many tries, in how many seconds
    "any": (90, 10 * MINUTE),         # anything with a password, from one address
    "wrong": (30, 10 * MINUTE),       # wrong passwords or codes from one address. A school can share one
    "wrong-here": (10, 10 * MINUTE),  # wrong ones for one account from one address
    "wrong-name": (100, 60 * MINUTE), # wrong ones for one account from everywhere
    "new": (40, 60 * MINUTE),         # new accounts from one address
    "all-new": (500, 60 * MINUTE),    # new accounts from everywhere
}
MOST_WAITING = 20                     # passwords waiting to be checked. After that people are asked to try again
# the ones everybody tries first. Compared in small letters
COMMON = set("""password password1 password12 password123 passw0rd 12345678 123456789 1234567890 0123456789 87654321 987654321
11111111 00000000 12341234 11223344 12121212 88888888 123123123 qwertyui qwertyuiop qwerty12 qwerty123 1q2w3e4r 1qaz2wsx
abcd1234 abc12345 abcdefgh asdfghjk asdfasdf zxcvbnm1 iloveyou iloveyou1 sunshine princess football baseball superman batman123
minecraft minecraft1 roblox123 robloxroblox fortnite fortnite1 pokemon1 pokemon123 trustno1 whatever starwars computer
letmein1 letmein123 welcome1 welcome123 dragon123 monkey123 nearmiss nearmiss1 nearmissarcade downhill downhill1 downtheline""".split())


class Refused(Exception):
    """Something the player has to be told. The page has the words for each reason."""


tries = {}                            # (which limit, who): when they tried


def allow(which, who):
    most, seconds = LIMITS[which]
    times, now = tries.setdefault((which, who), collections.deque()), time.monotonic()
    while times and now - times[0] > seconds:
        times.popleft()
    if len(times) >= most:
        raise Refused("wait")
    times.append(now)
    return times


def forget_tries():
    longest = max(seconds for _, seconds in LIMITS.values())
    for key in [k for k, times in tries.items() if not times or time.monotonic() - times[-1] > longest]:
        del tries[key]


def sha(text):
    return hashlib.sha256(text.encode()).digest()


def scramble(password, salt=None, cost=SCRYPT):
    salt = salt or secrets.token_bytes(16)
    n, r, p = cost
    made = hashlib.scrypt(password.encode(), salt=salt, n=n, r=r, p=p, dklen=32)
    return "scrypt:%d:%d:%d:%s:%s" % (n, r, p, salt.hex(), made.hex())


def matches(password, kept):
    _, n, r, p, salt, _ = kept.split(":")
    return hmac.compare_digest(scramble(password, bytes.fromhex(salt), (int(n), int(r), int(p))), kept)


def new_code():
    return "".join(secrets.choice(LETTERS) for _ in range(12))


class Book:
    """The file with the accounts. Every function runs in one thread of its own, so a slow disk never holds up a race."""
    def __init__(self, folder):
        os.umask(0o077)
        self.db = db = sqlite3.connect(os.path.join(folder, "accounts.db"), isolation_level=None)
        db.execute("PRAGMA journal_mode=WAL")
        db.execute("PRAGMA synchronous=FULL")
        db.execute("PRAGMA secure_delete=ON")
        db.execute("""CREATE TABLE IF NOT EXISTS accounts (id INTEGER PRIMARY KEY, name TEXT NOT NULL, low TEXT NOT NULL UNIQUE,
            password TEXT NOT NULL, code BLOB NOT NULL, made INTEGER NOT NULL, rev INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL DEFAULT '{}')""")
        db.execute("CREATE TABLE IF NOT EXISTS devices (key BLOB PRIMARY KEY, account INTEGER NOT NULL, seen INTEGER NOT NULL)")
        db.execute("CREATE INDEX IF NOT EXISTS of_account ON devices (account)")

    def find(self, name):
        return self.db.execute("SELECT id, name, password, code, rev, data FROM accounts WHERE low = ?", (name.lower(),)).fetchone()

    def new_device(self, account):
        token, now = secrets.token_urlsafe(32), int(time.time())
        self.db.execute("INSERT INTO devices VALUES (?, ?, ?)", (sha(token), account, now))
        self.db.execute("""DELETE FROM devices WHERE account = ? AND key NOT IN
            (SELECT key FROM devices WHERE account = ? ORDER BY seen DESC, rowid DESC LIMIT ?)""", (account, account, MOST_DEVICES))
        return token

    def add(self, name, password, code):
        if self.db.execute("SELECT count(*) FROM accounts").fetchone()[0] >= MOST_ACCOUNTS:
            raise Refused("busy")
        with whole(self.db):
            try:
                account = self.db.execute("INSERT INTO accounts (name, low, password, code, made) VALUES (?, ?, ?, ?, ?)",
                                          (name, name.lower(), password, sha(code), int(time.time()))).lastrowid
            except sqlite3.IntegrityError:
                raise Refused("taken")
            return self.new_device(account)

    def new_password(self, account, before, password, code):
        """Also logs out every other browser. "before" is the scrambled password it replaces, in case two people do this at once."""
        with whole(self.db):
            if not self.db.execute("UPDATE accounts SET password = ?, code = ? WHERE id = ? AND password = ?",
                                   (password, sha(code), account, before)).rowcount:
                raise Refused("wrong")
            self.db.execute("DELETE FROM devices WHERE account = ?", (account,))
            return self.new_device(account)

    def who(self, token):
        now, key = int(time.time()), sha(token)
        found = self.db.execute("""SELECT accounts.id, name, rev, data, seen FROM devices JOIN accounts ON accounts.id = account
            WHERE key = ? AND seen > ?""", (key, now - DEVICE_DAYS * 86400)).fetchone()
        if not found:
            raise Refused("out")
        if now - found[4] > 86400:
            self.db.execute("UPDATE devices SET seen = ? WHERE key = ?", (now, key))
        return found[:4]

    def save(self, token, rev, data):
        """Only onto the version the player's browser knows. Otherwise it gets the newer one, puts both together and tries again."""
        account, _, now, kept = self.who(token)
        if rev != now:
            return {"old": True, "rev": now, "data": json.loads(kept)}
        self.db.execute("UPDATE accounts SET data = ?, rev = rev + 1 WHERE id = ?", (data, account))
        return {"rev": now + 1}

    def log_out(self, token):
        self.db.execute("DELETE FROM devices WHERE key = ?", (sha(token),))

    def delete(self, account):
        with whole(self.db):
            self.db.execute("DELETE FROM devices WHERE account = ?", (account,))
            self.db.execute("DELETE FROM accounts WHERE id = ?", (account,))


@contextlib.contextmanager
def whole(db):
    """All of it is written, or nothing."""
    db.execute("BEGIN IMMEDIATE")
    try:
        yield
    except BaseException:
        db.execute("ROLLBACK")
        raise
    db.execute("COMMIT")


book, disk, maths, checking = None, ThreadPoolExecutor(1), ThreadPoolExecutor(1), 0


async def on_disk(job, *args):
    return await asyncio.get_running_loop().run_in_executor(disk, job, *args)


async def hard(job, *args):
    """The slow sums of a password, one at a time."""
    global checking
    if checking >= MOST_WAITING:
        raise Refused("busy")
    checking += 1
    try:
        return await asyncio.get_running_loop().run_in_executor(maths, job, *args)
    finally:
        checking -= 1


async def open_book():
    global book
    if not FOLDER:
        return print("Accounts are off: run server/setup.sh again to give them a place on the disk", flush=True)
    try:
        book = await on_disk(Book, FOLDER)
        print("Accounts are on", flush=True)
    except (sqlite3.Error, OSError) as problem:
        print("Accounts are off:", problem, flush=True)


def words(ask, *names):
    """Texts from a message. Anything else, or anything far too long, is not from the page."""
    found = [ask.get(name) for name in names]
    if not all(isinstance(text, str) and len(text) <= 200 for text in found):
        raise Refused("broken")
    return found


def good_password(password, name):
    if len(password) < SHORTEST_PASSWORD:
        raise Refused("short")
    if len(password) > LONGEST_PASSWORD:
        raise Refused("long")
    if password.lower() in COMMON or password.lower() == name.lower() or len(set(password)) < 3:
        raise Refused("easy")


async def prove(net, name, test):
    """Finds the account if the password or code is right. Tries are counted before they are checked, and given back when right."""
    low = name.lower() if NAME.fullmatch(name) else "?"
    counted = []
    try:
        for which, who in (("wrong-here", (low, net)), ("wrong", net), ("wrong-name", low)):
            counted.append(allow(which, who))
    except Refused:
        for times in counted:
            times.pop()
        raise
    found = await on_disk(book.find, low)
    # someone who doesn't exist takes just as long
    right = await test(found or (0, "", NOBODY, b"", 0, "{}"))
    if not found or not right:
        raise Refused("wrong")
    for times in counted:
        if times:
            times.pop()
    return found


NOBODY = "scrypt:%d:%d:%d:%s:%s" % (*SCRYPT, "00" * 16, "00" * 32)


async def account(player, ask):
    do, net = ask.get("do"), player.net
    if do == "on":
        return {"on": bool(book)}
    if not book:
        raise Refused("off")

    async def password_is_right(found, password):
        return len(password) <= LONGEST_PASSWORD and await hard(matches, password, found[2])

    if do in ("signup", "login", "forgot", "change", "delete"):
        allow("any", net)
    if do == "signup":
        name, password = words(ask, "name", "password")
        if not NAME.fullmatch(name):
            raise Refused("name")
        good_password(password, name)
        if await on_disk(book.find, name):
            raise Refused("taken")
        allow("new", net)
        allow("all-new", "")
        code = new_code()
        token = await on_disk(book.add, name, await hard(scramble, password), code)
        return {"name": name, "token": token, "code": code, "rev": 0, "data": {}}
    if do == "login":
        name, password = words(ask, "name", "password")
        found = await prove(net, name, lambda f: password_is_right(f, password))
        return {"name": found[1], "token": await on_disk(book.new_device, found[0]), "rev": found[4], "data": json.loads(found[5])}
    if do == "forgot":
        name, code, password = words(ask, "name", "code", "password")
        good_password(password, name)
        code = re.sub(r"[^A-Z]", "", code.upper())

        async def code_is_right(found):
            return hmac.compare_digest(sha(code), found[3])
        found = await prove(net, name, code_is_right)
        code = new_code()
        token = await on_disk(book.new_password, found[0], found[2], await hard(scramble, password), code)
        return {"name": found[1], "token": token, "code": code, "rev": found[4], "data": json.loads(found[5])}
    if do == "change":
        token, old, password = words(ask, "token", "old", "password")
        name = (await on_disk(book.who, token))[1]
        good_password(password, name)
        found = await prove(net, name, lambda f: password_is_right(f, old))
        code = new_code()
        token = await on_disk(book.new_password, found[0], found[2], await hard(scramble, password), code)
        return {"token": token, "code": code}
    if do == "delete":
        token, password = words(ask, "token", "password")
        name = (await on_disk(book.who, token))[1]
        found = await prove(net, name, lambda f: password_is_right(f, password))
        await on_disk(book.delete, found[0])
        return {}
    if do == "hello":
        token, = words(ask, "token")
        _, name, rev, data = await on_disk(book.who, token)
        return {"name": name, "rev": rev} if rev == ask.get("rev") else {"name": name, "rev": rev, "data": json.loads(data)}
    if do == "save":
        token, = words(ask, "token")
        rev, data = ask.get("rev"), ask.get("data")
        if type(rev) is not int or not isinstance(data, dict) or len(data) > 80 or not all(SAVE_KEY.fullmatch(key) for key in data):
            raise Refused("broken")
        return await on_disk(book.save, token, rev, json.dumps(data, separators=(",", ":"), allow_nan=False))
    if do == "logout":
        token, = words(ask, "token")
        await on_disk(book.log_out, token)
        return {}
    raise Refused("broken")


async def about_account(player, ask):
    """Every question gets one answer with the same number."""
    try:
        answer = await account(player, ask)
    except Refused as why:
        answer = {"no": str(why)}
    except sqlite3.Error as problem:
        print("The accounts file has a problem:", type(problem).__name__, problem, flush=True)
        answer = {"no": "busy"}
    number = ask.get("n")
    await send(player, {**answer, "t": "account", "n": number if type(number) is int else 0})


async def handle(player, text):
    room = player.room
    if len(text) > LONGEST and '"account"' not in text[:30]:
        return
    if text.startswith("~"):
        if room and len(text) <= LONGEST:
            await send(room.other(player), text)
        return
    ask = json.loads(text)
    if not isinstance(ask, dict):
        return
    kind = ask.get("t")
    if kind == "account":
        await about_account(player, ask)
    elif len(text) > LONGEST:
        return
    elif kind == "join":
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


def network(address):
    """The address, or for the newer, longer kind the part that belongs to one home."""
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return address
    return str(ipaddress.ip_network((ip, 64), strict=False)) if ip.version == 6 else str(ip)


async def connected(ws, *_):
    # Caddy adds the visitor's address at the end
    address = headers(ws).get("X-Forwarded-For", "").split(",")[-1].strip() or "local"
    if len(players) >= MOST_PLAYERS or addresses.get(address, 0) >= MOST_PER_ADDRESS:
        return await ws.close(1013, "busy")
    player = Player(ws, network(address))
    players.add(player)
    addresses[address] = addresses.get(address, 0) + 1
    try:
        async for text in ws:
            if isinstance(text, bytes) and len(text) == SPOT and not player.busy():
                player.alone = player.moved = time.monotonic()
                player.spot = text if player.crowd else None
                continue
            if not isinstance(text, str) or player.busy(8 if '"here"' in text[:30] else 20 if '"account"' in text[:30] else 1):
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
        forget_tries()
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
    await open_book()
    async with websockets.serve(connected, "127.0.0.1", PORT, origins=ORIGINS, max_size=LONGEST_SAVE, max_queue=16,
                                ping_interval=15, ping_timeout=15, compression=None):
        print("Ready on port", PORT, flush=True)
        await asyncio.gather(tidy(), rounds(), counting())


if __name__ == "__main__":
    asyncio.run(main())
