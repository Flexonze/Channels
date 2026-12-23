---
name: make-episode
description: Make Quickplay episodes end to end and schedule them on YouTube with scripts/qp.ts, each a narrated long quiz video, three Shorts and their thumbnails, until the next few days are covered. Use for the scheduled daily run and whenever asked to make, resume, redo, schedule or upload an episode.
---

# Make a Quickplay episode

Quickplay is a faceless quiz channel with a host. Each day of the week plays its own game (classic levels, speed round, blurred reveal, real or fake, A B C or D, zoomed in), on the topic whose long videos get watched the most, in one of five art directions the channel is testing against each other. One episode is a long video of about 9 minutes (1920x1080) and three Shorts of 15 to 50 seconds (1080x1920) cut from its questions. You run the deterministic steps with `npx tsx scripts/qp.ts` and make the judgment calls yourself: what goes on screen, which facts to tell, what the titles say.

Read `CLAUDE.md` first if you haven't. `docs/STRATEGY.md` says what the channel is trying to do and which tests are running. All commands run from the project root, each `qp` command in its own plain call.

## The buffer

The channel posts an episode a day: the long video and the first Short at 11:00, the other Shorts at 15:00 and 19:00 (`publishAt` and `shortsAt` in `data/schedule.json`). This computer is off on weekends and days off, the scheduled run doesn't happen then, and a run can die halfway when the Mac sleeps. So episodes are made ahead: each one is for a date, uploaded private and scheduled to go public that day. Every run makes sure today and the next 5 days each have an episode (`buffer`), and never fewer than 3 days ahead on YouTube (`minimum`), so a missed run or two never leaves a day without a video. A Friday run covers through Wednesday.

A run makes as many episodes as the buffer is short: usually one, three on a Monday, more after time off. Upload each one (step 9) before making the next: the days on YouTube grow as the run goes, and a run cut short still leaves everything it made scheduled.

An episode held for the person to watch (`qp upload --hold`) takes no day. Its day gets another episode like any other, so a hold never leaves a gap (on 2026-12-19 one did: nothing went out that day). Repeat steps 1 to 9 for each one, then do step 10 once.

If someone asks for a bigger buffer before time off ("make enough for next week"), pass `--buffer <days>` to `qp schedule` and `qp new`.

## Running unattended

Scheduled runs have nobody watching, and nothing here needs a person. That changes a few things:

- **More than two episodes to make: one subagent each.** Looking at contact sheets and frames fills your context, and on 2026-12-22 a run that had to make many ran out of it halfway. With the Agent tool (general-purpose, one at a time, never two at once), give each episode to a fresh agent: "Follow .claude/skills/make-episode/SKILL.md, steps 1 to 9, for exactly one episode, then stop and report its title, game, look, links, swaps and anything off." Check with `qp schedule` after each. Do step 0 and step 10 yourself. Without that tool, make them yourself as usual.

- Never ask a question. Make the call, note it in the final summary.
- Don't edit anything in `src/`, `scripts/` or `data/` by hand. If the code is broken, stop and report it. Topics and pools change only through `qp queue`, `qp pool` and `qp pool-edit`, which check what they're given.
- Only write inside `episodes/<id>/`, and to the scratchpad for files you pass to a command (pool candidates, new topics).
- `qp new`, `pool`, `render` and `upload` can each take 10 to 30 minutes. Run them in the background with a timeout of two hours (7200000 ms), and wait for each to finish before starting the next.
- Never change or delete a video that's public, and never run `qp song-clips --make-private`: that one is for the person, right before they apply for the Partner Program.
- Try a failing step at most twice. Then write `episodes/<id>/FAILED.md` with what you ran, what it printed and what you think is wrong, and end with the failure line below.

## Steps

### 0. Check the buffer, and the week

```
npx tsx scripts/qp.ts schedule
```

It lists today and the next days with the episode for each, then `ON YOUTUBE through <date>, <n> days ahead` (how far the long videos are scheduled on YouTube), and ends with `FULL through <date>` or `NEED <n>: <dates>`. A `LOW` line means fewer than 3 days ahead are on YouTube: upload what's packaged first (`qp new` sends you there), and put the line in the summary. A `HELD` line is an episode waiting, private and with no date, for the person to watch it. Leave it alone (don't release or replace it) and mention it in the summary; its day is filled like any other. It also finishes earlier uploads: the comment on a long video that has gone public since, and any thumbnail or playlist a scheduled video still misses. Mention what it did in the summary.

```
npx tsx scripts/qp.ts report --if-due
```

Once a week this reads every video's numbers and writes `data/reports/<date>.md`. It moves the art direction test along (shifting uploads to the leading looks, and locking one in when it clearly leads), scores every topic on the minutes people watched its long video in the first 7 days (its Shorts' views count a little), and every kind of question the same way, scores games by how much of the video people watch, moves days from games that do worse than average to ones that do better once each has two long videos judged, retires a topic whose last two episodes both did under a third as well as a typical one, and refills a short queue with the topics that did best. Topics are then picked by those scores. Its "Toward the Partner Program" table is the channel's real progress: put it in the summary. Nothing to decide. If it says `No report this time`, put that line in the summary: it tries again on the next run. When it wrote one, put its "What changed" lines in the summary, with anything in the tables that stands out.

If the schedule says `FULL`, skip to step 10.

### 1. Start or resume

```
npx tsx scripts/qp.ts new
```

It makes an episode for the first day from today on that has none. It takes that weekday's game (`week` in `data/formats.json`, or a better one the weekly report gave the day to), the topic that suits it (the best-scoring one that hasn't run lately; a new topic starts at its kind of question's score, and one in season gets a boost from two weeks before its season; `qp topics` shows the ranking), and the art direction whose turn it is. On Sundays a song quiz is a 16 minute edition with about 70 songs (a test, `editions` in `data/formats.json`): everything below works the same, there's only more of it. Then it picks the items, fetches their media, looks up a Wikipedia intro for every answer, fills in the wrong names the game needs, and chooses the Shorts: the day's own game, plus real or fake and A, B, C or D whenever the topic suits them, and missing letters when there's room. Higher or lower is only ever a long video. Photo topics can take 20 minutes, because Wikimedia limits how fast images can be fetched, so run it in the background and wait.

If it prints `FULL`, every day in the buffer has an episode. Go to step 10.

If it prints `POOL <topic>`, that topic has no pool yet. Build it (step 1b), then run `qp new` again.

If it prints `UPLOAD <id>`, an earlier episode is packaged but not on YouTube yet. Go straight to step 9 for it, then back to step 1.

If it prints `RESUME <id>`, an unfinished episode for today or a later day exists. Continue from its status (`npx tsx scripts/qp.ts status <id>`):

| status | continue at |
|---|---|
| draft | step 2 |
| checked | step 6 |
| rendered | step 7 |
| qa-passed | step 8 |
| packaged | step 9 |
| uploaded | nothing to do; report it as done with its links from `out/published.json` |

An unfinished episode with a `FAILED.md` is not resumed. Its day counts as empty, so `qp new` makes a new episode for it.

When asked for something specific: `qp new --topic flags --mode speed --style neon --date 2027-01-05`.

### 1b. Build a topic's pool

A pool is the topic's list of items with difficulty tiers. Every answer comes from a Wikipedia list page, never from memory: if a name isn't in a row you read, it doesn't go in.

1. Read the topic in `data/topics.json`: its `kind`, `source`, `from` pages and `notes`.
2. Read each `from` page with `npx tsx scripts/qp.ts list "<page title>"`. Each line is one table row or list item: the pages it links to in brackets, then its text. `--grep <regex>` narrows a long page. If a page doesn't fit, other Wikipedia list pages are fine; note which in the summary.
3. Write the candidates to a file in the scratchpad, one item per line: `Answer | Wikipedia title | key | year | clue`. Only the answer is required, but give the Wikipedia title whenever the line links one, since it saves a lookup and can't be wrong. The answer is the name people know: the channel name for a YouTuber (MrBeast, not Jimmy Donaldson), the common name of a landmark. `key` is the source's own id where it has one (the simple-icons slug for logos), and the artist for songs and lyrics. Add `year` for films and shows. `clue` is what a text question shows (the country for a capital). Aim for 100 to 250 candidates, and follow the topic's `notes`.
4. Run `npx tsx scripts/qp.ts pool <topic> <that file>` in the background. It finds each page, drops items with no usable image or frames, reads 60 days of pageviews and cuts the tiers by them, most viewed easiest. A few hundred candidates take 5 to 20 minutes.
5. Read the tier lists it prints and fix what's wrong with `qp pool-edit <topic> --drop id,id --tier id=3,id=1` (an id is the answer in lowercase with dashes). Drop items that don't belong to the topic (a company in a people topic, a band in Singers, someone known for something terrible), and move an item whose tier is clearly off. Pageviews track news as well as fame: a minor figure in a scandal can land in easy. For songs, also compare each item's `artist` in `data/pools/<topic>.json` with the one you gave: covers slip in.
6. A topic needs at least 60 items, and 120 for a speed round. If it can't reach that, try more `from` pages. `qp pool` doesn't write a smaller one. If it still can't, run `qp queue drop <topic>`, which retires a topic without a pool, then `qp new` again. Say so in the summary.

### 2. Emoji and lyric topics: write the puzzles

For emoji topics, `qp new` leaves every question's `media.names` empty. For each question in `episodes/<id>/episode.json`, write 2 to 4 emoji names into `media.names`, then run `qp fetch <id>`.

- Names must match a line of `data/fluent-emoji-names.txt` exactly. Search it with `grep -i '<word>' data/fluent-emoji-names.txt`.
- Show the plot, the setting or the title's words. Titanic is `["Ship", "Ice", "Broken heart"]`. Match the level: easy puzzles are literal, impossible ones take a moment of thought but are still fair.
- No spelling the title with letter or number emoji, and no flags unless the country is the point.
- If you can't make a fair puzzle for an item, swap it (`qp swap <id> <n>`), then write names for the new one.

For lyric topics, pick a line from `assets/lyrics/<question id>.txt` for each question, write it in `media.lines` with ___ for the missing words, and set `answer` to those words.

For `general-knowledge` the questions and wrong answers are in the pool, and the host reads each question out loud by himself (don't write that part; when his "Is it ...?" in real or fake sounds off, write it yourself in `host` under `claim:<question, from 0>`, question included). Check every question on the sheet: one clear right answer, true today, and no wrong answer that could also be right. `line` is the reveal, as always. Swap anything doubtful. When fewer than 60 questions haven't been used, write 60 new ones in step 1b's format: `Answer | Wikipedia title | | | Question | wrong; wrong; wrong | tier`, all in one file with the old ones (`qp pool --force` rebuilds the pool). Most of them easy, about things people half remember from school, travel, food, TV and history. A question is under 90 characters, and the page's intro has to say what the question claims, not only contain the answer.

### 3. Review the contact sheet

```
npx tsx scripts/qp.ts sheet <id>
```

Open every page it prints (`episodes/<id>/review/sheet-N.png`) with the Read tool and look at each tile. Swap a question with `qp swap <id> <n>` (it takes the next spare of the same level, or another pair in higher or lower) when:

- the image is wrong, broken, blank or tiny
- the answer can be read in the image: a wordmark, a title screen, a name in a dialog box or HUD, a caption, a name on a jersey, a sign or a podium
- photos: the photo isn't of the item itself (a logo, a channel avatar, a map or a collage where the topic wants a person), or it's too small, dark or crowded to recognize. In zoomed and blurred games a dark or busy picture is also no fun, so be stricter there.
- two questions look nearly identical
- songs: read nothing into the sheet, but know that the clip picker skips stretches with swearing or the title in them, and passes over a song that has none
- it's too hard. Most viewers should get most answers, and all the more in Shorts: someone who guesses well wants another one. Swap any item in easy or medium that an average viewer wouldn't place, and any in hard or impossible that only a specialist knows. Never swap one for being too easy.

The line under an answer shows what the game adds. In real or fake, a wrong name that's a giveaway (another sport's star, a different gender or era than the picture) and in A B C or D, choices that are silly or could also be right, get new ones with `qp flip <id> <n>`.

Games, movie frames and TV frames: classic levels show three images, hardest first; the other games show one. `qp shots <id> <n>` lists how many exist, and `qp shots <id> <n> 7,4,0` picks new ones. Movie and TV frames are in story order, so the first and last few are usually titles and credits. Never a menu, a loading screen, a title card, a credits frame or a black frame, and watch for a different film with the same title.

Render the sheet again after swaps and look at the pages that changed.

### 4. Write what the host says

The host is what makes this a show and not a slideshow, and the person turned down the first version because it sounded like a machine reading captions. The words matter as much as the voice. Write like someone who likes this stuff, talking to a friend on the couch.

`episodes/<id>/sources.json` has a Wikipedia intro for each question, in the same order as `questions`. `qp new` and `qp check` say how many questions get a fact in this game (about two thirds in classic, blurred and zoomed games, fewer in the others, a handful in a speed round). For each question, in `episode.json`:

- `fact` and `factSource`: the short version, kept as the record and shown when there's no host, one plain sentence of 30 to 90 characters, and the row's `url`. Written only from that row's `extract`, nothing from memory. First check that the row's `title` is about the right thing; if not, fix it with `qp source <id> <n> <Wikipedia title>`. Skip a question whose extract has nothing a person would repeat to a friend.
- `line`: what the host says on the reveal, in one breath: the name first, then the fact the way you'd tell it. Every question gets one, also the ones without a fact. Any claim in it has to be in the extract too.
- `aside`: a short remark while the timer runs, on five to eight questions in the whole video. A nudge ("Think expensive."), a tease, the rules. Never the answer. Under three seconds.

What makes a line sound said and not read:

- "Puma. So, the founder had a brother. They fell out, and the brother went off and started Adidas." Not "Puma was founded by Rudolf Dassler, whose brother founded Adidas."
- Contractions, and sentences that start with And, So or Now. Short ones next to longer ones.
- Change the shape every time. Never "It's X. Its..." twice in a row. About one in four is only the name, or the name and two words: "Shell." "Google. Come on, that was a gift." The quiet ones make the others land.
- A joke now and then, at nobody's expense. No hype, no exclamation marks in a row, no "Did you know".
- The words are on screen while he says them, so spell them right. Where a name would be read wrong, write both, shown first and said second: `{Imgur|Imager}`, `{Speedee|Speedy}`. Numbers can stay digits.
- In real or fake, the line starts with the verdict: "Nope, I lied. That's Deliveroo."

Then `host`, for everything else. Write at least `intro` (under 4 seconds: people leave in the first 30), `level:2` (what the level's worth, then the one ask to subscribe while most people are still here, under 7 seconds, new words every time: "Two points each from here. And if you're beating me, subscribe, I need the rematch tomorrow."), `level:3`, `level:4`, `outro` (ask for the score) and `subscribe`. And for each Short its short answers, `<kind>:answer:0` and up:

```json
"host": {
  "intro": "Thirty-six logos. And I've zoomed in way too far on every single one.",
  "level:2": "Alright, that was the warm-up. Two points each from here. And there's a new one every day, so subscribe.",
  "outro": "And that's it. A perfect score was 150, and I bet some of you got pretty close. So, what'd you get? Tell me in the comments.",
  "subscribe": "I'm back tomorrow with a completely different game. Subscribe, and I'll see you then.",
  "mini:answer:0": "Ferrari. That was the easy one.",
  "mini:answer:4": "And that's Taco Bell. Did you get all five?"
}
```

A Short has about a second to make sense to someone who swiped onto it, so its opening writes itself (`src/episode/shorts.ts`): the game in big letters, what to do under it, and the host saying the same ("Guess the logo before it zooms out."). Leave `<kind>:hook` alone unless the one it wrote is wrong for the topic, and then keep the game and what to do in the first words.

A Short is also a loop with no ending: the last answer runs straight into the first question. No goodbye, no "subscribe". The last answer can ask how they did ("Did you get all five?"), since the opening follows it well.

Don't reuse last time's jokes: look at `host` and a few `line`s in the two episodes before this one.

### 5. Write the copy and record the host

Add `copy` to `episode.json`. `shorts` needs one entry for each kind in the episode's `shorts` list:

```json
"copy": {
  "titles": ["...", "...", "..."],
  "title": "...",
  "description": "...",
  "tags": ["...", "..."],
  "shorts": {
    "mini": {"title": "... #shorts", "description": "..."},
    "missing-letters": {"title": "... #shorts", "description": "..."}
  },
  "pinnedComment": "..."
}
```

- Three title options under 100 characters (under 60 is better). Each says what the quiz is first, in words people use, and then the game. The channel's two biggest are "Guess the 2010s Song | 50 Hits from Easy to Impossible" and "2000s Song Quiz: Name 50 Throwback Hits from a Few Seconds". Others in that shape: "Guess the Logo Zoomed In | 36 Logos", "Real or Fake: 48 NBA Players", "Guess the Flag in 3 Seconds | 85 Flags", "Who Gets Looked Up More? 40 Celebrity Duels". Vary them; look at the previous episodes' `out/upload.md` to avoid repeating yourself.
- No invented numbers ("99% fail"), no ALL CAPS sentences, no emoji in titles.
- `title` is the one of the three that gets uploaded. Copy it exactly. Pick the one that reads fastest. If the last two uploads open the same way, pick one that doesn't.
- Description: two or three plain sentences about this quiz and how its game works. Chapters, the playlist link, the channel's handle, music credits, the rights notice and image credits are added for you.
- 8 to 15 tags.
- Short titles: each one says what to do, ending in `#shorts`: "Guess the logo before it zooms out", "Real or fake? 5 logos, 5 names", "Guess the brand with most letters missing" (what's guessed is the brand or the country, not the logo or the flag: `thing` in `data/topics.json`), "Guess the singer: A, B, C or D?". Short descriptions: one line plus 2 or 3 hashtags. The line pointing at the full quiz is added for you.
- Pinned comment: ask for the score, out of the perfect score.

Then record the host:

```
npx tsx scripts/qp.ts voice <id>
```

It records every line with the ElevenLabs host (one take, a second if the first doesn't say the right words) and spreads the leftover time so the video lands near nine minutes. About two minutes. It lists lines that came back different when listened to. Most are only spelled differently, but when the text it heard looks like another word, respell it in the `line` (or set `say` on the question, for lines it writes itself) and run it again. Run it again after any later change to questions, lines or Shorts. A line starting with `PAID VOICE not used` means the ElevenLabs plan ran out or couldn't be reached and the episode has the free voice instead: carry on, and put that line in the summary. If it fails twice, `qp voice <id> --silent` makes the episode without a host; say so in the summary.

```
npx tsx scripts/qp.ts check <id>
```

Fix whatever it lists. The long video has to be between 8:15 and 9:45 (within 10% of 16:00 for the long edition): too long means shorter lines, too short means a few more facts, then `qp voice` again.

Last, look at the thumbnails before the long render:

```
npx tsx scripts/qp.ts frames <id> thumbs
```

The long video's thumbnail shows the questions in `teaser` (0-based indexes into `questions`; the first is the big one). It's what decides whether anyone clicks, so choose the ones that make the best picture: a famous, bright, recognizable face, logo or scene. For songs, that's an album cover with the star's face on it, large and clear. Change `teaser` and run it again until it reads at a glance. Never use a picture that shows its answer.

### 6. Render

```
npx tsx scripts/qp.ts render <id>
```

It lays the music first (the channel's three tracks, mixed to the timeline so every answer lands on the beat; never make new tracks for an episode), then renders `out/long.mp4`, the three Shorts (`out/short-<kind>.mp4`) and their thumbnails, and masters the audio to -14 LUFS. It runs on two cores on purpose, to keep the fans quiet, so it takes 8 to 15 minutes, and about 40 for a 16 minute edition: run it in the background and wait. If the drawing finished and only the mastering failed, `out/<name>.raw.mov` is still there: `npx tsx scripts/qp.ts master <id>` finishes from it in a minute or two, and `render <id> --only thumbs` makes the thumbnails.

### 7. Check the renders

```
npx tsx scripts/qp.ts qa <id>
```

It checks size, frame rate, duration, audio and loudness, and writes `review/frames-long.png` and one sheet per Short. Open them all. The first two frames on a Short's sheet are its first second: if the game and what to do aren't obvious from them alone, that's a problem to report. The host's words should be on screen wherever he's talking. Look for text running off the frame or under other elements, missing images, and a wrong answer under a question.

A data problem, such as a bad image, gets fixed in `episode.json` (or with `qp swap`), then `qp voice`, and only what changed is rendered again: `qp render <id> --only long` (or `shorts`, or one kind). Then `qp qa` again. A layout bug in the templates is a code problem: report it. So is a loudness or peak problem. Write `FAILED.md` straight away.

### 8. Package

```
npx tsx scripts/qp.ts package <id>
```

This writes `out/upload.json` (exactly what gets uploaded), `out/upload.md` (the same for a person) and records the items in `data/history.json`, so they don't come back too soon.

### 9. Upload

```
npx tsx scripts/qp.ts upload <id>
```

It uploads the long video, then the Shorts, all private, each scheduled for its time on the episode's date. A video whose time is past or less than 30 minutes away goes public right away; the command says so. It waits up to 15 minutes for YouTube to finish processing, sets every thumbnail, adds each video to its playlists (creating one the first time it's needed), and posts the comment if the long video is already public (otherwise a later `qp schedule` does). Uploads that play song clips are tagged in `data/song-clips.json`. Expect 10 to 25 minutes, so run it in the background and wait.

Then go back to step 1 for the next day in the buffer.

Running it again is safe. `out/published.json` records each finished step, an interrupted upload resumes where it stopped (also when the run was killed halfway through a file), and a video already on the channel under one of the episode's titles is never uploaded a second time.

- A sign-in or setup error (not signed in, login expired or revoked, API not enabled, no client file): don't retry and don't write `FAILED.md`. Make, render and package the other episodes the buffer needs, then report it with the line the command printed. `qp upload <id>` finishes them once the login works.
- A network error or "kept failing": run it once more. It resumes.
- "couldn't set the thumbnail" or "couldn't add it to its playlists" don't fail the step. The next `qp schedule` tries again while the video is still private.
- A `LOGIN` or `YOUTUBE` line from `qp schedule`: put it in the summary word for word.
- YouTube rejected or failed a video: report the reason. Don't upload it again.

### 10. Keep the queue full

Do this once per run, after the last episode. Run `npx tsx scripts/qp.ts topics`. If fewer than 12 topics are queued, add some until there are 12.

Past topics come back by themselves: `qp new` ranks every topic that has run by its score with the queued ones, so the queue is for new topics to try. Write their definitions to a file in the scratchpad, `{"<id>": {...}}`, each shaped like an existing topic of the same kind in `data/topics.json`, and run `qp queue add <that file>`.

- Follow the numbers: the scores in the latest report, by topic and by kind of question. The people who watch long videos are mostly 25 to 54 and on a TV, so what they grew up with is the best bet: songs by decade, films and shows from the 80s to the 2000s, logos, flags. Photos of people, places, paintings and emoji puzzles haven't worked. Don't add a near copy of a retired topic.
- Mix the kinds. Keep three or four song topics in the queue, never all of it: song quizzes bring the viewers, and quizzes with no clips are what the Partner Program review has to like. Blurred, zoomed and real or fake days need photos, logos or screens.
- Look about ten weeks ahead for a season worth a topic (Christmas, the turn of the year, the Super Bowl, the Oscars, summer, Halloween) and give it `season` dates (MM-DD) for the season itself: 12-10 to 12-25 for Christmas, 12-26 to 01-12 for a year in review. It starts running two weeks before the first date by itself (`seasonLeadDays` in `data/formats.json`), ahead of everything else, so it's up while people start looking.
- A `bet` (`{"score": 3, "until": "2027-03-01"}`) puts a new topic ahead of its kind's score until it has numbers of its own. Only the weekly review sets one.
- Each needs at least one real `from` page with 60 or more items. Check it with `qp list` before adding it.
- `title.lead` plus `title.highlight` reads as the quiz ("guess the" + "nba player"); keep the highlight to one or two short words, and `noun` short too. `prompt` is the question on screen, with `*` on the highlighted word and `|` for the line break. `category` picks its playlist (`data/playlists.json`).
- Don't build their pools now. Each is built the day it comes up.

List the topics you added in the summary.

## Final line

The first line of your last message becomes the run's summary in Solace, so start with one of:

```
Quickplay scheduled 2026-12-20-youtubers and 2026-12-21-christmas-songs, buffer full through 2026-12-21
Quickplay buffer full through 2026-12-21, nothing to make
FAILED 2026-12-20-youtubers at render: <one-line reason>. Buffer through 2026-12-19
FAILED 2026-12-20-youtubers at upload: <one-line reason>. Buffer through 2026-12-19
```

The date in the first line is how far the buffer reaches on YouTube, not what's made but not uploaded: run `npx tsx scripts/qp.ts schedule` once more after the last upload and use its `ON YOUTUBE through` date. A failure ends the run: don't start the next episode (except after a sign-in error, see step 9). The failure line says the same date, so the person knows how long they have to fix it.

After that line, list in a few bullets for each episode: its title, its game and look, when it goes public and the four video links; the topic, and the pool you built if there was one; swaps you made and why; anything that looked off but shipped. Then once for the run: what `qp schedule` finished, any `HELD` or `LOW` line, the week's report if there was one, and topics added to the queue.
