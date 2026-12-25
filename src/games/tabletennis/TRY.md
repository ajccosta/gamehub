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
6. **Your serve**: hold the hand still for a moment, then **lift the phone sharply** and the ball goes up. Let it come
   down and swing through it when it reaches the ring. Tapping the paddle on the phone throws it too. Nothing is lost
   by a bad throw, or by leaving the ball: it is caught, and you throw again. The computer serves by itself.
7. The phone has no way to know its place but by adding up its own motion, so the paddle can wander. Resting
   the hand a moment between points settles it. If it is off, bring the hand back in front of your chest and
   hold **Hold to put the paddle back in the middle**.

A phone that reloads its page, or loses it, makes the match wait until **Use this phone as the paddle** is tapped again.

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

And the serve: does the ball go up when you lift the phone, only then, and is there time to swing at it?

Then the question itself: does the paddle go where your hand goes and stay there over a point, does the ball
go where the swing meant, does a harder swing feel harder, and would you play another?

## Why a lift throws the ball

There is one phone, and it is in the racket hand, so the free hand's throw can't be felt. A lift was picked because
it is the nearest thing to a throw the phone can feel, it is short and starts from rest, which is what the sensors
measure best, and the eyes stay on the big screen. A lift felt by mistake costs nothing. A tap is surer but takes a look at the
phone and a thumb off the grip, so it is the second way. How sharp a lift has to be is a guess (`LIFT` in `hand.js`)
until a recording has real ones: `tools/swings.mjs` prints those it hears.

## Recording how you move

This is what the tracking is worked out from: moves whose meaning is known. It takes about eight minutes.

1. Set the game to **21 points**, so it lasts, and start it as above with one phone. Prefer the phone's browser:
   the hub's Android app can't save this kind of file.
2. Turn the phone's sound up: a beep marks each start and end.
3. If you can, have another device film you from the side, with the phone, your arm and the big screen in the
   picture. The film is yours to keep or send; the game never sees it.
4. Phone, once the paddle is on screen: **Record how you move**, then **Start**. The match waits meanwhile.
5. **Tap the screen firmly three times.** The sensors feel it and a film shows it (the screen flashes), so the two
   can be laid side by side.
6. For each move: read it, press **Start**, get ready during the three beeps, move until the double beep. Went
   wrong? **Do the last one again**.
7. **Play**: up to four minutes against the computer, moving the way you *want* it to work. Don't chase the
   paddle on the screen when it wanders. **Finish playing** ends it sooner, and so does the end of the match.
8. Three taps again, then **Save the recording**, before anyone presses *Back to lobby*. An iPhone opens
   its share sheet (*Save to Files*), others download it. Send that file, `table-tennis-….json`, a few
   megabytes, along with the film if there is one.

The file holds the sensors' readings, which move each stretch is, the ball, the paddle and the hits during play, all
on one clock, the match's settings and count, and the kind of phone and browser. No sound, pictures or names.
Nothing is sent anywhere until you share it. `record.js` has the moves (one table) and describes the file.

If only one moment went wrong, **Save the last minute** keeps just the readings and the count.

Either file plays back without a phone:

- `node tools/swings.mjs <file>` lists the moves and what the tracking made of them; `home=5 rest=90` tries other
  numbers (they are `TUNE` in `hand.js`).
- `…/?try=tabletennis&sensors=file` plays the file as if it were the phone.
- `&sensors=fake` is a made-up phone that swings on a tap or the space bar, `&sensors=auto` one that plays by itself.
