# Failed at render: mastering the long video

Ran `npx tsx scripts/qp.ts render 2027-01-03-hits-90s`. All 12 pieces and the sound were drawn, then mastering stopped:

    Unable to parse "limit" option value "NaN"
    Command failed: ffmpeg ... -af volume=-0.40dB,aresample=192000,alimiter=limit=NaN:level=false:latency=true ...

## Cause (from reading the code, not measured)

`loudnessOf` in `scripts/lib/audio.ts` (line 15) calls `spawnSync` without `maxBuffer`, so Node cuts ffmpeg's output off at 1 MB. ebur128 prints a line every 0.1 s: about 10,180 lines for this 16:58 video, against about 5,600 for a nine minute one. The summary with the peak comes last and is lost, so the peak is NaN. Every 16 minute edition will fail the same way.

Fix: add `maxBuffer: 1 << 26` to that call, and make `loudnessOf` fail when the peak isn't a number.

## Don't trust qa here

`qp qa` printed `long: ... peak NaN dBFS` and still said OK, because `NaN > -0.5` is false (`scripts/lib/qa.ts`, line 155). `out/long.mp4` is the first mastering try and was never verified. The status was set back from `qa-passed` to `checked` by hand.

## To finish, once the code is fixed

1. Delete this file.
2. `npx tsx scripts/qp.ts render 2027-01-03-hits-90s --only long` (about 40 minutes; also makes `out/thumb.png`, which is missing). `out/long.raw.mov` is the finished picture and sound before mastering.
3. `qp qa`, `qp package`, `qp upload`. The three Shorts are rendered and fine. Nothing is on YouTube.
