# Trying table tennis on real phones

The question to answer: does moving a phone feel like playing with a racket? The game is on the home screen,
under Action, 3D; `…/?try=tabletennis` opens the hub with it picked.

## What it needs

- A tablet or laptop for the table, and one or two phones for paddles. One phone plays against the computer.
- An https page, because browsers give a page the phone's motion only over https. The live hub is one, so open
  the same address on every device: <https://ajccosta.github.io/gamehub/?try=tabletennis>

## The trial

1. Tablet: open the address above and press **Create room** (not *Play the computer*: with nobody
   joined, two computers play each other). Leave "This device shows the game" ticked.
2. Phone: open the same address and join with the room's code.
3. Tablet: **Start**. With one phone the computer plays the other side; with two they play each other.
4. Phone: tap **Use this phone as the paddle** and allow motion. Then hold it firmly and upright in front of
   your chest, elbow bent, its back to the big screen, and tap **The screen is behind the phone**.
5. The paddle on screen goes where your hand goes. A ring shows where the ball will be: **carry the paddle
   there** (it fills when you can reach the ball) and swing through as the outer ring closes. A still paddle
   blocks; turning the wrist alone does little. **Hold the phone firmly**, with a strap or a case if there is
   one, and keep clear of people and the tablet.
6. The phone has no way to know its place but by adding up its own motion, so the paddle can wander. Resting
   the hand a moment between points settles it. If it is off, bring the hand back in front of your chest and
   hold **Hold to put the paddle back in the middle**.

Start with help "Lots". Play a game to 5, then one with "Some".

## What to look at

The box on the table shows, for each player:

| Line | What it says | Hoped for |
| --- | --- | --- |
| readings a second | how often the phone's sensors speak | about 60 |
| Hand to screen | from the hand being at the ball to the frame that shows the hit | about 80 to 100 ms; the game counts on 80 |
| finding + sending + showing | where that time goes: the phone, the network, the table's screen | |
| Off centre | how far from the paddle's middle the ball is hit, usually | getting smaller as you play |
| hit, out of reach, never met | "never met": the ball never got as deep as the paddle | few of the last |

The screen's own delay (a TV's especially) comes on top and can't be measured from the page.

Then the question itself: does the paddle go where your hand goes and stay there over a point, does the ball
go where the swing meant, does a harder swing feel harder, and would you play another?

## Sending a recording back

If the paddle wanders or jumps, press **Save the last minute** on the phone soon after. The file holds only
the sensors' readings and the counts. It can be played back without a phone:

- `node tools/swings.mjs <file>` lists the hand's moves in it; `home=5 rest=90` tries other numbers (they are `TUNE`
  in `hand.js`).
- `…/?try=tabletennis&sensors=file` plays the file as if it were the phone.
- `&sensors=fake` is a made-up phone that swings on a tap or the space bar, `&sensors=auto` one that plays by itself.
