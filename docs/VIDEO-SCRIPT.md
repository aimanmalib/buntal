# Video script

Target length 2:45 (2:30 to 3:00), 1920 × 1080. English captions burned in, plus an `.srt`. The app's own sound
under the narration. My face and upper body stay in frame whenever the camera is live, with the signal dock (chest and
belly waves, breathing rate) visible in the corner, so the live Presage signals are on screen.

Source: a take from the in-app demo recorder (`Videos/Buntal/buntal-demo-*.webm` plus its tape). If no live take
exists in time, the fallback is a replay of a recorded session in file mode, labelled "Replay of my recorded session"
on screen for its whole length. A simulator take, if used, is labelled "Simulation".

The simulator cut is built in `video/`: `video/take.json` drives the app from the keyboard, `video/record.mjs` records
it, `video/skrip.json` holds its narration and `video/index.tmpl` places the cuts. It carries no app sound, since the take
is captured without an audio device. From 0:12 to 0:25 it shows real signals: my own 14 second clip from 15 December,
chin to waist, beside the real app playing on what the SDK read from it (`video/nyata.mjs`). That part has its own label,
"My own clip from 15 December, processed by the SmartSpectra SDK in file mode", and everything else in the app window is
labelled as a simulation. The metrics code and the two commands to try it come before the close.

The cut from my own clip is built in `video/b/` with one command, `video/b.sh`. It replays the clip's SDK tape in the real
app, with the label "My own recording, processed by the SmartSpectra SDK in file mode, replayed at 1×" for as long as the
clip or the game is on screen. Its narration is `video/b/skrip.json`; what belongs to one clip stays outside the repo.

Every number spoken comes from `docs/MEASUREMENTS.md`. Placeholders in capitals are filled from it when the video is cut.

| Time | Picture | Narration |
|---|---|---|
| 0:00 to 0:10 | Level 1. I breathe in with my chest: Buntal hiccups and stays down. Then with my belly: he puffs up and rises to the plankton. | "Chest breath. Nothing. Belly breath. Up he goes." |
| 0:10 to 0:30 | Welcome screen, then the consent screen. Cursor rests on the list. I press Turn on camera. Framing screen shows my waist in view and both waves flowing. | "This is Buntal. Before the camera turns on, it tells you what it reads: a chest wave, a belly wave, breathing rate and whether you are talking. Telemetry is off in code. Sit so your waist is in the picture." |
| 0:30 to 0:55 | Calibration: three chest breaths, three belly breaths, then the result with its numbers. | "Calibration takes three chest breaths and three belly breaths. SmartSpectra gives the chest and the belly as two separate waves. For each breath, the game works out how much came from the belly. CALIBRATION_RESULT." |
| 0:55 to 1:55 | Level 1 played live. Signal dock visible. One talking pause shown (I say a few words, play pauses, then resumes). Breathing rate appears when stable. | "Belly breaths lift him. Chest breaths make him hiccup. The plankton come at my own pace, and it never asks for fewer than six breaths a minute. If I talk, the game pauses, so speech never counts as a breath. The rate only shows when the SDK marks it stable. The game itself adds about half a second between my belly rising and the fish rising." |
| 1:55 to 2:20 | Level 2 "Firefly Bend". Breathing out moves the current; a long slow breath out carries him further. Reaching the firefly tree. | "Level 2 needs the opposite skill. The river only flows while I breathe out. A long, slow breath out carries him further than a sharp one." |
| 2:20 to 2:45 | Tide card with the last minute of both waves. Settings › Your data: "Telemetry: off (fixed in code)", Delete everything. Short title card with the repo link. | "Each round ends on a tide card. It is only saved if I choose. In my measured sessions the SDK talked to one Presage host, to check the key. Buntal is a game. It does not diagnose, treat or give health advice. The code and a no-camera test are on GitHub." |

## Checks before publishing

- Audio length equals video length; loudness −16 to −17 LUFS; true peak at or below −1.5 dBTP.
- A transcript of the final audio matches this script.
- On-screen text and narration pass the banned-claims gate (`npm test` scans this file).
- No frame shows a key, a file path with a user name, or another person.
