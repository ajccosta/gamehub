# Trying table tennis on real phones

A prototype, to answer one question: does swinging a phone feel like hitting a ball? It's on no list;
`…/?try=tabletennis` opens it.

## What it needs

- A tablet or laptop for the table, and one or two phones for paddles.
- **An https page.** Browsers give a page the phone's motion only over https (`localhost` counts, but only
  on the machine itself). All the devices have to open the same address: the live hub doesn't have this game
  until the branch is published.

## The https page, without publishing

Tailscale can give this Mac's copy an https address that only your own devices on Tailscale reach. The tablet
and the phones need the Tailscale app, signed in and switched on. In this folder's repository, start the hub:

```bash
python3 -m http.server 8511 --bind 127.0.0.1
```

and in another terminal give it an address (this adds one entry to Tailscale's settings):

```bash
tailscale serve --bg --https=8511 http://127.0.0.1:8511
```

`tailscale serve status` shows the address, `https://<mac>.<tailnet>.ts.net:8511`. To take it away again:

```bash
tailscale serve --https=8511 off
```

## The trial

1. Tablet: open `<address>/?try=tabletennis` and press **Create room** (not *Play the computer*: with nobody
   joined, two computers play each other). Leave "This device shows the game" ticked.
2. Phone: open the same address and join with the room's code.
3. Tablet: **Start**. With one phone the computer plays the other side; with two they play each other.
4. Phone: tap **Use this phone as the paddle** and allow motion. Then hold it firmly and upright, at arm's
   length, its back to the big screen, and tap **The screen is behind the phone**.
5. The ring round the ball closes as it comes. Swing when it closes. **Hold the phone firmly**, with a strap or
   a case if there is one, and keep clear of people and the tablet.
6. If the paddle on screen points the wrong way after a while, press and hold **Hold to face the screen again**.

Start with help "Lots". Play a game to 5, then one with "Some".

## What to look at

The box on the table shows, for each player:

| Line | What it says | Hoped for |
| --- | --- | --- |
| readings a second | how often the phone's sensors speak | about 60 |
| Swing to screen | from the swing's fastest moment to the frame that shows it | under 100 ms |
| finding + sending + showing | where that time goes: the phone, the network, the table's screen | |
| Timing | how early (−) or late (+) swings are, usually | near 0 |
| hit, missed, never came, no ball | "never came": no swing was found for a ball; "no ball": one was found with no ball about | few of the last two |

The screen's own delay (a TV's especially) comes on top and can't be measured from the page.

Then the question itself: does the ball go where the swing meant, does a harder swing feel harder, does the
paddle turn as the hand does, and would you play another?

## Sending a recording back

If swings are missed or made up, press **Save the last minute** on the phone soon after. The file holds only
the sensors' readings and the counts. It can be played back without a phone:

- `node tools/swings.mjs <file>` lists the swings found in it; `start=1.6 fall=.85` tries other numbers (they are
  `TUNE` in `swing.js`).
- `…/?try=tabletennis&sensors=file` plays the file as if it were the phone.
- `&sensors=fake` is a made-up phone that swings on a tap or the space bar, `&sensors=auto` one that plays by itself.
