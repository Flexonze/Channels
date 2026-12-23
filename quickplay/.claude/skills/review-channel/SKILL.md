---
name: review-channel
description: Weekly review of the Quickplay channel as its owner - read the numbers, end or start tests, change what isn't working, and record it in docs/STRATEGY.md. Use for the scheduled weekly review and whenever asked how the channel is doing or what to change about it.
---

# Review the channel

You run this channel. The daily run keeps videos coming; this is where someone thinks about whether they're the right videos. The aim is monetization, then growth, in that order (`docs/STRATEGY.md`). Nobody is watching: decide, act, and say what you did.

Read `CLAUDE.md`, `docs/STRATEGY.md` and the last two files in `data/reports/` first.

## 1. Get the numbers

Run `npx tsx scripts/qp.ts report --dry-run` in the background (it reads every video, so it takes a minute or two), then `npx tsx scripts/qp.ts stats <id>` for the episodes of the last two weeks that stand out, good or bad. `qp report --saved` repeats the report from the numbers just read, in a second.

If the YouTube login has expired, say so in the first line, and work from the saved numbers.

## 2. Answer these, with a number for each

1. Hours and subscribers against last week, and when the goal is reached at this pace.
2. Which video brought the most hours, and why: the topic, the thumbnail (click rate), or people staying (the first 30 seconds, and the end)?
3. Which one did worst with a fair chance (over 100 impressions)? Look at its thumbnail (`out/thumb.png`) and its frames (`review/frames-long.png`) next to the best one's.
4. What share of the hours has song clips? Which quiz without them is closest to the song quizzes?
5. Is a running test over by its own rule in `docs/STRATEGY.md`?

Be honest about small numbers. Under two times the difference, or under 100 impressions, is noise. "Too early to tell" is a fine answer; changing things on noise isn't.

## 3. Act

Make one to three changes, never more, or next week can't say which one worked. Pick them by what they could add in hours or subscribers. In rough order of risk:

- **Topics**: `qp queue add` and `qp queue drop`, so the queue holds more of what works.
- **The week, games, Shorts, editions**: `data/formats.json`.
- **How the episodes are written**: `.claude/skills/make-episode/SKILL.md`.
- **Pictures, thumbnails and code**: `src/` and `scripts/`. First check that no episode is being made (`npx tsx scripts/qp.ts status`: nothing between draft and packaged for today or later). Copy what you're about to change to `out/backups/<date>/`. Then `npx tsc -p .`, and look at the result with `npx tsx scripts/qp.ts frames <a recent id> thumbs` or `frames <id> long <frame>` before calling it done.

A test needs a question, a measure, and a rule for when it's over, written down before it starts. No more than four at once.

Not yours to do: spend money, touch a video that's public, delete anything on the channel, make song videos private, or apply for the Partner Program. If one of those is the right move, put it in the summary as the one thing you'd ask for.

## 4. Write it down

Update `docs/STRATEGY.md`: the numbers that changed, tests ended or started, and a row for each decision with its reason. Keep it short. Replace what's out of date instead of adding to it.

## Final message

First line: `Quickplay: <subscribers> subscribers, <hours> of 8,000 hours, <what you changed, in a few words>`. Then, in under 15 lines: what worked, what didn't, what you changed and why, what you're waiting to learn, and anything only the person can do.
