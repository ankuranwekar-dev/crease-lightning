import type { Rng } from '../core/rng';
import { fill } from '../audio/script';
// Two invented voices. B = Barnaby Crisp, a dry old pro. D = Dex Valentine, who has never knowingly under-reacted.
export const VOICES = { B: 'BARNABY CRISP', D: 'DEX VALENTINE' } as const;
// {b} batter  {w} bowler  {f} fielder  {s} score  {t} batting team  {n} number  {r} region  {k} km/h  {x} shot
const C: Record<string, string> = {
dot: `B:Nothing doing there.
B:Defended. As one should.
B:On a length again. He'll not be driven from there.
D:Come on, somebody do something!
B:That's a good, honest dot ball.
B:Watchful from {b}.
B:Straight to the man. Dot ball.
D:Tight! Really tight from {w}.
B:He'll take that all day, the bowler.
B:Played with respect.
D:No way through!
B:Good cricket, that. Both of them.
D:He wants to go, he really wants to go... and he doesn't.
B:Solid enough.
B:Not a run in it.
D:{w} is all over him here!
B:Patience. Remember patience?
B:That's what the coaching manual is for.
D:Pressure building, you can feel it!
B:Fielded, and no nonsense about it.
B:{b} has a look down the pitch, as if it did something.
D:Can't get it off the square!
B:Another one for the maiden enthusiasts.
B:Well bowled. Well watched.
D:Ooh, that was right on the money!`,
leave: `B:Left alone. Sensible man.
B:He knew where his off stump was. Always a comfort.
D:Brave leave! That wasn't missing by much!
B:Nothing to see there, and {b} saw it.
B:Let it go. So much of batting is letting go.
D:Whistles through to the keeper!
B:Good judgement.
D:Shoulders arms, and lives to tell the tale!
B:He'll make the bowler come to him.
B:Carries through nicely.
D:Don't leave too many like that, my friend!
B:A ball for the scrapbook. Nobody's scrapbook.`,
beaten: `D:OOH! Past the edge!
B:That was too good for him.
D:How did that miss everything?
B:Played and missed. It happens to better men.
D:Jaffa! An absolute jaffa from {w}!
B:He's groping there, as my old coach would say. Kindly.
D:A coat of varnish, that's all that saved him!
B:Beat the bat, beat the lot.
B:{b} plays the ball he expected. That wasn't it.
D:The bowler can't believe it! I can't believe it!
B:Late movement. Very late.
B:That deserved more than a sigh.
D:Hands on heads all round!
B:Nearly. The cruellest word in bowling.
D:Through the gate and over the top!
B:He won't enjoy the replay.`,
single: `B:Pushed away for one.
B:One run, and the field changes over.
D:Quick feet, quick run!
B:Dropped short of the man, and they're through.
B:Just a little push. Good hands.
B:Easy single. Keeps things ticking.
D:Off they go, quick one!
B:Good running. Nothing flashy.
B:Turns the strike over.
D:Yes, one, come on!
B:One more to {t}.
B:Into the gap and they stroll through.
D:Stolen! Cheeky single!
B:Worked away to {r}.
B:That's how you build an innings. One brick.
D:Calls early, runs hard, love it!
B:Down to {r}, just the one.
B:Nicely placed. No fuss.
D:They're busy out there!
B:Rotating the strike, as the young people say.`,
two: `B:Two, with something to spare.
D:Great calling, great running!
B:They ran the first one hard. That's the secret.
B:Back for the second, comfortably.
D:They'll come back! Two!
B:Good running between the wickets.
B:Placed it well, and got what he deserved.
D:Push it, push it... yes, two!
B:Two more. {s}.
B:The fielder had some ground to cover.
D:Turning hard for the second!
B:Hit into the space at {r}. Two.
B:Honest runs, those.
D:Legs like pistons!
B:That's intelligent batting.`,
three: `D:Three! They've run three!
B:All run. One feels tired just watching.
D:They never stopped running!
B:Pulled back inside the rope. Three.
B:Fine chase, fine throw, and still three runs.
D:Look at them go! Three all the way!
B:You don't see many of those these days. Pity.
B:The outfield held that up just enough.`,
four: `D:FOUR! Cracked away!
B:That didn't need running.
D:Boundary! Get in!
B:The gap was there, and he found it.
B:That's four, and it was never in doubt.
D:Bang! {r}! Four!
B:Lovely stroke. Quite lovely.
D:He's nailed it! Race you to the rope!
B:Timing. You can't buy it.
B:Oh, that is out of the top drawer.
D:Gone! Don't bother chasing that!
B:Through {r}, and the fielder merely waves it goodbye.
D:Shot! What a shot!
B:He leaned on it. That's all he did.
D:Four more! {b} is flying!
B:Too short, too wide, too easy.
B:Bad ball. Good punishment.
D:That's hit like a tracer bullet!
B:Pierced the field. Beautifully.
D:Pick that out of the advertising boards!
B:The bowler asks a question. That was a full answer.
B:Four. {s}.
D:The crowd loves it! I love it!
B:You could frame that.
D:Smoked it! Absolutely smoked it!
B:Placement over power. My kind of cricket.
D:Sweet as a nut!`,
fourEdge: `D:Edged... and it's gone for four!
B:Not where he meant it. The scorebook won't mind.
D:Off the edge! He'll take it!
B:The bowler will want a word with the universe.
B:Streaky. But they don't ask how.
D:Lucky, lucky, lucky! Four!
B:Through the vacant slips. {w} looks to the heavens.
B:Four runs, and an apology in the eyes.
D:Fine, fine... too fine for anybody!
B:He plays it with all the control of a dropped tray.`,
six: `D:SIX! That's enormous!
B:Up, and over, and gone.
D:Hit it as if it owed him money!
D:It's up... it's away... it's GONE!
B:Well, that's a long way back.
D:{n} metres! Somebody phone air traffic control!
B:Clean as a whistle. Six.
D:Out of the ground! Nearly out of the postcode!
B:He hit that very hard indeed.
D:Maximum! {b}, take a bow!
B:The fielder looked up, and kept looking up.
D:Mind your heads in row Z!
B:I'd call that emphatic.
D:Monster! Absolute monster!
B:That was in the slot, and it stayed there for about a tenth of a second.
D:Into the crowd! Souvenir time!
B:Six. {s}. The bowler reconsiders his career.
D:He's launched that into next week!
B:Beautifully struck. Hardly any effort.
D:Bosh! See you later!`,
bowled: `D:BOWLED HIM! Timber!
B:Bowled. Through him, frankly.
D:Knocked him over! {w} strikes!
B:The stumps are a mess, and so is {b}'s mood.
D:Clean bowled! Off you go!
B:Missed it, and at that pace you only miss once.
D:The furniture is everywhere!
B:That one kept coming, and he didn't.
B:Straight ball. Still the best ball there is.
D:Pegs back! What a delivery!
B:He heard it. That's always the worst part.
D:Goodnight, {b}!
B:Gone for {n}. Beaten all ends up.
D:Right through the gate! Oh, that's a beauty!`,
playedOn: `D:He's dragged it on! Would you believe it!
B:Off the inside edge and into the stumps. Miserable way to go.
B:Chopped on. He'll replay that one tonight.
D:Played on! {w} doesn't care how they come!
B:Bat, then stumps. Wrong order.
D:Own goal! That's an own goal!`,
lbw: `D:That's plumb! Up goes the finger!
B:Out. Dead in front.
D:LBW! He knew it! We all knew it!
B:He was struck in line, and that was that.
B:The umpire needed very little persuading.
D:Huge appeal... and he's GIVEN him!
B:Playing across a straight one. Tut.
B:Pad first, then regret.
D:Trapped in front! {w} is off celebrating!
B:Hitting middle, I'd have thought. So did the umpire.
D:Stone dead!
B:Gone for {n}. No complaints.`,
lbwNo: `D:HOWZAT? ...Not out!
B:Big shout. Not out.
D:Ooh, that was close! The umpire shakes his head!
B:Enthusiastic. Optimistic. Not out.
B:Going down, or going over. Not going to be given.
D:They're all up! ...And they're all sitting down again.
B:The umpire is unmoved. Quite right.
D:What was wrong with that?
B:Benefit of the doubt, as the good book says.
B:A lot of noise. No wicket.`,
caught: `D:In the air... TAKEN!
B:Straight down {f}'s throat.
D:Got him! {f} holds on!
B:He picked out the man. Unhappily.
D:Up it goes... {f} is under it... yes!
B:Good catch. Poor choice.
B:He'll wonder why he played that.
D:Safe as houses! {b} has to go!
B:Gone for {n}. That's a gift, nicely wrapped.
D:Caught! And {w} is pumped up!
B:Hit in the air, and there was a man there. Simple game.
D:What a catch! What a CATCH!
B:The plan worked. They do, sometimes.
B:Pocketed. {s}.`,
caughtBehind: `D:NICKED IT! Taken behind!
B:Thin edge, and the keeper does the rest.
D:Feather! And {f} gobbles it up!
B:The faintest of touches. Enough.
B:Drawn into the stroke. Classic dismissal.
D:Edge and gone! {w} has his man!
B:He had to play at it. That's the art.
D:They heard that in the car park!
B:Good line, good length, good night.
B:Caught behind for {n}.`,
caughtSlip: `D:Edged... and taken in the slips!
B:To slip, and beautifully held.
D:{f}! What hands!
B:That's what he's there for.
B:Squared him up, found the edge. Textbook.
D:Snapped up! The cordon goes mad!
B:Low, sharp, and safe. {b} is gone.
D:Reflexes! That's a stunner!
B:The slips have been waiting for that all day.
B:Out for {n}. The ball did just enough.`,
runout: `D:He's RUN OUT! Chaos in the middle!
B:Run out. Somebody's fault, and they'll discuss it later.
D:Yes, no, wait... GONE!
B:Never a run there. Never.
D:Brilliant from {f}!
B:He's short of his ground, and short of an alibi.
B:The unluckiest way, or the silliest. Take your pick.
D:Mix-up! Oh, what a mix-up!
B:Criminal. There's all the time in the world.
D:Bails off, man out, roof off!`,
hitwicket: `B:He has trodden on his own wicket. You don't see that every season.
D:Hold on! The bails are off! He's hit his own stumps!
B:Hit wicket. The bowler will take it, and say nothing.`,
stumped: `D:Stumped! Lightning from the keeper!
B:Out of his ground, and that's that.
D:Whipped them off! He's miles down!
B:Beaten in the flight, beaten off the pitch, beaten by the gloves.
D:He's gone walkabout! And he's not coming back!
B:Smart work by {f}.
B:Lured, and lost. Proper spin bowling.
D:Blink and you missed it!`,
drop: `D:Down! It's gone DOWN!
B:He'll see that one in his sleep.
D:DROPPED! Oh no, no, no!
B:Put down. Those can be expensive.
D:He's shelled it! {f} can't believe it!
B:Straight in, straight out.
B:That should have been taken.
D:Butterfingers!
B:A life for {b}. Let us see what he does with it.
B:{f} would like the ground to open.
D:Get the glue out!
B:Tough chance. But it is a chance.`,
wide: `B:Wide. That's a free run.
D:Way down the leg side!
B:Lost his line completely there.
B:Extras. No captain likes extras.
D:He'd have needed a ladder for that one!
B:The umpire stretches. Wide ball.
B:Untidy.
D:Where's that going?`,
noball: `D:No ball! He's overstepped!
B:No ball. That is entirely avoidable.
B:The front foot has gone too far. It's a white line, not a suggestion.
D:The siren goes! And there's a gift coming!
B:No ball. The captain has found something to look at in the distance.
D:Over the line!`,
bye: `B:Byes. The keeper won't like that column.
D:Past everybody! They'll run!
B:Through the keeper. They pinch some byes.
D:Keeper's missed it! Go, go, go!`,
legbye: `B:Off the pad, and they'll take the leg bye.
B:Leg bye. They all count.
D:Off the leg and away!
B:Not off the bat, but off they go.`,
spinGood: `B:Look at the turn on that.
D:It's spinning like a top out there!
B:Drift, dip, turn. Everything but the wicket.
B:He gave that a real rip.
D:Square! It's turned square!
B:Tossed up. An invitation, not a gift.`,
fast: `D:{k}! That's rapid!
B:{k} kilometres an hour. Rather brisk.
D:He never saw that! Did you see that? I didn't see that!
B:Genuine pace. There's no answer to it, only survival.
D:Speed gun's smoking! {k}!`,
yorker: `D:Yorker! Right in the blockhole!
B:Perfect yorker. Hard ball to bowl. Harder to hit.
D:Toe-crusher!
B:Dug out, just.
D:Mind your feet!`,
bouncer: `D:Bouncer! That's got his attention!
B:Short, sharp, and not at all friendly.
B:He gets underneath it.
D:Right past the badge on his helmet!
B:Chin music, they call it. I call it Tuesday.`,
fifty: `D:FIFTY for {b}! What a knock!
B:Half-century. Raises the bat, as he should.
B:Fifty, and he's earned every one.
D:Fifty up! Now go big!
B:A fine half-century from {b}. The job isn't done.
D:Lift that bat, son! Fifty!`,
hundred: `D:HUNDRED! {b} has done it! Get on your feet!
B:A hundred. There is no better feeling in this game.
D:Three figures! Oh, what a moment!
B:That is a century of real class.
D:Helmet off, arms wide, a HUNDRED!
B:Wonderful innings. Truly.`,
fifer: `D:FIVE wickets for {w}! Unbelievable!
B:Five for {w}. He'll keep that ball.
D:Five-for! Lead them off, big man!
B:A superb spell. Five wickets.`,
maiden: `B:Nothing off it. Splendid stuff.
D:Dot, dot, dot, dot, dot, DOT!
B:A maiden. How I've missed them.
B:Six balls, no runs. Lovely.
D:Not one run! They're strangling them!
B:Maiden over. The purists stir in their seats.
D:Squeeze, squeeze, squeeze!`,
bigOver: `D:{n} off the over! Carnage!
B:{n} from it. The captain needs a new idea.
D:That over went to all parts!
B:Expensive. Very expensive.
D:{t} have put their foot down!`,
overQuiet: `B:{n} from the over. {s}.
B:End of the over. {s}.
D:Good over that! {s}!
B:And we'll change ends. {s}.
B:{n} off it. Steady.
D:{s}! Who's on top? You tell me!
B:Nicely balanced, this.
B:{t} are {s}.`,
chaseTight: `D:I can't look! I CAN look! What a game!
B:This is going to the wire.
D:Every single ball matters now!
B:One hit either way. Splendid.
D:My heart can't take it!
B:Nerves of steel required. Few people have them.`,
winRuns: `B:They held their nerve, and they win.
B:All over. {t} by a distance, or by enough.
D:They've DONE it! {t} win!
B:And that's the match. Well played, {t}.
D:It's all over! {t} take it!
B:A deserved win. They bowled with brains.
D:Scenes! Absolute scenes!`,
winWkts: `D:That's IT! {t} have won it!
B:Home, and the job is done.
D:They've chased it down! {t} win!
B:Finished in style. Well batted.
D:Get in there! What a chase!`,
tie: `D:It's a TIE! I don't believe it!
B:A tie. All that, and nothing between them.
D:Nobody's won! Everybody's won! What a game!`,
draw: `B:A draw. And a fine game of cricket, too.
B:Honours even. Explain that to an American.
D:Five days and nobody won! I loved it!
B:They shake hands. The draw is a noble thing.`,
start: `B:Good morning. I'm Barnaby Crisp, and he is unavoidable.
D:Dex Valentine here! Are you ready? I am SO ready!
B:A fine day for it. Let's have some cricket.
D:Full house! Big game! Here we go!
B:The umpires are out. The kettle's on.
D:New ball, big stage, let's PLAY!
B:Conditions look fair. We shall see.
D:Turn it up! It's match day on Prism Sport!`,
newBat: `B:{b} comes to the crease.
D:Here's {b}! Big moment!
B:In comes {b}. A bit of repair work to do.
B:{b} takes guard. Middle and leg, by the look of it.
D:{b}, walking out with a swagger!
B:Next man in is {b}.
D:What can {b} do for us today?`,
hatTrick: `D:He's on a HAT-TRICK! Everybody up!
B:Two in two. This is a hat-trick ball.
D:Bring the field in! Bring everybody in!
B:Hat-trick ball. Even I am leaning forward.`,
hatDone: `D:HAT-TRICK! HAT-TRICK! I've lost my voice!
B:Three in three. Extraordinary. Quite extraordinary.
D:That's history! That's HISTORY!`,
misfield: `B:Misfield. That's a run given away.
D:Oh, he's let it through!
B:He'll want to see that again. No, he won't.
D:Through the legs!
B:Sloppy.`,
lunch: `B:That is lunch. {s}. There will be soup.
D:LUNCH! What a session! {s}!
B:The umpires remove the bails. {s} at lunch.
D:I need a sandwich and a lie down!
B:Two hours, honest cricket. {s}.
B:Lunch. The best session of the day, some say.`,
tea: `B:Tea. The best word in the language. {s}.
D:TEA! And I'm not leaving my seat!
B:They go in for tea. {s}.
D:Forty overs of drama and a biscuit!
B:Tea is taken. The shadows are getting longer.
B:{s} at tea. All to play for.`,
greatStop: `D:What a stop! Full stretch!
B:Saved a certain boundary there.
D:He flew! Did you see him fly?
B:That's as good as four runs. Better, actually.
D:Superman in the covers!`,
}
const LINES: Record<string, { v: 'B' | 'D'; s: string }[]> = {};
for (const [k, t] of Object.entries(C)) LINES[k] = t.trim().split('\n').map(l => ({ v: l[0] as 'B' | 'D', s: l.slice(2) }));
export const lineCount = () => Object.values(LINES).reduce((a, l) => a + l.length, 0);
export const LINE_KEYS = Object.keys(LINES);
const recent: string[] = [];
export interface Said { v: 'B' | 'D'; /** as shown */ s: string; /** the recordings that make it up */ clips: string[] }
/** Picks a line that has not been used lately, and fills in the blanks for the caption and for the voice. */
export function say(key: string, rng: Rng, v: Record<string, string | number> = {}, has: (v: 'B' | 'D', c: string) => boolean = () => true): Said | null {
  const all = LINES[key]; if (!all) return null; const made = all.map(l => ({ l, q: fill(key, l.s, v) })), ok = made.filter(m => m.q.clips.every(c => has(m.l.v, c))), pool = ok.length ? ok : made, c = pool.filter(m => !recent.includes(m.l.s)), m = rng.pick(c.length ? c : pool);
  recent.push(m.l.s); if (recent.length > 60) recent.shift(); return { v: m.l.v, s: m.q.text, clips: m.q.clips };
}
export const ALL_LINES = Object.entries(LINES).flatMap(([key, l]) => l.map(q => ({ key, ...q })));
