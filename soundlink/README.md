# Sending data between phones by sound: an experiment

The question: could phones play sounds to each other instead of using wifi or bluetooth? The hub now
uses it for pairing: **Pair by sound** in Play nearby (`src/nearby/talk.js`), with the modem in `src/nearby/sound/`.
The rest is the test page, `soundlink.html`, which no menu leads to.

**Answer: yes for pairing, just about for slow turn-based games, no for anything live.**
Everything below was measured in a simulated room. No real phone has played or heard any of it yet.

## How fast

Five ways of sending, one line each in `WAYS` (`src/nearby/sound/modem.js`). Time to send, and the share that arrived at the first
try with phones 50 cm apart on a table (20 tries each):

| Way | A code, 7 bytes | A ticket, 75 bytes | 250 bytes | Arrived |
|---|---|---|---|---|
| Audible, sturdy (`sure`) | 0.36 s | 1.34 s | 4.00 s, 500 bit/s | 100 / 100 / 100% |
| Audible, more at once (`bulk`) | 0.63 s | 0.63 s | 0.97 s, 2062 bit/s | 100 / 95 / 100% |
| Audible, side by side (`near`) | 0.18 s | 0.31 s | 0.60 s, 3333 bit/s | 60 / 0 / 0% (100% at 10 cm) |
| Barely audible (`high`) | 0.72 s | 3.87 s | 12.06 s, 166 bit/s | 100 / 100 / 100% |
| Barely audible, more at once (`highbulk`) | 0.64 s | 0.98 s | 2.00 s, 1000 bit/s | 100 / 85 / 65% |

- `sure` and `high` hold up in a loud room, at low volume, across the room (3 m) and in an echoing kitchen: 85% or more.
- `bulk` can't take the kitchen's echoes: codes arrive, anything longer doesn't.
- A wrong message was never taken for a right one.

With answers and resending, in seconds until everyone has it and has said so (middle of 6 runs):

| | `sure` | `bulk` | `high` |
|---|---|---|---|
| A code to one phone | 1.0 | 1.6 | 1.6 |
| A move (51 bytes) to the host | 1.6 | 1.6 | 3.7 |
| What a move changed (79 bytes) to 3 phones | 3.3 | 3.5 | 6.6 |
| The whole room (581 bytes, compressed) to 3 | 16 | 13, once 117 | 37 |
| 4 phones all speaking at once, 10 bytes each | 23 | 35 | 32 |

Only one phone can speak at a time, so more phones make it slower.

## What it's worth in the hub

Sizes are from one demo game of each game (`tools/soundlink/sizes.mjs`).

| Use | Needs | Verdict |
|---|---|---|
| Phones pairing without internet (`src/nearby/` tickets) | 71-151 bytes each way | **Best use.** 0.6-1.3 s each way for a usual ticket, with no second code to scan. |
| Controller code | 7 bytes | Works, 0.4 s. A QR is about as quick and asks for no microphone. |
| Room code | 4 bytes | Works, and one phone tells the whole room at once. Each phone must be listening first. |
| Turn-based moves | 51 bytes, then 79 to everyone | About 5 s a move with 4 phones, if only changes are sent. The hub sends the whole room today: 1471 bytes in the middle game, up to 21090. |
| Whole room | 581 bytes compressed | 13-16 s. Only for joining, if at all. |
| Controller | 39 bytes up to 83 times a second, 26 kbit/s | No: about 50 times too slow, and the shortest message takes 0.36 s. |
| Live games | repeats after 60 and 200 ms | No, for the same delay. Their sizes weren't measured. |

Pairing by sound needs microphone permission. That may also make browsers put the phone's real address in the ticket,
as camera permission does; not checked.

## What was only simulated

The room (`tools/soundlink/channel.mjs`): loudness, echoes, noise, clocks that differ and weak high notes are my
estimates. Real phones can be worse, above all:

- phones that keep their noise removal on whatever the page asks (the page says so when the browser admits it);
- speakers or microphones that are poor near 18 kHz, which `high` and `highbulk` need;
- iPhones, which may play quietly or change how they play while the microphone is on.

Checked in a real browser: the page, the audio code and two copies of the page talking, with their sound joined inside
the browser: 20 of 20 frames arrived, and 18 of 18 messages were answered, in 1.2 s each. In one run 4 frames were
also counted as broken though all 20 had arrived; it didn't happen again and the cause wasn't found. So don't read
"heard but broken" as lost: "One way" counts what was lost.

## Trying it on real phones

The microphone needs https or localhost, so opening the Mac's address over plain http won't do. Not tried yet.

**iPhone or Android, by Tailscale** (nothing public: only devices signed in to your tailnet can open it).
In this folder on the Mac, leave this running:

```bash
python3 -m http.server 8520 --bind 127.0.0.1
```

In another terminal:

```bash
tailscale serve --bg --https=8520 8520
```

Then open `https://<the Mac's tailnet name>:8520/soundlink.html` on each phone, with Tailscale on. To undo:

```bash
tailscale serve --https=8520 off
```

**Android by USB:** with the same server running and USB debugging on, `adb reverse tcp:8520 tcp:8520`, then open
`http://localhost:8520/soundlink.html` on the phone.

What to do, with two phones 50 cm apart and the media volume near the top:

1. Phone A is number 1, phone B number 2, both on "Audible, sturdy". Turn both microphones on, allow them, and read
   the line under the button: it names any clean-up still on.
2. On each: **Own voice**. It should hear itself 5 times. If it doesn't, the rest won't work on that phone.
3. On A: **One way**, 7 bytes. Read "heard of those sent" on B. Then the same from B to A.
4. On A: **There and back**, 7 bytes, then 75. Read the times and the tries a message on A.
5. Again with "Audible, more at once" and "Barely audible", then at 10 cm, at 3 m, and with people talking.

Compare with the tables above. If `sure` gets 7 bytes over at least 9 times in 10, pairing by sound is worth building.

## The files

In `src/nearby/sound/`, `modem.js` bytes to samples and back, `code.js` mending wrong bits, `dsp.js` the sums, `link.js` taking turns and
answers, `sound.js` and `ear.js` speaker and microphone, `page.js` the page (`link.js` and `page.js` are here). Everything but the last three is plain functions.
Measure again with `node tools/soundlink/measure.mjs` (1.5 min), `air.mjs` (phones together) and `sizes.mjs`.
