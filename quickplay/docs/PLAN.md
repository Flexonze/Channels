# Quickplay plan

> Written in November 2026. The plan of 2026-12-15 (`docs/GROWTH.md`) replaced the single look, the one format, the one looping Short, the Studio checklist and the silent videos described below. Sources, rights and the reasoning about them still hold.

Quickplay is a faceless quiz channel. Each run of the pipeline makes one episode in two cuts: a long video of 8 to 10 minutes (16:9) and a Short of about a minute (9:16) that points to the long one. Claude Code runs the whole thing as a skill, started by a Solace scheduled task, and the skill ends by uploading both cuts through the YouTube Data API, scheduled for their day. Decided on 2026-11-27: the computer is off on weekends and days off, so each run keeps today and the next 3 days covered with scheduled episodes (`data/schedule.json`), making several when the buffer is short.

This document covers what has to exist for that to work, in the order I'd build it.

## What one run produces

```
episodes/2026-11-24-logos/
  episode.json          every question, asset path, answer, fact and timing
  review/sheet.png      contact sheet of every question, checked before rendering
  out/long.mp4          1920x1080, 30 fps, 8:15 to 9:45
  out/short.mp4         1080x1920, 30 fps, 45 to 60 s
  out/thumb-a.png       1280x720, three variants for YouTube's Test & Compare
  out/thumb-b.png
  out/thumb-c.png
  out/thumb-short.png   1080x1920, set on the Short once YouTube has processed it
  out/upload.json       exactly what gets uploaded: title, description with chapters, tags, files
  out/upload.md         the same for a person, then the Studio checklist once uploaded
  out/published.json    video IDs and finished upload steps, so a rerun never uploads twice
```

`qp upload` puts the long video up, then the Short, both public, and sets both thumbnails and the comment. The API can't set a Short's "Related video", so you set it in Studio to the long one. That link is how the Short sends people to the full quiz. End screens, pinning the comment and Test & Compare are Studio-only too.

## Episode structure

### Long video

| Part | Length | Notes |
|---|---|---|
| Intro | 4 to 5 s | Channel mark, episode title, "50 logos, 5 seconds each". No talking head, no preamble. |
| Level card | 2.5 s each | Easy, Medium, Hard, Impossible. Gives the video chapters and a reason to keep watching. |
| Question | think time + 3.5 s | Item appears, the timer bar drains, the answer is revealed with a one-line fact. |
| Outro | 10 s | "How many did you get?" with score bands, prompt to comment a score. |
| End screen | 20 s | Empty space laid out for YouTube's end-screen elements (next video, subscribe). |

Think time grows with difficulty (5, 6, 7, 8 seconds). With 15 + 15 + 12 + 8 questions that lands near 8:50. The episode builder adds or drops questions until the total sits between 8:15 and 9:45. Eight minutes matters because that's where YouTube allows mid-roll ads.

### Short

A Short of about a minute that loops. It takes 5 to 8 questions from the long episode, easy first and one impossible last, with think time set per format in `data/formats.json`: 8 questions at 5 s for logos and flags, 7 at 6 s for movies, 5 at 9 s for games. There is no hook card and no end card. The first question asks "can you name all 8?" in place of its usual prompt, and the last answer flies out into the first question the same way it flies into the next one. The background drift and the music are timed so the wrap doesn't show. YouTube replays a Short on its own, so a seamless loop turns replays into watch time. The Related video link, set in Studio, is the way to the long video. Every element stays inside the Shorts safe area. The bottom quarter and the right edge are covered by YouTube's UI.

Shorts made before 2026-11-25 had a 1.7 s hook card and a 7.7 s end card pointing at the related-video link. Their `episode.json` has no `short.loop`, so they still render that way.

TikTok and Reels have no related-video link, so when they come later the Short needs another way to point at the full video.

### Thumbnail

Three variants per episode, each 1280x720, under 2 MB, readable at phone size: three or four words, the items themselves, one "?" tile, and a 3D emoji face standing in for a host. Nothing important in the bottom-right corner, because YouTube puts the duration badge there.

No made-up statistics in titles or thumbnails ("99% fail"). They're common in this niche, they're false, and they're the kind of thing YouTube's spam policies cite.

## Pipeline

One run of the skill does this:

1. **Pick the topic.** Take the first topic in the queue in `data/topics.json` that can run (see "Topics" below). If it has no pool yet, build one: Claude reads the topic's Wikipedia list pages with `qp list`, writes the candidates, and `qp pool` tiers them by pageviews.
2. **Draft questions.** `qp new` picks the questions from the topic's pool, least recently used first within each tier, plus spares for swaps. An answer used in any topic in the last 30 days goes to the back of the line.
3. **Fetch assets.** One fetch script per source. Each writes into the episode's `assets/` folder and records the source URL and license in `episode.json`.
4. **Automated checks.** File exists, image dimensions are big enough, SVGs parse, the image isn't blank, no two items share an image hash.
5. **Visual review.** Render a contact sheet of every question frame. Claude looks at it and swaps out anything wrong. This step exists because fetched assets fail in ways a script can't see. Stardew Valley's own Steam screenshots include one with "Stardew Valley" written in a dialog box, which would give the answer away.
6. **Write the copy.** Intro line, level names, one fact per answer, three title options, description with chapter timestamps, tags, Short caption. Facts come from the item's Wikipedia summary, fetched during the run, and Claude writes the one-liner from that text only. Each fact keeps its source URL in `episode.json`. A wrong "fun fact" in a quiz video gets corrected in the comments within an hour.
7. **Voice and audio.** Synthesize voice lines (if voice is on), pick a music bed, place SFX: ticks for the last three seconds, a reveal sound, whooshes between questions, a sting on level cards.
8. **Render.** Remotion renders the long video, the Short, three thumbnails for the long video and one for the Short from the same `episode.json`.
9. **Post-render checks.** ffprobe for duration, resolution, frame rate and an audio track. Integrated loudness near -14 LUFS, which is what YouTube normalizes to. Grab frames at a few random question timestamps and look at them.
10. **Package.** Write `upload.md`, append the used items to `history.json`, and end with a one-line summary. Solace shows that line in its sidebar.

If any check fails twice, the run stops, writes `FAILED.md` into the episode folder with what went wrong, and the summary line starts with `FAILED`.

## Tech choices

**Remotion for rendering.** Videos are React components, so the design system, the timer, the transitions and every format live in code that Claude can read and change. The same components render the long video, the Short and the thumbnails as stills. It renders headless Chrome frames and encodes with ffmpeg, all local. The design explorations in this repo are already Remotion compositions, so the chosen direction becomes the real templates. License: free for individuals and companies of up to three people.

I looked at the alternatives. MoviePy and raw ffmpeg can't do this kind of motion design without a lot of pain. Motion Canvas and Revideo work but have a smaller ecosystem and weaker tooling for rendering from data. After Effects templates can't be driven by Claude.

**Node scripts for fetching and checks.** TypeScript in `scripts/`, run with `npx tsx`. One file per source.

**Voice: Kokoro, if we use voice.** An 82M-parameter open TTS model (Apache 2.0) that runs locally on Apple Silicon and sounds good for short lines. Free, offline, no account. ElevenLabs sounds better and costs $5 to $22 a month; worth trying only if Kokoro sounds flat on the answer callouts.

**Music and SFX.** Music is curated once by hand: about 20 tracks from the YouTube Audio Library in `public/audio/music/`. Those are cleared for YouTube and won't trigger Content ID claims, which is the main way an automated channel gets demonetized by accident. The previews use a Kevin MacLeod track (CC BY) as a placeholder. Sound effects are synthesized by `scripts/make-sfx.py` from sine waves and noise, so they carry no license at all. The run never downloads audio on its own, and every render gets a loudness pass to -14 LUFS.

## Topics

Decided on 2026-11-26: every episode is a new topic, not a rotation of four formats. The queue in `data/topics.json` lists the upcoming topics and is the person's to reorder. Each run takes the first one that can run, `qp package` takes it off the queue, and the run adds new topics at the end to keep about 14 queued.

A topic is what's asked (YouTubers, dog breeds, 90s movies). Its kind is how a question looks: a logo, an image (photos, crests, paintings, flags), emoji, screens (three images hardest first: game screenshots, movie frames, TV stills), audio (a song clip) or text (a quote, a lyric, a country name). Levels and think times are set per kind in `data/kinds.json`. A topic doesn't come back for 90 days; a narrower slice of an old one can (Premier League players after Footballers).

Pool answers come from Wikipedia list pages, never from memory, and tiers come from 60 days of Wikipedia pageviews, most viewed easiest. Pageviews follow news as well as fame, so Claude reads the tiers and fixes what's clearly off, and the contact sheet catches the rest.

No source may need an API key: the person won't provide tokens. That ruled out TMDB for movie and TV stills.

## Asset sources

| Format | What's on screen | Source | Notes |
|---|---|---|---|
| Guess the logo | Brand mark | [simple-icons](https://simpleicons.org) (about 3,400 SVGs, CC0 files), Wikimedia Commons for full-color marks | Logos are trademarks. Showing them in a quiz is nominative use and common practice, but some brands asked simple-icons to remove theirs (LEGO, Pepsi, Xbox, Nintendo and Amazon are gone). Treat that list as a hint about who complains. |
| Game from screenshots | 3 screenshots, hardest first | Steam store `appdetails` endpoint (no key, rate limited, undocumented), IGDB for games not on Steam | Publisher-supplied promo shots. Copyrighted, low claim risk for stills. Check every shot for on-screen titles. |
| Movie from emoji | 3 to 5 emoji | [Fluent Emoji](https://github.com/microsoft/fluentui-emoji) (MIT), 3D and flat sets | Answer as text. No posters: TMDB's terms require a commercial license for monetized use. The 3D set is 256 px, fine up to about 300 px on screen. |
| Flag | Flag SVG | flag-icons (MIT) | Safe filler format, unlimited supply. |
| Country from outline | Country shape | Natural Earth (public domain) | Safe. |
| Landmark, animal, food | Photo | Wikimedia Commons (attribution in description), Pexels API | Store the credit line per image. |
| Song, show or book from emoji | Emoji | Fluent Emoji | |
| People, places, crests, paintings | Photo | Wikipedia lead image (free or not), credits from Commons metadata | Free-licensed photos need their author and license named; `qp package` adds those lines by question number. |
| Movie from a frame | 3 stills | FILMGRAB (WordPress API, about 4,200 films, around 65 textless stills each), then the official trailer's three YouTube frames (Wikidata P1651, `i.ytimg.com/vi/<id>/maxres1-3.jpg`) | Copyrighted stills. Frames are in film order, so the first and last few are titles and credits. |
| TV show from a frame | 3 stills | TVmaze episode stills (keyless API) | Copyrighted stills. |
| Song from a clip | Audio | Deezer 30 s previews (keyless), clip window checked with a local Whisper transcript | Expect Content ID claims on most song videos. The person accepted that on 2026-11-26. |
| Finish the lyric | Text | LRCLIB lyrics (keyless) | One line per question. |

The format list is the main defense against looking like a template farm. Every image format can also run with a different mechanic: zoomed in and pulling out as the timer drains, pixelated and sharpening, silhouette, wrong colors, half hidden. That's five episodes from one asset set, each with different motion.

## Repo layout

```
Quickplay/
  CLAUDE.md                       project rules for every Claude session, including scheduled runs
  docs/PLAN.md                    this file
  .claude/settings.json           permission allowlist so unattended runs never stop on a prompt
  .claude/skills/make-episode/    the skill a scheduled run invokes
  src/                            Remotion project
    brand/                        tokens, fonts, wordmark, timer (from the chosen direction)
    scenes/                       Intro, LevelCard, Question, Answer, Outro, EndScreen, ShortEnd
    formats/                      how each format renders its question and answer
    compositions/                 Long, Short, Thumbnail, ContactSheet
    explorations/                 the four design directions (delete once one is picked)
  scripts/
    fetch/                        one fetcher per source
    build-episode.ts              questions -> timed timeline
    sheet.ts                      contact sheet render
    render.ts                     long, Short, thumbnails
    qa.ts                         ffprobe, loudness, frame grabs
  data/
    topics.json                   the topic queue and every topic's definition
    kinds.json                    levels, counts and think time per question kind
    pools/                        candidate items per format with difficulty signals
    history.json                  every item used, by date
  assets/music/  assets/sfx/      curated by hand, committed
  episodes/<date>-<format>/       one folder per run, renders ignored by git
```

## The scheduled run

A Solace scheduled task, daily at a time you pick, working in this folder:

- Prompt: "Run the make-episode skill. End with one line naming the episode folder and the long video's first title option."
- Permission mode `dontAsk`, with an allowlist in `.claude/settings.json` that covers `node`, `npx`, `ffmpeg`, `ffprobe`, `curl` to the known asset hosts, and writes inside the project. A run that hits a permission prompt sits there until someone answers it in Solace, so the allowlist has to be complete before the first unattended run.
- The Mac has to be awake. `sudo pmset repeat wakeorpoweron MTWRFSU 04:55:00` wakes it five minutes before a 05:00 run.
- Rendering is fast. All 36 exploration stills plus four 8-second clips took 33 seconds on this M4 Pro, so a 9-minute episode should render in a few minutes. Most of a run will go to fetching assets and Claude's review passes. I'd guess 20 to 30 minutes end to end and will measure on the real templates.

Before publishing anything, I'd let it run unattended for a week and review the seven episodes together. That shows repetition problems that a single run hides.

## Quality gates

- Contact sheet review before render (step 5). The single most useful check.
- Every answer has a source: simple-icons slug, Steam app id, Wikipedia page. Claude never invents an answer.
- Difficulty order is checked against the popularity signal, then by eye on the contact sheet.
- Post-render checks for duration, resolution, loudness and missing audio.
- `history.json` stops repeats within 60 days.

## Risks

**Monetization.** In July 2025 YouTube renamed its "repetitious content" policy to "inauthentic content" and made it explicit that mass-produced, templated videos can be refused from the Partner Program. A daily automated quiz channel is exactly the profile that policy looks at. What keeps us on the right side is real variation and real curation: many formats, rotating mechanics, difficulty ramps that are actually right, facts that teach something, voice, and never two near-identical episodes. I'd rather ship four strong episodes a week than seven samey ones. The schedule is one number in the task, so it's cheap to change.

**Rights.** Logos and game screenshots are third-party IP shown for a quiz, which is how every channel in this niche works, but it isn't risk-free. Keep display time short, never imply a brand sponsors the video, keep the source list per episode, and take a video down quickly if anyone asks. Movie posters stay out because they print the title.

On 2026-11-26 the person decided to allow photos of real people from anywhere online, copyrighted movie and TV stills, and song clips, and accepted the claim risk that comes with them. Song videos will mostly get Content ID claims, which send their ad revenue to the label. A claim on stills or photos is less likely but possible. Every upload names the source and rights holders, and credits free-licensed images as their licenses ask.

**Made for kids.** Directions B and D (below) read younger. If YouTube or you classify the channel as made for kids, comments and notifications switch off and ad revenue drops a lot. You set this per upload; the honest answer for a general-audience quiz is "No", and the visual style should support that answer.

**Synthetic content label.** YouTube's disclosure covers realistic synthetic media, such as a cloned voice or fake footage of real events. A generic TTS narrator on a quiz doesn't fall under it as written. Check the wording at upload time anyway.

## Design directions

Four directions, each rendered as real Remotion frames: intro, logo question, logo answer, game screenshots, movie emoji with the timer almost out, thumbnail, Short question, Short end card. Plus an 8-second animated logo question per direction, so you can judge the motion and not only the stills.

| | Direction | Feel | Timer |
|---|---|---|---|
| A | Lobby | Game matchmaking screen. Navy, signal orange, chamfered panels, slanted condensed type. Ties into the name. | Segmented cooldown bar |
| B | Sticker | Loud and handmade. Butter yellow, ink outlines, hard shadows, cards at angles. | Candy-stripe pill, blue to red |
| C | Broadsheet | A quiz magazine. Paper, ink, one vermilion accent, serif numerals. The calm one in a loud niche. | A ruler that fills, pen circle on the answer |
| D | Gummy | Soft toy. Peach with candy blobs, inflated cards, puffy type, 3D emoji as the host face. | Jelly bar, mint to cherry |

Renders are in `explorations/renders/<letter>/`. Re-render with `npm run explore`, or open `npm run studio` to scrub the animations.

Mixing is fine. "A's layout with C's timer and D's emoji faces" is a valid answer.

**Picked on 2026-11-23: B (Sticker),** with no channel wordmark and no episode number on screen. The real templates live in `src/brand`, `src/scenes` and `src/compositions`. `node scripts/render-preview.mjs` renders a 30-second sample of the long video and the Short into `out/preview/`.

## Decisions for you

1. Design direction, or a mix.
2. Voice: none, Kokoro (free, local) or ElevenLabs (paid). I'd start with Kokoro for the intro, level cards and answer callouts.
3. Cadence: one episode (long + Short) a day, or fewer. I'd start at four or five a week.
4. Launch formats. I'd launch with logos, games from screenshots and movies from emoji, with flags as the dependable filler.
5. Think time per level. 5/6/7/8 seconds is my default.

## Build order

Status on 2026-11-23: steps 1 to 6 are built. Voice is not.

1. Done. Direction B became `src/brand` and `src/scenes`; the explorations were deleted (renders kept in `explorations/renders/`).
2. Done. Logos end to end: pool, fetch, contact sheet, render, QA.
3. Done. Short, three thumbnail variants, `upload.md`.
4. Music bed and SFX done. Voice not started.
5. Done. Flags, movies from emoji and games from screenshots run through the same templates.
6. Done. The `make-episode` skill, the settings allowlist, the Solace task. Next: one week of unattended dry runs.
7. Start publishing.
8. Done. Upload through the YouTube Data API (`qp auth` once, then `qp upload`). Google dropped the private-only rule for unaudited API projects on 2026-11-02, and uploads have their own quota of 100 a day. Next: TikTok and Reels.
