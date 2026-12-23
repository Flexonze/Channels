# Growth plan, 2026-12-15

Approved by the person on 2026-12-15. The diagnosis behind it, with every number, is the "Quickplay channel diagnosis and growth plan" page. In the first 22 days the long videos drew about 1,300 views and the Shorts about 5,100, and the channel reached 9 subscribers. The Partner Program needs 1,000 subscribers and 4,000 watch hours, and reviews the whole channel for looking mass produced.

What the person asked for: keep long quizzes at about nine minutes, raise upload volume, no manual steps, don't touch anything already public, don't delete videos.

## What was built

| Plan | Where |
|---|---|
| A host's voice, and a different game each weekday | `data/formats.json`, `scripts/lib/modes.ts`, `narration.ts`, `voice.ts`, `src/scenes/QuestionScene.tsx` |
| Five art directions tested by click rate, winner locked in | `src/brand/theme.tsx`, `src/scenes/Thumbnail.tsx`, `data/styles.json`, `scripts/lib/styles.ts` |
| Three Shorts a day in mixed styles, each ending on a subscribe card | `pickShorts` in `modes.ts`, `src/scenes/ShortScenes.tsx` |
| Topic mix: weak topics retired, music kept and tagged | `retired` in `data/topics.json`, `qp song-clips` |
| Progress bar, running score, level sounds | `src/brand/Hud.tsx`, `LevelCard.tsx`, `scripts/make-sfx.py` |
| Playlists | `data/playlists.json`, `scripts/lib/playlists.ts` |
| Seasonal topics | `season` in `data/topics.json` |
| Weekly report that adjusts the pipeline | `qp report`, `scripts/lib/report.ts`, `data/reports/` |

## The week

Classic levels on Monday, speed round on Tuesday, blurred reveal on Wednesday, real or fake on Thursday, A B C or D on Friday, zoomed in on Saturday, higher or lower on Sunday. Seven games and five looks meet in every combination once in 35 days, so a look's click rate isn't really a game's.

## How the art test decides

YouTube's daily reach report gives impressions and click rate per video, about two days late. Each long video's first 14 days count.

Summing clicks over impressions would be wrong here. In the first three weeks one video had 6,326 impressions and the typical one under 100, and click rates differed between videos by about 43% beyond chance. So each video is one noisy reading of its look (a random-effects model on the log odds), and the test asks how likely each look is to be the best.

- Looks take turns until each has 2 videos with data.
- Then, weekly, each look's share of uploads follows its chance of being the best, never under 8%.
- One is locked in at a 75% chance of being the best, with at least 4 videos, 1,500 impressions and 28 days.

Simulated on the channel's real impression counts: a look with twice the click rate locks in after about 5 to 6 weeks, one 50% better after 7 to 10, and looks that are really the same mostly never lock. When it did lock on a real difference, it picked the right look at least 9 times in 10. More impressions make it faster.

## Choices worth knowing

- **Facts after most answers**, not one in four. The narrator reading something true and surprising is what separates this from "image slideshows with minimal narrative" in YouTube's monetization policy.
- **No level 1 card and a short intro.** On the biggest videos 33% to 46% of viewers left in the first 30 seconds.
- **The outro has no holes for end screen elements.** They can only be added by hand in Studio, and empty frames looked broken.
- **Higher or lower uses Wikipedia views** over the last 60 days. It's a real number for any topic with no key, and it's said on screen what it is.
- **Real or fake uses names from the same topic** and tier, and for people, articles that use the same pronouns, so a fake isn't a giveaway.
- **Two render tabs and the hardware encoder**, because the fans were too loud. CPU stays near 25%.
- **A topic can come back after 21 days in another game**, and after 90 in the same one.

## After the person watched the first episode (2026-12-15, later that day)

They said the narrator sounded really AI, the music needed work, and the Shorts had to loop.

- **Voice.** Kokoro ranks 72nd of 110 in Artificial Analysis' blind listening arena (Elo 1058). Ming-3.0-tts is the best there that is free for commercial use (MIT) and runs on this Mac: Elo 1173, beside ElevenLabs v3 (1196). The newest paid voices are around 1340. Half the problem was the writing, though: every answer was "That's X. Its Y.", glued from two recordings. Now each reveal is one written line recorded in one breath, in three takes.
- **Paid voice, in use since 2026-12-16.** ElevenLabs v4 Turbo on the Starter plan, $6 a month with a commercial licence, read by "Mark - Natural Conversations", the liveliest of four auditions. In the blind arena it's level with the other leaders (Elo 1345; Fish Audio S3 Pro 1343, the full v4 1341, all inside the margin of error), and the full v4 costs twice as much for no better a score. Fish Audio would cost about $2 a month and says hard names better, but its pricing page limits commercial use to "verified voices (that you own)", so its library voices aren't cleared for a channel that applies for monetization. An episode is about 3,800 characters, so a month of daily ones is about 115,000. Measured on the first real episode: 0.2 credits a character, 751 for the episode. The account has 40,000 credits a month, enough for about 45 episodes with retakes (their pricing page says 30,000, which would still be about 34). Overage is off, so it can't cost more than the plan. Their default voices stop working on 2026-12-31, so `qp voice-key` only auditions voices with at least two years' notice.
- **Music set, since 2026-12-16.** The person asked for a few Eleven Music tracks, made once and reused. There are three: groove, suspense and bright. Making them took four generations (one was too dull to keep), 3,400 credits and 4.5 of the 17 minutes a month their music terms allow on Starter. Those terms allow online commercial use with no credit line, but not film, TV or radio, and the tracks can't be offered to anyone else. Each level of a long video gets the next track and each Short its own, starting from a different one every episode. The score's behaviour stayed: it holds back under the timer, dips a beat before the answer, opens on it and steps back under the host. This replaces the generated score described next.
- **Music.** The stock tracks were comedy tunes (one is ragtime with a banjo) playing at one level under everything. Now `scripts/score.py` writes a score to each video: it holds back under the timer, opens up toward the answer, lands it on the beat, and steps back under the host. Five styles for the five looks, a new tune and new chords for every episode. It's balanced against 40 chart hits. ACE-Step 1.5 (MIT) could generate more natural-sounding instruments, but installing it runs downloaded code, so it needs the person's OK. ACE Music v1 has a license with an indemnity clause.
- **Loop.** The video starts 15 frames into the circle, with the first question already on screen, and its entrance plays at the end.

## After the person watched the paid voice and the music (2026-12-16)

- **Music lower.** It sat 12 dB under the host, now 18.
- **Captions.** The host's words are on screen as he says them, in place of the written fact, which said nearly the same thing next to him.
- **Shorts that make sense at once.** They opened on "Can you get all 5?" over a shape nobody could place. Now the first frame names the game and what to do, and the host's first words are the same.
- **No subscribe card in Shorts.** The last answer runs into the first question. Replays are worth more than the ask.
- **Easier.** Shorts ramped up to "impossible" by design, and one kind was a single near-impossible question. Shorts now use easy and medium questions only, and that kind became A, B, C or D. In long videos 70% of the questions are easy or medium (it was 60%), the hard levels take the better known half of tier 3, and tier 4 is hardly used. Zoom and blur no longer get much stronger with the level.
- **"Guess the brand".** The missing letters Short asked for a logo it never showed. `thing` in `data/topics.json` names what the answers are when the title names the picture.

On 2026-12-16 the person asked for the new format to start the next day instead of on Sunday, so the paintings and rap songs episodes already scheduled for the 17th and 18th were made again from scratch (`2026-12-17-paintings-2`, `2026-12-18-rap-songs-2`) and took their days. The first day with the new format is 2026-12-17.

## The weekly review, and what it changes by itself

It's step 0 of the daily run (`qp report --if-due`), not a separate job. It writes a report once seven days have passed since the last one, and tries again the next day when it can't (the computer was off, or the YouTube login expired).

| What | From when | How |
|---|---|---|
| Looks | every look has 2 videos with click data | more uploads to the leaders, one locked in when it clearly leads |
| Games (since 2026-12-16) | every game has 2 long videos, 3 days old or more | a game below average gives up part of its weekday to the ones above it, and always keeps a quarter (`modeFor` in `modes.ts`) |
| Topics | now | retired after two flops, the best ones queued again when the queue runs low |
| Kinds of Short | as each kind gets numbers | better kinds come up more often |

## Before applying for the Partner Program

1. Take the song topics off the queue and set their `retired` line, so no new clips are made.
2. Run `npx tsx scripts/qp.ts song-clips --make-private`, read the list, and confirm.

## Toward monetization (2026-12-21)

The person asked for four changes after the first week of the new format, and for no change to the song-clip videos yet: whether they stay is still undecided. Nothing was deleted and no video was made private.

| Change | Where |
|---|---|
| Topics picked by views, every video judged on its first 7 days | `viewsAt` in `scripts/lib/stats.ts`, `scripts/lib/report.ts`, `nextTopic` in `scripts/lib/data.ts` |
| Paintings dropped | `retired` in `data/topics.json` |
| Shorts: real or fake and A, B, C or D every day they fit; higher or lower only in long videos | `keep` and `longOnly` in `data/formats.json`, `pickShorts` in `scripts/lib/modes.ts` |
| Uploads 3 to 5 days ahead, and a held episode takes no day | `buffer` and `minimum` in `data/schedule.json`, `scripts/lib/schedule.ts`, `qp schedule`, `qp release` |
| Seasonal topics two weeks early, from the 2026 year in review | `seasonLeadDays` in `data/formats.json`, `inSeason` in `scripts/lib/data.ts` |

- **Topics by views.** Until now the queue's order decided, and the weekly score only counted long videos, by their views on the day of the report. Shorts draw most of the channel's views, though (in the first three weeks about 5,100 against 1,300), and the two disagree: dog breeds' long video had 12 views in its first week and its Short 279. Now every video counts once, long or Short, by its views in its first 7 days, so a video up for a month doesn't beat one up for a week. Each is compared with the typical video of its type: long videos with long videos, Shorts with Shorts that play the same game, since a higher or lower Short and a real or fake one draw very different numbers whatever the topic. A topic's score is the average of its videos, on a log scale, pulled toward 1 when few videos are behind it. `qp new` takes the best-scoring topic that suits the day's game and hasn't run in 21 days. A topic with no numbers counts as 1, so new topics get tried before ones that did worse than average, and the queue's order only decides between equal scores. Games and kinds of Short are judged on the same 7 days. A topic is retired when its last two episodes both drew under a third of the typical views (it used to be two long videos under 12 views). Analytics run two or three days late, so a video is judged about ten days after it goes public.
- **Shorts.** On 2026-12-20 the day's three Shorts had 976 views (real or fake), 721 (A, B, C or D) and 9 (higher or lower), in the same topic. Now real or fake and A, B, C or D go out every day the topic suits them (pictures and logos; songs only suit A, B, C or D), the day's own game still has its Short unless it's higher or lower, and missing letters fills the slot left. So a classic, speed, blurred or zoomed day posts its own game, real or fake and A, B, C or D; a higher or lower day posts real or fake, A, B, C or D and missing letters.
- **Buffer.** On 2026-12-19 no long video went up. That day's episode had been uploaded held (private, no date) for the person to watch, and a held episode kept its day, so no run made another. The runs on the 19th and 20th then died when the Mac went to sleep mid-run. Now a held episode takes no day, `qp release` puts it on the first free day (or `--date`), and each run fills today and the next 5 days (it was 3), so two or three missed runs still leave no gap. `qp schedule` says how far the long videos are scheduled on YouTube, not only made, and says `LOW` under 3 days.
- **Seasons.** A season's dates are now the season itself, and its topic starts two weeks before, while people start searching. The year in review's season is 12-26 to 01-12, so it runs from 12-12: the first free day, 2026-12-25, gets songs of 2026, and movies of 2026 follows. The 2026 Year-End Hot 100 page was added to the songs topic so its pool clears 60 songs. Christmas songs will start on 11-26 next year, the NFL players on 12-30 and the Oscar winners on 02-06.
