# New channel checklist

**To start:** open Claude Code in this folder and say `New channel: <your idea>. Follow NEW-CHANNEL.md.` Claude copies this list into the channel's folder, does its steps, and stops when it needs you.

**Before the second channel**, the one-time work in `SETUP.md` has to be done. Ideas and research are in `IDEAS.md`.

## 1. Idea

- [ ] **You:** the idea in one sentence, two or three channels you'd like it to resemble, and a monthly budget ($0 is fine).
- [ ] **Claude:** study those channels, check the idea against the rules below, and say so if it's a bad fit.
- [ ] **Claude:** propose the length, how often to post, the Shorts, where every picture, sound and story comes from, and what makes each video different.
- [ ] **You:** agree on the format, or drop the idea.

## 2. Three test videos

Nothing is on YouTube yet, so dropping the idea here doesn't use up a phone verification.

- [ ] **Claude:** show three or four very different looks, and four voices if there's a narrator. None used by another channel.
- [ ] **You:** pick a look and a voice.
- [ ] **Claude:** build the videos and their Shorts, with new music, and make three complete ones.
- [ ] **You:** watch all three in a row. Would you watch a fourth? Do they feel like the same video three times?
- [ ] **Claude:** fix what you noticed, and write your taste into the channel's rules.
- [ ] **You:** say go.

## 3. YouTube channel

Same Google account and same Google Cloud project as Quickplay. Never make new ones.

- [ ] **Claude:** suggest names and handles, and make the avatar, banner, description and keywords.
- [ ] **You:** create the channel: YouTube > Settings > Account > Add or manage channels > Create a channel.
- [ ] **You:** verify the phone, which custom thumbnails need: Studio > Settings > Channel > Feature eligibility > Intermediate features.
- [ ] **You:** in Studio, add the avatar, banner, description and keywords, the country, and "not made for kids" if that's true.
- [ ] **You:** run the sign-in command Claude gives you. Pick the **new** channel, continue past the "unverified app" warning, and tick every box.
- [ ] **Claude:** confirm it's connected to the right channel, and turn on YouTube's daily click-rate report.

## 4. Automation

- [ ] **Claude:** fill a queue of 20 different ideas, and write the goal and the first tests in `docs/STRATEGY.md`.
- [ ] **Claude:** upload and schedule the first videos, enough to cover 5 days ahead.
- [ ] **Claude:** create two Solace tasks, making videos and the weekly review, at hours when no other channel renders.
- [ ] **You:** approve both tasks, then click **Run now** once on the first. Only a run started by Solace proves it works.
- [ ] **Claude:** after a week, check that every run finished and every video went out.

## 5. Keep it or not

- [ ] **Both:** the number it has to reach by day 90, written down now: ______
- [ ] **Both:** day 30: does it run without you? Fix that before starting another channel.
- [ ] **Both:** day 90: continue, change the format, or give the channel a new name and idea. It stays verified, so a failed channel can be reused.
- [ ] **You:** when it qualifies, apply for the Partner Program.

---

## Rules for every channel

If YouTube terminates one of your channels, you're [not allowed to have any others](https://support.google.com/youtube/answer/2802168). Its [spam policy](https://support.google.com/youtube/answer/2801973) names networks of channels and AI videos that reuse the same music and imagery. Its [monetization policy](https://support.google.com/youtube/answer/1311392) refuses templated stories and characters who keep living the same situation with the same ending.

1. Channels share accounts, subscriptions and code. They never share a voice, music, look, script or video.
2. Every video needs its own idea. If two could swap titles, don't make one of them.
3. Post only as often as the ideas stay good. Daily is a choice.
4. Channels don't promote each other in bulk or comment on each other's videos.
5. Turn on the AI disclosure for AI music and anything realistic. Plain cartoon animation [doesn't need it](https://support.google.com/youtube/answer/14328491).
6. Launch one channel at a time.
7. Claude never pays, upgrades a plan, or changes a public video.

## Limits

| Limit | How much |
|---|---|
| Phone verification | 2 channels a year per number. YouTube doesn't say if that's a calendar year. A prepaid SIM adds 2 more |
| ElevenLabs Starter, $6 a month | Quickplay uses about 27,000 of 40,000 credits. The rest covers about 14 nine-minute narrations. The next plan is about $22 |
| YouTube uploads | [100 a day](https://developers.google.com/youtube/v3/determine_quota_cost) for all channels. Quickplay uses 4 |
| The Mac and your Claude plan | Not measured with two channels yet |
