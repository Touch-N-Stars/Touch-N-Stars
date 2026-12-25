# What every function is tested for

A function is not done when it works once. It is done when it also shows the right state after each of the
situations below. Applies to every row in [STATUS.md](STATUS.md), "Changes and tests".

## Per function

1. **It works:** start, progress, normal end, with the result NINA shows.
2. **It fails properly:** device not connected, wrong value, refused by NINA. The app says what happened.
3. **It is stopped:** by the app, and by NINA itself.
4. **It is started elsewhere:** in NINA or on a second phone. The app shows it without a reload.
5. **Old and new path agree** on NINA and on PINS.

## State: each while idle **and** while the function runs

After every situation the app shows the same as a freshly opened app and as NINA, without a tap on reload.
Nothing is started twice and no command is repeated.

| #   | Situation                                                                      |
| --- | ------------------------------------------------------------------------------ |
| S1  | app closed and opened again                                                    |
| S2  | function ends, fails or changes its values while the app is closed             |
| S3  | app in the background, screen locked, and back: 10 s, 2 min, 15 min            |
| S4  | page reloaded in the browser; second tab                                       |
| S5  | other page in the app and back                                                 |
| S6  | network gone for 5 s and for 2 min, then back                                  |
| S7  | device disconnected and connected again, in the app and in NINA                |
| S8  | other profile loaded                                                           |
| S9  | NINA or PINS restarted while the app is open: no old values, new session taken |
| S10 | other rig chosen: no value of the previous one stays                           |

## How

- Server side by script against the running programs (`tools/` in the plugin repository), app side with unit tests
  for each situation and by hand on a phone for S1 to S3 and S6, because only a real phone suspends the app.
- Simulators only, unless the maintainer has allowed real equipment for the session.
- Write into STATUS.md which numbers were tested where. A situation that was not tested is listed as open.
