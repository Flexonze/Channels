# Starting a new channel

How to go from an idea to a channel that makes, schedules and improves its own videos, based on what Quickplay taught us. Written 2026-12-23.

**To start one:** open Claude Code in this folder and say `New channel: <your idea>. Follow NEW-CHANNEL.md.` Claude copies part 2 into the channel's folder as `CHECKLIST.md`, does its own steps, and stops when it needs you.

Who does what: 🧍 only you can do it · 🤖 Claude does it · 👀 Claude prepares it, you decide

## The short version

Your part of each new channel:

1. Fill in the brief (2A).
2. Create the channel, verify the phone, set the avatar (2B).
3. Sign in once so Claude can upload (2C).
4. Pick a look and a voice from samples (2D).
5. Watch the first three videos and say go (2F).

Everything else is Claude's, once part 1 is done.

---

## Part 1. Once, before the second channel

Quickplay's code can't be copied as it is: uploads, stats and the weekly report are mixed with quiz ideas like levels, topics and games. This part pulls the reusable half out, so later channels don't start from zero.

- [ ] 👀 Choose the second channel. The shared code should be shaped by a real second case, not a guess.
- [x] 🤖 Move Quickplay into this folder and put everything under git, as one repository. Done 2026-12-23.
- [ ] 🧍 Say whether it can be pushed to a private GitHub repo as a backup.
- [ ] 👀 Decide if scheduled runs should commit their changes. Until they do, git only holds what was last committed by hand.
- [ ] 🤖 Build `engine/` from Quickplay's code:
  - Nearly as is: YouTube sign-in, uploads, playlists and stats, the buffer and scheduling, impressions, ElevenLabs, loudness, rendering.
  - Needs the quiz parts taken out: upload texts, the weekly report, quality checks, captions, the test that compares looks.
  - Stays in Quickplay: questions, pools, games, levels, Wikipedia tiers.
- [ ] 🤖 One login per channel, all using the same Google Cloud app. The login check names the connected channel and refuses to upload if it's the wrong one.
- [ ] 🤖 Shared services: move the ElevenLabs key and the Google app file from Quickplay's folder in `~/.config/` to a shared one that every channel reads, and give each channel a monthly share of the credits, so one can't use up another's (see "What channels share").
- [ ] 🤖 A render lock, so two channels never render at the same time.
- [ ] 🤖 Clean-up: delete the big video files some time after they're public. Quickplay keeps everything, about 500 MB a day, and this Mac has 124 GB free.
- [ ] 🤖 Build `_template/`: the empty channel with its `CLAUDE.md`, strategy page, two skills and permission list.
- [ ] 🤖 A `new-channel` skill that runs part 2.

Quickplay keeps its own code and keeps running. It moves onto the engine only after a second channel has run well on it.

---

## Part 2. For every channel

### A. The brief

- [ ] 🧍 The idea in one sentence, and who watches it.
- [ ] 🧍 Two or three channels you'd like it to resemble.
- [ ] 🧍 Monthly budget for this channel (it can be $0).
- [ ] 🧍 What Claude may decide alone, and what it must ask about. Quickplay's answer: everything except money, public videos, logins and applying for monetization.
- [ ] 🤖 Study those channels: how often they post, length, titles, thumbnails, and whether the views come from one hit or most videos.
- [ ] 🤖 Check the idea against the rules in part 3, and say so plainly if it's a bad fit.
- [ ] 🤖 List where every picture, sound and story comes from, and what rights they carry.
- [ ] 👀 Settle the format: length, how often, how many Shorts, and what makes each video different from the last.
- [ ] 👀 Name and handle. Claude suggests ten and checks which handles look free.

### B. The YouTube channel

Use the Google account that already owns Quickplay. A channel doesn't need its own Google account or Gmail.

- [ ] 🧍 Create it: YouTube > Settings > Account > Add or manage channels > Create a channel. Enter the name and handle.
- [ ] 🧍 Verify the phone: Studio > Settings > Channel > Feature eligibility > Intermediate features. Without it there are no custom thumbnails and nothing over 15 minutes. **One phone number works for 2 channels a year.**
- [ ] 🧍 Optional: unlock advanced features on the same page with an ID or a video, for a higher daily upload limit. Review usually takes 24 hours. Otherwise it comes with channel history.
- [ ] 🧍 Studio > Settings > Channel: set the country, and "not made for kids" if that's true.
- [ ] 🤖 Draw the avatar and banner, and write the description and keywords.
- [ ] 🧍 Upload the avatar. The API has no way to set it.
- [ ] 🤖 Set the banner, description and keywords through the API. (To build in part 1. Until then, you paste them in Studio.)

### C. Connect it to Claude

Google Cloud is already done: Quickplay's project has the APIs enabled and its app is published, so logins don't expire after 7 days (checked 2026-12-23). **Don't make a new Google Cloud project per channel.** YouTube's terms ask for exactly one project per tool, and the engine is one tool.

- [ ] 🧍 Run the sign-in command Claude gives you. In the browser, **pick the new channel, not Quickplay**, continue past the "unverified app" warning, and tick every box.
- [ ] 🤖 Confirm the login is connected to the right channel.
- [ ] 🤖 Start YouTube's daily reach report for the channel, so click rates are collected from the first video.

<details>
<summary>Only if you ever need a Google Cloud project from scratch</summary>

1. 🧍 console.cloud.google.com > new project.
2. 🧍 Enable YouTube Data API v3, YouTube Analytics API and YouTube Reporting API.
3. 🧍 Google Auth Platform: user type External, then Audience > Publish app. Left in Testing, the login dies every 7 days, which stopped Quickplay on 2026-12-11.
4. 🧍 Clients > create a "Desktop app" client > download the JSON.
5. 🤖 Put the file in place, outside the repo.
</details>

### D. Look, voice and music

These have to be new for each channel. Reusing Quickplay's is what YouTube's spam rule describes (part 3).

- [ ] 🤖 Make three or four very different looks as real frames, with a thumbnail and a Short for each.
- [ ] 🧍 Pick one, or a mix.
- [ ] 🤖 Audition four voices, none used on another channel. Skip this if the format has no narrator.
- [ ] 🧍 Pick one.
- [ ] 🤖 Make two or three music tracks once, and a set of sound effects.
- [ ] 🧍 Say if the plan needs to change. Claude never pays or upgrades.

### E. The pipeline

- [ ] 🤖 Copy `_template/` and fill in `CLAUDE.md` with the brief, the rules and your decisions.
- [ ] 🤖 Write the `make-video` skill: idea, script, visuals, voice, checks, render, package, upload.
- [ ] 🤖 Build the visuals for the format, and the Shorts version.
- [ ] 🤖 Add the checks this format needs. Quickplay's most useful one is looking at a sheet of frames before the long render.
- [ ] 🤖 Fill an idea queue of at least 20, each clearly different.
- [ ] 🤖 Write `docs/STRATEGY.md`: the goal, what's being tested, and when each test ends.

### F. Before anything goes public

- [ ] 🤖 Make three complete videos and upload them private, with no date.
- [ ] 🧍 Watch all three in a row, on a phone and a TV. Ask: would I watch a fourth? Do they feel like the same video three times?
- [ ] 🤖 Fix what you noticed and write your taste into the rules. On Quickplay this step changed the voice, the music level, the captions and the Shorts.
- [ ] 🧍 Say go.

### G. Turn on the automation

- [ ] 🤖 Complete the permission list, so a run nobody is watching never stops on a question.
- [ ] 🤖 Test one unattended run in the channel's folder: the commands it needs work, others are refused. Claude ignores the permission list in a folder you haven't trusted. Trusting `Channels` once covers every channel in it.
- [ ] 🤖 Add two Solace tasks: the making run and the weekly review. Pick hours when no other channel renders (Quickplay uses 11:00 daily and Wednesday 15:00).
- [ ] 🧍 Approve both tasks when Solace asks.
- [ ] 🤖 Fill a buffer of 5 days, because the Mac is off on weekends.
- [ ] 🤖 Check after a week that every run finished and every video went out on time.

### H. Decide if it's worth keeping

- [ ] 🤖 Weekly: read the numbers, change one to three things, write down why.
- [ ] 👀 Day 30: does it run without you? Fix that before starting another channel.
- [ ] 👀 Day 90: continue, change the format, or stop. Write the number that decides it now: ______
- [ ] 🧍 When it qualifies: apply for the Partner Program and connect AdSense.

---

## Part 3. Rules that protect every channel

**One termination can take them all.** If YouTube terminates one of your channels, you're [not allowed to have any others](https://support.google.com/youtube/answer/2802168). Each new channel is a risk to Quickplay.

YouTube's rules name this kind of automation directly:

- The [spam policy](https://support.google.com/youtube/answer/2801973) covers "coordinated networks of channels" and mass-produced AI content. Its example: "Channels that use the exact same background music and repetitive AI generated imagery across many videos, with each video reading out an AI-generated script."
- The [monetization policy](https://support.google.com/youtube/answer/1311392) refuses "videos where characters are put in the same situation over and over again with the same outcome", templated storylines, and text copied from other sites.

So:

1. Channels share code, never a voice, music, look, script or video.
2. Channels never promote each other in bulk or comment on each other's videos.
3. Every video needs its own idea. If two could swap titles, one shouldn't be made.
4. Post as often as the ideas stay good. Daily is a choice, not the default.
5. Turn on the AI disclosure for AI music and anything realistic. Plain cartoon animation [doesn't need it](https://support.google.com/youtube/answer/14328491).
6. One new channel at a time.

## What channels share

The rule: **share everything a viewer can't see or hear.** Pay for a service once, set it up once, and let every channel use it.

| Shared by all | Each channel has its own |
|---|---|
| Subscriptions and their keys (ElevenLabs today, anything added later) | Its voice, picked from that same subscription |
| The Google account, the Google Cloud project and its app | Its YouTube channel and login |
| Code: upload, schedule, stats, voice, audio, rendering, clean-up | Its look, animation and thumbnails |
| Installed tools and voice models, and the source fetchers (Steam, Wikipedia and so on) | Its music and sound effects, made with the shared subscription |
| Lessons about YouTube that hold for any channel | Its strategy, tests and numbers |

When a new paid service comes up:

1. 👀 Claude says what it costs, which channels would use it, and what it replaces. You decide and pay.
2. 🧍 You make one account and one key, for all channels.
3. 🤖 The key goes in the shared folder in `~/.config/`, never in git, and the code for it goes in `engine/`.
4. 🤖 Each channel gets a monthly share. When a channel's share runs out, it falls back to a free option or waits. It never takes another channel's share and never buys more.

## Part 4. What limits the number of channels

| Limit | Today | Room for |
|---|---|---|
| Phone verification | 2 channels per number per year, and Quickplay has probably used one | about 1 more until late 2027, then 2 a year. **The tightest limit** |
| ElevenLabs Starter ($6 a month) | 40,000 credits this month; Quickplay needs about 27,000 a month | about 14 more nine-minute narrations a month, or a channel with no narrator. The next plan, Creator, is about $22 |
| YouTube uploads | [100 a day](https://developers.google.com/youtube/v3/determine_quota_cost) for the whole project | about 25 channels at 4 uploads a day |
| Disk | 124 GB free, about 15 GB a month for Quickplay | fine once clean-up exists |
| The Mac | one render at a time, on workdays | not measured with two channels |
| Your Claude plan | shared by every channel's runs | not measured; watch it with the second channel |

## Part 5. How the folder will look

```
Channels/
  NEW-CHANNEL.md      this file
  CLAUDE.md           rules for every channel (part 3)
  engine/             shared code: upload, schedule, stats, voice, audio, render
  _template/          an empty channel to copy
  quickplay/          the first channel, with its own code until it moves to the engine
  <channel>/
    CHECKLIST.md      part 2, ticked as it goes
    CLAUDE.md         this channel's rules and your decisions
    .claude/skills/   make-video, review-channel
    docs/STRATEGY.md  goal, tests, decisions
    src/              its look and animation
    data/             idea queue, schedule, what it learned
    videos/           one folder per video
```

Everything is one git repository, except videos, downloaded pictures and sound, and installed tools. Claude's memory is shared by all channels, so each note says which channel it's about.

Logins and keys stay outside, in `~/.config/`: one shared folder for services, and one per channel for its YouTube login.

## Part 6. The three ideas so far

**Self-improvement animated shorts: the best second channel.** Looked at on 2026-12-23:

| | [Day One Films](https://www.youtube.com/@dayonefilmsofficial) (Discipline) | [Last Soul](https://www.youtube.com/@lastsoulorigin) (1 Minute) |
|---|---|---|
| The video you sent | 7.7 million views, 2:38 | 1.5 million views, 4:59 |
| Subscribers | 128,000 | 23,000 |
| Their other recent videos | mostly 30,000 to 100,000 views | mostly 3,000 to 25,000 views |
| How often | every 2 to 4 days in November, about once a week in December | every one to two weeks lately |

- Neither posts daily. One or two films a week plus Shorts is a better start.
- Last Soul's 1.5 million is one hit; its next best recent video has 75,000.
- From the frames, the characters are simple flat shapes with plain faces. Remotion can animate that style from code, with no paid video generator. The hard part is acting and timing, so make one 60 second scene before committing.
- Main risk: "lazy person becomes disciplined" every time is the same-situation, same-outcome pattern YouTube refuses to monetize. The queue needs real stories with different endings.

**Video game top 10s: workable.** Quickplay's code already fetches Steam screenshots. It needs a real opinion in the script and a source for every claim. Gameplay footage needs its own rights check.

**Spooky Reddit stories: change the idea first.** The posts belong to the people who wrote them, Reddit reportedly requires approval and a separate agreement for commercial use of its data (I couldn't open its own policy page to confirm), and an AI voice reading over similar images is very close to YouTube's spam example. Original horror stories with a strong look would avoid most of that.
