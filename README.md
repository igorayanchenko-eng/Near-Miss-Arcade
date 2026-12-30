# Near Miss Arcade

The website [nearmissarcade.com](https://nearmissarcade.com): free 3D games in the browser.

- `site/` is the website. The server checks the `main` branch every 3 minutes and puts a new version online by itself.
- `server/race.py` is the program for racing, seeing other players and accounts. The server restarts it only when this file changes.
- `server/maker.py` is the program behind "Make your own game". The key for Claude is only on the server, in `/etc/near-miss-maker`, never in this repo.
- Accounts are kept only on the server, in `/var/lib/private/near-miss-race`, never in this repo.
- `server/setup.sh` sets all of this up. It runs once on the server. Changes to it, or to the update program inside it, only take effect when it is run again.
