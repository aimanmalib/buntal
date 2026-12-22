# Consent and Data Handling

This is the full version of the section in my post. Every network and file statement below comes from a measured run
in [MEASUREMENTS.md](MEASUREMENTS.md) (H5 network, H6 files). Where I have not measured something, I say so.

## Before the camera turns on

Buntal shows a consent screen before every session. It lists what the camera sees, what Buntal reads, where the
processing happens and what leaves the computer. Nothing starts until you press "Turn on camera". "Not now" or Esc
on that screen goes back. Once a session runs, Esc or Stop turns the camera off from any screen.

In simulation and replays the same screen shows, with "Continue with the camera off". The camera stays off in those
modes, so a judge testing without a camera still reads the data notes.

## What is measured

Buntal asks the SmartSpectra SDK for four things only:

- a chest-movement waveform (`upperTrace`),
- an abdomen-movement waveform (`lowerTrace`),
- breathing rate,
- a yes or no "talking" flag.

It does not request pulse, heart rate variability, blood pressure, expressions, micromotion or any other signal. The
list is fixed in code (`src/input/sdk-options.ts`) and a unit test fails if anything else is added.

## Where it runs

The SDK processes camera frames on your computer. Buntal never saves or uploads video from a normal session.
Presage's Telemetry and Privacy page says the SDK sends no raw frames and no measured vitals.

## Network

- Telemetry is off in code: `enableTelemetry: false`, set where the SDK is created. There is no switch for it in the
  app. Settings shows "Telemetry: off (fixed in code)" as plain text.
- Accumulated output is off too (`enableAccumulatedOutput: false`).
- Measured: in my file-mode sessions under `strace` (H5), the only host the SDK looked up and connected to was
  `cont-api.physiology.presagetech.com`, over HTTPS on port 443. Nothing else, apart from the local DNS resolver.
- The SDK checks the API key and usage with that host during a session, not only at the start. When the network
  dropped in one run, the SDK stopped with error 5 ("A network error occurred"). Buntal then stops the level and says
  the network is the cause.

These network runs were on Linux, in file mode. I have not traced a live camera session on Windows yet.

## AI services

**AI services: none.** Buntal never calls `requestInsight`, and the SDK's Insights feature needs cardio metrics that
Buntal never requests, so no insight snapshot is made.

## Storage and retention

What Buntal itself keeps:

- **Calibration** lives in memory and is gone when you close the app.
- **Settings** (language, display, sound, camera choice) are saved in the app profile.
- **API key** is saved only with Electron `safeStorage` (encrypted by the operating system). If the system offers no
  encryption, Buntal refuses to save the key rather than writing it in plain text.
- **Save card** is your choice. It writes a PNG and a small JSON (breath counts and breathing rates, no video and no
  images of you) to a folder you pick.
- **Export log** is your choice. It writes `buntal-log-<date>.zip` to Downloads: a summary and the signal tape (waveform
  numbers, rates, status codes). No video, no images, no API key. Main process removes the key from every byte before
  writing.
- **Demo recorder** is off by default. When you turn it on, a steady red REC marker shows in the header for the whole
  take. It records the app window only (no sound) to `Videos/Buntal/` with the signal tape beside it. The file stays on
  your computer.

What the SDK leaves (measured, H6): small text log files in the system temp folder, named
`SmartSpectra.<computer>.<user>.log.INFO` (and `.WARNING` or `.ERROR` when there is one). In my runs they were 348 to
540 bytes each and held the log header, a model path line and, in the run that lost the network, the two "Usage
verification failed" lines. No video, no images, no measurements. The file names include the computer name and the
user name. The SDK also created an empty `.cache/SmartSpectraSDK/` folder in the home folder. This was measured on
Linux.

## Deletion

- Settings › Your data › Delete everything removes your saved settings and the saved API key, after a confirm step.
- Saved cards, exported logs and demo recordings are ordinary files in folders you chose. Delete them like any file.
- The SDK's temp log files are not removed by Buntal. You can delete them from the temp folder, and the system's own
  temp clean-up removes them too.

## Sharing

Buntal sends nothing to me and has no account, analytics or crash reporting. The only network traffic is the SDK's
key and usage check above.

## Who it is for

It only measures the person in front of the camera who pressed Start. It is not for monitoring anyone else.

Buntal is a game. It does not diagnose, treat or give health advice.
