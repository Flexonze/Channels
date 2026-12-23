# One-time setup

What has to exist before the second channel. Once it's done, this file can go.

## Done (2026-12-23)

- [x] Quickplay moved into this folder, under git with everything else.
- [x] Folder trusted in Claude, and assigned to the Personal account in Solace. Both cover every channel in here.
- [x] Google Cloud project ready for more channels: its app is published, so logins don't expire every 7 days.

## You

- [ ] Create the private GitHub repo, empty, and push this folder to it.
- [ ] Decide if scheduled runs should commit and push their changes. Recommended: otherwise the backup goes stale.
- [ ] Turn on 2-step verification for the Google account and check its recovery email and phone. It holds every channel.
- [ ] Choose the second channel (`IDEAS.md`), so the shared code fits a real case.
- [ ] Optional, before December 31: create and phone-verify that channel under a temporary name. If YouTube counts by calendar year, that keeps both of 2027's verifications free.

## Claude

Quickplay's upload and stats code is mixed with quiz logic, so the reusable part has to be pulled out. Quickplay keeps its own code until a second channel has run well on the new one.

- [ ] `engine/`: sign-in, upload, scheduling, playlists, stats, weekly report, voice, audio, captions, rendering and checks, with nothing about quizzes in it.
- [ ] One YouTube login per channel. It refuses to upload to the wrong channel.
- [ ] Shared keys: ElevenLabs and the Google app file in one folder in `~/.config/`, and a monthly share of the credits for each channel.
- [ ] Only one channel renders at a time.
- [ ] Delete big video files some time after they're public. Quickplay keeps about 500 MB a day.
- [ ] `_template/`: an empty channel to copy, with its rules, strategy page, permission list and two skills, `make-video` and `review-channel`.
- [ ] `CLAUDE.md` in this folder, with the rules for every channel.

## A new paid service later

Claude says what it costs and which channels would use it, and you decide. One account and one key for all channels, each with its own share. A channel that runs out uses a free option or waits.
