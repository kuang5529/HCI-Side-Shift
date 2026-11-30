# Side Shift

Side Shift is a three-minute, first-person horror game for an HCI assignment. It adapts the Psychomotor Vigilance Task (PVT) into a left/right listening task. You stand at the center of a dark corridor and identify which side a footstep comes from.

## Demo video

[![Side Shift gameplay demo thumbnail](https://i.ytimg.com/vi/BJwSO6uu8bk/hqdefault.jpg)](https://youtu.be/Fuf0yCrn2I4?si=OHj7slAdXoVlGGJG)

[Watch the Side Shift gameplay demo on YouTube](https://youtu.be/Fuf0yCrn2I4?si=OHj7slAdXoVlGGJG)

## Run locally

1. Download the repository as a ZIP from **Code > Download ZIP**, or run:

   ```sh
   git clone https://github.com/kuang5529/HCI-Side-Shift.git
   ```

2. Open `index.html` in a desktop browser. Keep `index.html`, `style.css`, and `game.js` in the same folder. The game runs offline and requires no installation or build.
3. Plug in stereo headphones and use **Test left ear** and **Test right ear** on the instructions screen to check their orientation. Set a comfortable listening volume before starting.

## Play

1. Select **Begin session**. Face forward and wait for the footstep.
2. Press **Left Arrow** for a step on the left and **Right Arrow** for a step on the right. Respond as quickly and accurately as possible.
3. After a response, the camera and flashlight turn toward the side you chose and return to center. The door, ceiling light, and painting can vary on each turn. Footstep direction and volume are randomized. Near steps are loudest, followed by mid-distance and far steps.
4. The countdown is in the lower-right corner. Stay on the game tab for the full session. **End session** and switching away from the tab produce a partial report.

The two direction choices use a spatially consistent mapping. The footstep provides the direction cue, and the visual scene provides feedback after the response has been recorded. The measured RT includes sound-direction discrimination and key selection.

## Results and CSV

The results screen reports mean reciprocal RT, mean reciprocal RT at or below 500 ms, reciprocal RT variability (P90 minus P10), false RT percentage, lapses, and the fastest and slowest 10% mean reciprocal RTs. It also reports direction accuracy.

The game uses correct responses of at least 100 ms for the RT measures. Correct responses at or above 500 ms count as lapses. False RT percentage is pre-stimulus presses divided by trials where a stimulus played. The fastest and slowest groups each use 10% of eligible responses rounded up.

Select **Download trial CSV** to save the results. The game also keeps the most recent session in browser storage when available.

| CSV fields | Meaning |
| --- | --- |
| `session_id`, `session_status`, `session_elapsed_ms` | Session identifier, completion status, and elapsed duration. |
| `trial`, `planned_delay_ms` | Trial number and scheduled pre-stimulus wait. |
| `stimulus_side`, `distance_level`, `audio_gain` | Cue direction, near/mid/far level, and its relative volume multiplier. |
| `response_side`, `rt_ms` | Chosen direction and reaction time in milliseconds. |
| `outcome`, `lapse` | Result (`correct`, `false_start`, `anticipation`, `wrong_side`, or `timeout`) and a 0/1 lapse flag. |
| `audio_onset_ms`, `response_ms`, `onset_method` | Cue and press times relative to session start, plus the browser audio timing method. |

Blank fields indicate an event that did not occur. Audio onset is estimated from the browser audio clock, and actual output latency can vary with the device and headphones.
