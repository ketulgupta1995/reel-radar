# Planner: day log and habits

- **Day log items**: their definitions (`LogItemDef`: a tick or a number, with an order) live in `planner-settings` as `logItems`, merged like tags; built-ins have no entry until changed, so a doc without the field (from an older device) reads as the seven built-ins.
  A removed item keeps its entry.
  A day's values are `DayLog.ticks` (`{ at? }`, minutes after midnight, only for a tick made on the day itself) and `DayLog.counts`, written through `setLogTick()`/`setLogCount()`;
  `LogItemDef.from` (additive, `"piano"`) marks an item another app fills in: `linkLogItem()` turns it into a `min` count with a daily target (only one item per source; a tick item's old ticks stay but stop counting), `unlinkLogItem()` drops the mark and keeps it a count;
  `updateDayLog()` and the backup import both clean them with `cleanTicks()`/`cleanCounts()`.
  Ticks stay out of the schedule's Done column and out of search.
- **Day log streaks and habits**: a tile shows `🔥n` (`🔥nw` for weeks) once `habitStreak()` reaches 2.
  It counts back from the day shown, and an open day (or week) doesn't break the run.
  A `LogItemDef.target` (`LogTarget`, additive) makes the item a habit: tick items take `daily` with `days` or `week` with `n` (Monday to Sunday, `weekStart`); number items take `daily` (at least `n`) or `atMost` `n`, either optionally on `days`.
  Days outside `days` are `off` and skipped by the streak; an at-most day with no `planner-log` entry at all is `none` (not judged), and one with an entry but no count counts as 0.
  Every target goes through `cleanTarget()` (also on backup restore); a tick `daily` target without days is no target.
  One target applies to all history.
  Water's goal is a `logItems` entry with id `WATER_ID` ("water"), `removed: true` so tabs from before habits (which list every stored item) never show it;
  `allLogItems()` leaves it out, and `waterGoal()`/`useWaterGoal()` read it (default `DEFAULT_WATER_GOAL`, 2.5 L).
  `plannerHabits.ts` is the one place that decides what counts: tiles and Stats → Habits both use it (`habitStreak`, `bestStreak`, `habitRate`, `habitCells`), and `habitsDone` is what the timeline and the Done lane show: ticks with a time, and numbers that met their target, at `DayLog.countsAt` (set by `setLogCount` when the number changes on the day itself, whoever writes it; one filled in on a later day has no time and isn't placed).
  A rate leaves out days `off` and `none`, and the day (or week) holding the end date until it's met.
  Habit heatmaps always cover the last 12 months, whatever the period switch says.
  Stats fetches `/api/usage` only when its App section is opened (one counted read each time Stats is opened and App is shown).
- **Bedtime**: a `DayLog.sleep` before noon was after midnight, the night that began on that day (`sleepHours`, `autoSchedule`'s `bedtime`, and `dayMarks`, which draws it at 23:45 labelled "after midnight").
  The day log's bedtime clock (`ClockTimePicker bedtime`) reads a tapped 12 to 5 as AM and 6 to 11 as PM, so 12:30 isn't saved as noon.
