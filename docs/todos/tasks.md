# Planner: tasks, lists, repeats, bin, search

- **Todos** are stored one doc per month (`planner-YYYY-MM`), plus `planner-daily` for repeating tasks. `loadTodos`/`saveTodos` keep the per-day API on top of that.
- **Adding to another day**: pull its month first (`syncPlanner([date])`), so the task lands in the latest copy. If the pull fails, the task stays on this device and merges when it pushes.
- **Postponing**: `postponeCount()` is the one reader of a todo's `postponed` (tasks older than that field count once if they have `carriedFrom`).
  `carryOverdueTo()` and `moveTodoToDate()` raise it; a move only counts when an unfinished task leaves today or a past day for a later one, not when future plans are rearranged.
  Overdue covers one-off tasks only, because every day gets its own daily copy.
  Todo ids are unique across a month doc: `saveTodos` treats the same id on another day as a move.
  **Why it moved**: every counted postponement sets `Todo.askWhy` and fires `POSTPONED_EVENT`, which opens WhyMoved (after the night window, if that is open);
  `answerWhy()` clears it and adds `{at, why}` to `Todo.whys` (at most `MAX_WHYS`, both additive).
  Left unanswered, it waits in the strip at now.
  From the third time, the answer is followed by the fix for that reason (a time, 10 minutes, a first step) or Drop it.
  Copies to another day drop both fields;
  Stats › Tasks counts the reasons.
- **Help me start** (`StartHelp`, `startWithHelp`, `HELP_MINUTES`): in every open task's details, and as a button on today's Any time rows and the card at now once a task has moved `SLIPPING_AFTER` times.
  It starts an ordinary focus session with `minutes` and `step` on `FocusSession` (this device only, additive), so the time is recorded like any other.
  A new step joins the task's checklist, never a repeating task's (it would carry to later days).
  When the minutes are up the focus screen offers Keep going (`keepFocusing` drops `minutes`) or Stop here.
- **Deadlines**: a todo's `due` is separate from the day it's planned on, so moving or carrying a task keeps it.
  Only one-off tasks have one: `addTodo`, `setTodoDue` and `makeTodoDaily` enforce that, and `copyTodoToDate` drops it.
  `getDueTodos()` feeds the tray, and the page leaves those tasks out of Left from earlier so each shows once.
  That tray can hold tasks planned ahead, so `syncTrayPlanner()` pulls next month as well as every past one.
- **Repeats**: `RepeatRule` (`lib/todos/reminders.ts`) holds one kind at a time on a `DailyTask`: `days`, `every`, `monthDay`, `timesPerWeek` or `after`; none means daily.
  `normalizeRepeat()` enforces that.
  `repeatsOn()` only knows the calendar; a `timesPerWeek` task also depends on what's done that week, so go through `missingDailyTasks()` with a `doneInWeek` count.
  Its streak counts weeks, not days.
  An `after` task comes back that many days after `lastDone`, then stays every day until it's ticked; it has no streak.
  Every tick must go through `withDone()`, which also keeps `prevDone` so that unticking restores the old date.
  Giving a repeating task's copy a time sets it for later days too (`syncDailyFrom`), which is why auto-schedule skips repeating tasks.
- **Hide until** (`Todo.hideUntil`, `hideTodoUntil`): moves a one-off task to that day and keeps its deadline out of the tray until then, or until the deadline itself if that comes first.
  Hiding is not a postponement, unless the task has already slid: then it counts and asks why, so hiding can't be used to dodge the question.
- **Bills from Money** (`moneyBills.ts`, `Bills`): worked out live from this browser's Money copy, and never written to a `planner-*` doc, because those are stored unencrypted.
  They show a name and a day, never an amount; Paid ticks the bill in Money itself.
- **Tags**: a `TagId` is any string.
  Read names and colours with `tagLabel()`/`tagColor()`, and offer choices with `useTags()` (it starts on the built-ins, so the first render matches the prerendered page).
  Colours come only from `TAG_PALETTE`, validated together, which is why tags stop at `MAX_TAGS`.
  Removing a tag keeps its entry so old tasks and stats still show it.
- **Lists and goals order, archive**: `RememberList.order`, `ListItem.order` and `Goal.order` are additive and only set by arranging (`reorderLists`, `reorderItems`, `reorderGoals` number the given ids 0..n).
  Without one, lists and goals sort by `createdAt` (a new one goes last) and open items by `-createdAt` (a new one goes on top); pinned items still come first.
  Moving an item to another list drops its `order`.
  `archivedAt` puts a list away: it leaves the tiles and every place that offers lists (`activeLists()`: add box, review, task details, Move to list) but keeps its items and media and stays in search.
  Backups keep all three fields.
- **Bin** (`planner-bin`, `BinItem`): tasks the user deletes (task details, Left from earlier's Drop, the review's drop) go through `binTodo()`, and Clear completed bins what it clears; they stay `BIN_DAYS` (7).
  `deleteTodo()` itself never bins, because moves use it too.
  `restoreTodo()` takes a task out of the bin, so every Undo also clears its entry.
  `loadBin()` hides expired entries and the next write drops them.
  The bin isn't in `plannerKeys`: it's pulled only when Settings › Bin opens (`syncBin()`), and `restoreFromBin()` pulls the task's month first.
  The backup leaves it out.
- **Countdown events** (`PlannerEvent`: name, date, optional emoji, `yearly`): stored in `planner-settings` as `logItems` entries with id `event-<uuid>`, `removed: true` and an `event: {date, emoji?, yearly?}` field, NOT as a new top-level list.
  A tab from before events rebuilds the doc from its four lists, so a new field would be dropped on its next merge, while entries in a list it knows keep their extra fields and merge one by one.
  `allLogItems()` leaves them out, `settingsBackup()` exports them as `events` (not in `logItems`), and `restoreSettings()` cleans them with `cleanEvent()` and refuses `event-` ids among log items.
  The date maths is in `plannerEvents.ts`.
  No extra database reads or writes: an edit is one settings push, like a goal.
- **Getting ready for an event** (`PlannerEvent.prep`, `PrepStep`, additive, always through `cleanEvent`): `makePrepTasks()` (`eventPrep.ts`) turns a step into a one-off task on today's list, `before` days ahead of the event or on the first day the planner is open after that, with the event's day as its `due`.
  Call it only after a sync that worked. The id `prep:<step>:<event's day>` makes two devices agree on one task, and `madeFor` keeps a deleted one from coming back; a yearly event's steps come again the next year.
  Moving the event moves the deadline of its unfinished tasks (`movePrepTasks`).
- **Year view** (`Calendar › Year`, `yearView.ts`, `holidays.ts`): marks events, public holidays, open deadlines and goal dates, plus the long weekends.
  Holidays that follow the moon are typed in per year from the central government's list, so **add the next year to `MOVING` when it comes out (about July)**; a year without them says so.
- **Untick all** (`untickAll`, `retick`): unticks a list to use it again; items keep their place. Clear done still deletes them.
- **Search**: the planner's Search pulls everything once on open, then filters this browser's copy, so keep it free of per-keystroke requests.
  A result opens its day, list item or Goals inside the page.
  From outside, `/todos?date=YYYY-MM-DD` and `/todos?list=<id>&item=<id>` (or the old `/todos/lists?…`, redirected) open them; the planner clears its parameters so a later reload goes back to the tab in the address (Today without one).
