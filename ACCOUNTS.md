# Accounts and friends: the plan

Status: a plan. Nothing here is built. Two choices need the owner's answer first (at the end).

## What exists today

The hub already has the start of an account system.

| What | Where it is kept |
|---|---|
| Results and ratings of online games (up to 300 per player), tournaments | **On the server**: `data.json` on the VM (`relay/matchmaker-server.cjs`, `src/league.js`) |
| Which player this browser is: an id and a secret | On the device (IndexedDB); the server has only the secret's hash |
| Optional "Sign in with Google", to be the same player on another device | The server keeps Google's id for the person, no email or picture |
| The name typed on the home screen | On the device, and with the player on the server |
| Recordings of the last 5 games, settings, finished Portals chambers, where people sit | **Only on the device** |

So game history is not only on the player's device. A game counts on the server when at least two
players on different devices are in it. Games against the computer or on one shared device leave
nothing on the server; at most they are among the last 5 recordings on the device.

Anyone can already see a player's name, ratings and games, from the leaderboard or a tournament. Player
ids are therefore public, and nothing below may treat an id as a secret or as permission.

The hub does not use Firebase. Google sign-in goes straight to Google, and our server checks its answer.

## What an account holds

The account is the player that already exists, with more attached. First set:

- **Name and picture.** The picture is one of a small set of hand-made SVG figures and a colour, sent as
  two ids from a table. No uploads, so nothing to moderate and no photos of people.
- **Friends**, requests and blocks.
- **History and ratings**, as now, and private totals of games played, including against the computer.
  The device reports those totals itself, so only their owner sees them and they never touch ratings.
- **Settings that make sense everywhere**: language, colours, game sounds, how calls work. Each entry in
  `PREFS` says `sync: true` or stays on the device (text size, microphone and call volume, turning the screen).
- **Progress**, such as finished Portals chambers. Devices are merged, so nothing finished is lost.

Not included: email, phone number, real name, birthday, location, address book, messages between friends.
Recordings stay on the device.

## How people sign in

Every browser that plays online already has a player, without asking for anything. The question is how
someone gets it back on another phone, or after losing one.

| Way | Effort for players | Security | A lost phone | What we store | Work |
|---|---|---|---|---|---|
| **Device key and recovery code** | None to start. Write one code down to move or recover | Strong if the code is long and random. Whoever finds the code has the account | Type the code on the new phone, then sign the old one out. No code: gone | Hashes of the keys and of the code | Small |
| **Google, as now** | Two taps, needs a Google account | Strong; Google handles passwords and theft | Sign in again | Google's id for the person | Already done |
| **Passkey** | One tap on newer phones; confusing across brands | Strongest, cannot be phished | Comes back if Apple or Google syncs it | A public key per device | Large. Tied to the site's address, so moving the hub breaks them all; the Android app needs extra set-up |
| **Email link** | Type an email, wait, open the link | As good as the person's email | Sign in again | **Email addresses** | Medium, plus a mail service to run and spam folders |
| **Google through Firebase** | As Google now | As Google now | Sign in again | Google's id and usually the email, held by Firebase | Medium, for nothing Google does not already give us |

**Recommended: keep Google as it is and add a recovery code.** No email is stored, no new company is
involved, and someone without a Google account can also keep their friends.

- Friends work without signing in. After the first friend, the hub says once that this device alone holds
  the account, and offers the two ways to keep it. This matters most on iPhones, where Safari can clear a
  site's data after a week without a visit.
- The code is 128 random bits, shown in short groups. The server keeps only its hash. A new code replaces
  the old one, and using a code replaces it too.
- The account sheet can sign out every other device.
- Playing without an account stays exactly as now. If the server has no friends feature, or cannot be
  reached, nothing about friends shows.

## Where the data lives

| | The VM we already use | Firebase |
|---|---|---|
| Cost | No new service or bill | Free at this size; limits, then a bill |
| Upkeep | Ours: updates and backups, as today | Google runs it; we maintain its access rules |
| Fit | Already has the players, ratings, rooms and sign-in | Those stay on the VM, so accounts are split in two |
| Personal data | On one machine the owner controls | Also with Google |
| If it breaks | Friends stop. Rooms are separate code in the same service | Friends stop, rooms carry on |

**Recommended: the VM.** The data would be a new file, `friends.json`, beside `data.json`:

- There is **no database and no SQL**, so there is no query to inject into, as with feedback. Ids from a
  request are looked up only with `Object.hasOwn` or in a `Map`, so a name like `__proto__` finds nothing.
- A separate file, because today's server sends everything in a player's record to anyone who asks for
  their profile. Friends must never be in that record, and going back to the old server must not expose them.
- Only the service can read it, and it is written to a temporary file and renamed, so a crash leaves a whole one.
- A backup command, `relay/deploy-matchmaker.sh --backup`, copies both files to the owner's computer over
  SSH. There is none today: losing the VM loses every rating.

If there are ever tens of thousands of active players, the file should become SQLite, with parameterized
queries only. The storage sits behind one small module so that is one change.

## How friends work

- **Your friend code**: ten random characters, shown as text and as a link (`…/#friend=CODE`). After the `#`,
  so it stays out of server logs. You can replace it at any time, and the old one stops working.
  The QR scanner being built for joining rooms can read the link later.
- **Adding**: enter the code or open the link, see the name and picture, tap Add. The other person gets a
  request and accepts or declines. Opening a link never adds anyone by itself.
- **No search**, and no request from a leaderboard name: a public id is not enough to reach someone.
- **Removing** works for both sides at once, and nobody is told.
- **Blocking** also removes, and drops any request. To the blocked person it looks as if the request is
  still waiting. Only the person who blocked sees the block.
- **Joining**: a friend who is hosting shows a Join button when their room is public, or when they
  switched on "Friends can join my rooms" (off at first). Only the host's own device gives out the room's
  code, so a guest never opens somebody else's private room to their friends.
- Limits: 200 friends, 50 requests waiting, 200 blocks.

On the screen: a Friends button and sheet beside the account button, with a number when a request waits, and
a short row of online friends on the home screen, only for people who have friends.

## Online status

- The device tells the server it is here every 45 seconds while the hub is on the screen or it is in a room,
  and says goodbye when the page closes. After 150 seconds of silence, the server treats it as offline, which
  covers a phone that lost its signal.
- Friends see: online, or playing (which game), or offline. There is no "last seen".
- Only accepted friends get it, and the server checks that on every request, from both sides.
- **Appear offline** is kept with the account and applies to all its devices. The server then answers exactly
  as for someone who is away. A public room still shows its host's name in the open list, and the switch says so.
- Status is only in the server's memory: never in a file or a log.

## Threats

| Threat | What handles it |
|---|---|
| Injection | No database. Strict shape for every field; anything unexpected is refused, not cleaned up |
| Reading or changing somebody else's account | Every request carries the id and secret, checked first. The account acted on is always the caller's, never one named in the request |
| Guessing codes | Friend code about 49 bits, recovery code 128 bits, both random, with limits per network and in all |
| Listing users | No search or list. An unknown code and a malformed one get the same answer |
| Finding out you are blocked, or that someone appears offline | The answers are the same as for "waiting" and "offline"; tests compare them |
| Request spam | Needs the code, which can be replaced. Daily limits, a cap on requests waiting, blocking |
| Stolen server file | Secrets and recovery codes are only there as hashes of long random values |
| Names or pictures carrying HTML | Names go in as text (`textContent`) only; pictures are ids from a table |
| A stolen device secret | Sign out other devices, new recovery code. Secrets go in the body, never in an address or a log |
| Another website using a visitor's account | No cookies, so nothing is sent by itself; only the hub's own pages may call these routes |
| Another page on the same address reading the device's secret | The browser treats all of `ajccosta.github.io` as one site. Any other project published there must be trusted; an address of the hub's own would remove this |
| Flooding or filling the disk | Small bodies, limits per network and per account, a cap on accounts and on the file |
| A crash in the friends code | Loaded like feedback: if it cannot start, rooms and ratings carry on |

## Deleting an account

"Delete my account" in the account sheet, confirmed in a second step. At once, the server removes the player,
secrets, recovery code, Google link, ratings, history, friends on both sides, requests, blocks, settings,
totals and status. In other people's games and in tournaments they become "Deleted player", without an id. The
device then forgets its secret. Backups the owner made earlier still have the data until those are deleted,
and the page says so. Signing out only leaves the device.

Players also get a "Download my data" button: one JSON file with everything the server has on them.

## Moving what is already on a device

- The browser's player simply becomes the account, so ratings, games and tournaments are already in it.
- On first use, the name, the synced settings and finished Portals chambers are sent up.
- Signing in on a device that has a player of its own, to an account that already exists: the account wins, as
  today. The hub says first that this device's own ratings and friends will not be added. Settings come from the
  account and progress is merged. Ratings are never merged, since that could be used to cheat.
- The last 5 recordings stay on the device.

## How it would be built

One table each, so a new case is one entry: `SYNCED` (what follows the account and how two copies are merged),
`FRIEND_ACTIONS` (add, accept, decline, remove, block, unblock), `STATUSES` and `PICTURES`.

- `src/friends-rules.js`: pure rules for friends, status and checking input, used by both sides.
- `relay/friends.cjs`: the routes and the file, attached to the matchmaker the way `relay/feedback.cjs` is.
- `src/friends.js`: the sheet and the home row. `src/account-box.js` gains the code, picture and delete.
- Tests of the rules, and of the real server: one user against another's data, bad input, blocks, expired status,
  limits, deletion.
- Deploying: the server first, since the site hides friends until the server has them, then the site. Undoing:
  put back the previous server files; `friends.json` stays unused and `data.json` keeps its shape.

## The two choices

1. **Signing in**: keep Google and add a recovery code (recommended), or something else from the table.
2. **Where the data lives**: the VM we already use (recommended), or Firebase.
