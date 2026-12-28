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
6. **Your serve**: hold the hand still for a moment, then **lift the phone sharply** and the ball goes up, higher the quicker you lift. Let it come
   down and swing, about a second later, as it reaches the ring; forward or across, both count. An arrow at the top of the
   picture shows where the ball is while it is above it. If the lift isn't felt, **Throw the ball up** on the phone throws
   it, and **Serve for me** makes the whole serve. Nothing is lost
   by a bad throw, or by leaving the ball: it is caught, and you throw again. The computer serves by itself.
7. **An Android phone with ARCore** (most of recent years) is asked for its camera too (Chrome asks for "AR" or "3D map").
   Allow it, and don't cover the lens with your fingers: the phone then sees where in the room it is.
   The camera does lose its way at times, so the paddle also comes back to the middle by itself: within a couple of seconds when you
   hold still, much slower while you move, and faster for a moment after the camera lost its way. **Reach when the ball comes and go back to the front of your chest**, rather than waiting with
   the hand held out: a paddle held out to the side still creeps back in. A line at the bottom of the phone always says whether the camera is in use, and if not, why.
   *Without the camera* turns it off; leaving the full screen (Android's back) does too, and play goes on by motion.
8. Without the camera the phone has no way to know its place but by adding up its own motion. The paddle
   then goes the way your hand goes, though not as far on a slow or long reach, and drifts back to the middle within a couple of
   seconds if you hold it out. So play from in front of your chest and come back there after each stroke. Either way, if it is off, bring the hand back there and
   hold **Hold to put the paddle back in the middle**.

The phone gives a **short buzz** as the hand meets the ball, a little longer the harder the hit (45 to 80 ms), a
shorter one for the throw, and one when you tap *The screen is behind the phone*. If you don't feel that last one, the phone
isn't letting the page vibrate: look at its vibration settings (touch feedback, silent or do-not-disturb mode) and turn battery saver off.
iPhones can't vibrate for a web page.

A phone that reloads its page, or loses it, makes the match wait until **Use this phone as the paddle** is tapped again.

Start with help "Some", which is what a new room has. Play a game to 5, then one with "Lots" if too few balls land, or
with "None" to have it all left to your swing.

| Help | What it does | What still loses the point |
| --- | --- | --- |
| Lots | turns every shot to where it lands and slows one that is too fast | not getting to the ball |
| Some | turns a shot most of the way, and slows a serve that is too fast | too hard, too softly, a paddle tilted too far, not getting there |
| None | nothing | all of that, and a paddle a hand's width from the ball |

Things to try: brush up the ball (topspin: it dips, and jumps forward off the table), brush down (backspin: it floats and
stays low), hit as hard as you can, and serve with a slow and a quick lift, straight, across and brushed. The phone says
after each hit how fast it was and which spin it had, and both screens say why a ball went out or in the net.

## What to look at

The box on the table shows, for each player:

| Line | What it says | Hoped for |
| --- | --- | --- |
| readings a second | how often the phone's sensors speak | about 60 |
| Hand to screen | from the hand being at the ball to the frame that shows the hit | about 40 to 60 ms; the game counts on 40 |
| finding + sending + showing | where that time goes: the phone, the network, the table's screen | |
| Off centre | how far from the paddle's middle the ball is hit, usually | getting smaller as you play |
| hit, out of reach, never met | "never met": the ball never got as deep as the paddle | few of the last |

The screen's own delay (a TV's especially) comes on top and can't be measured from the page.

And the buzz: can you feel each hit while swinging, is it light enough, and does it come as the paddle meets the ball?

And the serve: does the ball go up when you lift the phone, only then, and is there time to swing at it?

Then the question itself: does the paddle go where your hand goes and stay there over a point, does the ball
go where the swing meant, does a harder swing feel harder, and would you play another?

## How the phone knows where it is

Adding up motion twice makes any mistake grow with time. At first only a rest of the hand put it right, but a
recording of a person playing showed why the paddle seemed to do as it liked: a slow, even move is as steady as a
rest, so it was taken for one and stopped on its way. Now nothing the hand does stops the paddle. What the motion adds up
to is let go of instead, as by a damped spring to the middle, a firmer one after hard swings, whose mistakes are larger
(`pull`, `firm` and `hard` of `TUNE` in `hand.js`). The price is that a long or slow reach falls short.

No choice of numbers makes motion alone exact, so other ways were weighed:

| Way | For | Against |
| --- | --- | --- |
| Motion alone | every phone, no camera | rough: right about a stroke, not about a place |
| No place at all: how the phone is turned and when it swings move the paddle, with help to the ball | can't wander | the flick of the wrist that didn't feel like a racket |
| The tablet's front camera looks for the phone or the hand | works for iPhones too | a model to download and run on the tablet beside the 3D table, blur, how far is a guess, the player has to stay in the picture and in the light |
| **The phone's own camera, through ARCore** (WebXR) | a true place in the room; Android does the looking and the page gets the place, no picture | Android with ARCore only, light, a little late, a warm phone |

The last is built, on top of the first: the motion gives the quick part, the camera (`camera.js`) keeps it where it is
(`eye.js`, and `look` in `hand.js`). Same made-up phone, camera 50 ms late: usually 1.5 cm off, at most 2 cm. If it loses
sight during fast swings, much the same. **These numbers come from a simulation: they say that the sums are right, not that it feels right.**

Only a real phone can say: whether ARCore keeps its place through a real swing, how late it is, whether the motion
sensors keep their pace beside it, and how warm the phone gets.

The numbers of the motion-only way were set by one recording of one person, so another player may want others. How
much a swing's speed should count is still a guess. A recording made with the camera on has the true place beside the motion, so it
is worth the most: `tools/swings.mjs` says how far motion alone strays from it. Ones without it are read as before.

A real phone does lose its place: held close to the body or swung fast, ARCore sometimes takes the room to be elsewhere and turned
another way from one frame to the next, or drifts off and then sees nothing for seconds, and later finds its first room again. The
hand stays where the motion says it is when the room jumps (`jump`), but whatever it was carried by meanwhile stays with it, and
nothing in the readings tells that from a hand held out on purpose. So the paddle is drawn to the middle all the time (`drawn`, and `quick`, the speed
from which a hand is going somewhere). That itself takes the paddle from where the hand is when it is held out, so it is gentle as long as
nothing speaks against the camera, and firm (`unsure`) after each jump, until as much is drawn as the jump may have left (`doubt`). An error
the phone noticed is gone in about a second of waiting, one it didn't in about three. All of it is in `hand.js`. While the camera sees nothing the paddle still goes by motion alone.

What is left the help makes up for: in the last 0.4 s before the ball is there, the paddle leans towards it, half of the way with "Lots",
a little less with "Some", not at all with "None" (`lean` in `rules.js`). When you swing, which way and with what face stays yours.

## Why a lift throws the ball

There is one phone, and it is in the racket hand, so the free hand's throw can't be felt. A lift was picked because
it is the nearest thing to a throw the phone can feel, it is short and starts from rest, which is what the sensors
measure best, and the eyes stay on the big screen. A lift felt by mistake costs nothing. A tap is surer but takes a look at the
phone and a thumb off the grip, so it is the second way.

The ball goes up higher than a hand's throw would send it, about 1.3 m, because the hand that threw it also has to draw back and
swing: recorded swings came about a second after the throw, and the ball used to be down before that. How sharp a lift has to be (`LIFT` in `hand.js`)
was a guess that heard every serve of the first real recording. Strokes in play sometimes look like one too, which is why it
only counts while you hold the ball to serve. `tools/swings.mjs` prints those it hears.

## Recording how you move

This is what the tracking is worked out from: moves whose meaning is known. It takes about eight minutes.

1. Set the game to **21 points**, so it lasts, and start it as above with one phone. Prefer the phone's browser:
   the hub's Android app can't share or save this kind of file.
2. Turn the phone's sound up: a beep marks each start and end.
3. On the big screen, **Film the player**, then **Start filming**, if it has a camera that sees you, your arm and the
   phone. A red dot shows while it films; there's no sound. Another device filming from the side works too, with
   the taps below to line it up.
4. Phone, once the paddle is on screen: **Record how you move**, then **Start**. The match waits meanwhile.
5. **Tap the screen firmly three times.** The sensors feel it and a film shows it (the screen flashes), so the two
   can be laid side by side.
6. For each move: read it, press **Start**, get ready during the three beeps, move until the double beep. Went
   wrong? **Do the last one again**. Done before the time is up? **Tap the screen three times, quickly**: the phone
   buzzes and the next move comes. The taps themselves are left out of the move. That ends *Play* too.
7. **Play**: up to four minutes against the computer, moving the way you *want* it to work. Don't chase the
   paddle on the screen when it wanders. **Finish playing** ends it sooner, and so does the end of the match.
8. Three taps again. The recording goes to the big screen by itself; wait until the phone says **The big screen has
   it**. If it can't, **Share** and **Save** on the phone still work.
9. On the big screen, **Stop filming**, then **Download everything (.zip)**, on the table, beside the result, in the lobby or at home: every phone's recordings, saved last
   minutes too, and the films. They are only in that page until then, so don't close it first. **Share** is there for
   browsers that share zip files; Chrome doesn't, and downloads it instead.

The zip is `table-tennis-K7QM-….zip`, which `node tools/swings.mjs` reads as it is. In it, a recording is
`table-tennis-K7QM-….json` (shared from the phone it is .txt, because Chrome shares no .json), a last minute
`table-tennis-minute-K7QM-….json`, and the film
`table-tennis-film-K7QM-….mp4` (or .webm where the browser can't make mp4). **The same four letters mean they belong together.** Where a browser
can't share files, Share saves them instead; in WhatsApp, attach them as a *document*, which also keeps the film as it is.

The phone's file holds the sensors' readings, what the camera's processing gave, which move each stretch is, the ball,
the paddle and the hits during play, the match's settings and count, and the kind of phone and browser. No sound,
pictures or names. Of the camera it has every frame: where the phone was, or that it was lost or only guessed, how
old the news was, when the camera's state changed and why, and what the hand made of each place (`KINDS` in `sensors.js`
lists them all). It is enough for `tools/swings.mjs` to work the hand out again as the phone had it. `record.js` has the moves (one
table) and describes the file.

The film has a strip under the picture with the phone's letters and the time by the match's clock, in ms. A reading at `t` in
the phone's file is where the strip says `t - clock.page + clock.host`. A file of it ends at 60 MB, as WhatsApp's
limit for a video is 64, and the film goes on in the next (they overlap for a moment). After four, about forty minutes, it stops by itself and says so. Nothing is sent anywhere until you share it.

### A whole game

To record a match as it is played, without the moves:

1. While the phone is being faced to the big screen, tap **Record the whole game**: it starts with the match. Or tap it any
   time later, above the paddle; it records from then on. With two phones each records its own.
2. **Start filming** on the big screen first, if you want the film too.
3. Play. The phone shows a red dot and the time. It stops when the match ends, or with **Stop recording**, tapped twice.
4. Wait until the phone says **The big screen has it**. The film stops by itself then, if the match is over. **Download everything (.zip)** has both;
   the recording is `table-tennis-game-K7QM-….json`.

It is about 0.6 MB a minute. It stops at 40 minutes or 28 MB, whichever is first; the phone says so, the match goes on, and what
was recorded is sent at its end. The phone keeps a copy as it goes, in the browser's own storage, until the big screen has it,
it was shared or you throw it away. So if the page is loaded again only the last few seconds are lost: the first part is sent
(the match waits for that), and within two minutes of it the rest of the match is recorded as a second file.

`tools/swings.mjs` tells such a file point by point: the score, who won it and why, hits and misses, how long the camera had no
place, how often the room jumped, how far and how fast the hand went.

If only one moment went wrong, **Share the last minute** keeps the readings, the count, the settings, the camera's part and what
happened in the game (throws felt or asked for, swings sent, catches, hits): `minute` in `record.js` lists it.

Either file plays back without a phone:

- `node tools/swings.mjs <file>` lists the moves and what the tracking made of them; `pull=.8 rest=400` tries other
  numbers (they are `TUNE` in `hand.js`).
- `…/?try=tabletennis&sensors=file` plays the file as if it were the phone.
- `&sensors=fake` is a made-up phone that swings on a tap or the space bar, `&sensors=auto` one that plays by itself.
