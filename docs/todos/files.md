# todos: files

What each file is for, where its name doesn't say it. Not a full list: use CodeGraph to find code.

## Pages (`src/app/todos/`)

The Daily Planner (Bold focus),
one page with four tabs: useDay (the day's state and sync),
Today (timeline first: puts the parts below together, holds the tray's state, a held task's floating copy, and opens the page at now),
DayLine (the day on one line, from `dayLine()`: check-in, done, the card at now, what's next with the free time between, wrap-up),
StartHelp (Help me start: one small step and 10 minutes),
CurrentCard (the card at now; `Segments`, one per task),
AnyTime (the tasks without a time: a bar and tray above a phone's tab bar, a card on a laptop's right),
gestures.ts (row swipe `useSwipe`, hold-and-drag `useHold`, `justMoved`),
FocusScreen,
Leftover ("Left from earlier": overdue on today, the day before's on other days; inside the tray on a phone),
HeadsUp (deadline, stuck-goal and event lines; a phone shows one and "+n"),
CheckIn (woke, slept, weight with the change since the last one, water; `look` line, boxes or columns),
Habits (day log items: rings on a phone, chips on a laptop; a finished one is also a line on the timeline at its time, as is water drunk, drinks in a row joined),
WrapUp (the three notes),
Bills (Money's unpaid bills due by today, at the top of Any time),
Tasks (the Any time rows, `Markers`, `TickBox`, `useTick`),
useListReorder (lists and goals),
Arrange (drag-to-order column for lists and goals, OrderHandle, DropLine),
TaskDetails (incl. Add to a list; sheet, window or inline),
Window (the laptop's large centred dialog) and NewTask (every field of a new task in it),
AddBox (with a mic, `useVoice`: the browser's SpeechRecognition, button only where it exists (read in an effect), one final phrase run through `fromSpeech`, appended to what's typed; `prefill` puts shared text in and opens ShareSheet, "Where should this go?", portalled into `.bf`: the day shown, Tomorrow, Pick a day (a `Destination` `{kind: "day", date}`, used for that one task, then back to the day shown), a goal or a list; picking only sets the destination),
Schedule (the hour-by-hour Timeline with its Done lane, shown instead of the line by ⋯ › Hour by hour; Google Calendar events as read-only grey blocks, all-day ones as chips above; Today makes each timed event on today or a later day a task once the day has synced (`importCalendarEvents`, id `cal:<event id>`, the day log's `calImported` keeps a deleted or moved one from coming back) and hides the grey block of an event that is a task on the day),
CalendarLink (Settings › Google Calendar: paste the secret iCal address; useCalendarEvents(date) loads the day's events, cached an hour per day in memory and localStorage `reel-radar-calendar-cache` (this device, not synced) and read again hourly while open; CalendarSync is the Sync now button under both connections, `syncCalendarNow` one read of today),
GoogleConnect (the same screen's Sign in with Google: OAuth keys, Connect, calendar ticks, and a tag per ticked calendar that its events' new tasks get),
Year (Calendar › Year: twelve small months with their dates, long weekends),
WeekCalendar (the laptop's left column: a month, or the week as seven day columns),
Tools (DayTools, behind ⋯: Auto-plan, templates, reminders, the hour view, Clear completed; filters),
Calendar (week: day cards on a phone, columns with the To do strip on a laptop; month),
WeekStrip (a 44 px row of the days around the one shown, under the header; not from xl),
Halves (a laptop's two halves in Plans: rows, and the picked one),
Plans (a phone switch All/Goals/Lists/Events; on a laptop Goals/Lists/Events, each with `split`, via useLaptop; the review banner; Goals with its ⋯ menu and Archived fold, Lists, Events, Review),
Events (Plans → Events),
Settings (opened from the header gear over any tab: Appearance, then Your day: Habits & day log, tags, templates, reminders, and Your data: sync, backup, bin; Log out on a phone),
theme.ts (the saved System/Light/Dark choice and useTheme(); `daypart`/`useDaypart` for the time-of-day tint),
Icon (the planner's inline SVG icons),
motion.ts (`motionOK`, `withTransition` for View Transitions, `transitionName`),
Stats (a tab; section switch: Habits, Body, Tasks, Year, App, each opening with StatsParts' Tiles; Tasks has the unscheduled-done chart)/StatsHabits (summary tiles, habit rows, 12-month heatmap: under its row on a phone, above the table on a laptop)/StatsInsights (Body tiles and trends)/StatsYear (the year in review)/StatsParts,
Search (opens over any tab; results call back into the page); shared widgets RepeatPicker,
ClockTimePicker,
Slipping,
Deadlines,
media (photos, voice notes, files) and planner.tsx (dates, lengths, block layout and resizing; `useMedia`/`useLaptop` read a media query in an effect, so the first render is the phone's).
Moments (when the planner asks: `MomentStrip`, one line at now on today; `PlanWindow` and `NightWindow`),
WhyMoved ("Why did this move?"),
GoalGuide (a new goal in four steps, an existing one on one page),
with GoalSource (where a number comes from),
GoalSteps (help with a goal's steps) and TooMany (all goals together ask too much);
GoalRow (a goal's offer on Today),
GoalWeek (the week's steps),
GoalBehind (behind for 3 weeks). page.tsx runs useReminders and useFocusAlert so they fire on every tab; layout.tsx loads its fonts with next/font. ?date= opens a day,
?do=plan|replan|night|ended the window a tapped notification asks for (an open planner gets `{plannerDo}` from the service worker instead),
and ?list=&item= a list item,
and ?shared_title=&shared_text=&shared_url= (what the service worker, or `/share`, makes of text from an installed Android app's Share menu) puts `fromShare` of them in Today's add box and opens its "Where should this go?" sheet; then the address is cleared.
The old sub-pages (/todos/stats, lists, review, goals, search) and /planner-next redirect to /todos (next.config.mjs, query kept)

## Logic (`src/lib/todos/`)

- **eventPrep.ts**: an event's "get ready" steps as tasks ("use client")
- **holidays.ts**: India's public holidays by year, and the long weekends they make (pure)
- **yearView.ts**: what Calendar › Year marks (pure)
- **calendarIcs.ts**: Google Calendar import (pure): parseIcs reads an iCal feed, eventsOn lists a day's events in the viewer's zone (repeats, EXDATE, moved occurrences, time zones), calendarLinkOk accepts only a Google secret iCal address, dayBounds
- **googleCalendar.ts**: Google Calendar through OAuth (no Node imports): authUrl, exchangeCode, revoke, access tokens kept per instance, listCalendars, toCalEvents/googleEventsOn (cancelled, declined and workingLocation left out; untitled = "Busy"; an event on two ticked calendars once, with the first one's tag; a timed event carries its calendar's `tag`, which `importCalendarEvents` puts on the new task)
- **googleCalendarDoc.ts**: The encrypted `google-calendar` doc {clientId, clientSecret, refreshToken?, calendars?, tags? (calendar id → planner tag id)} (server only), read fresh each request
- **todos.ts**: Todo and daily-task model and logic, planner sync, importCalendarEvents (calendar events as tasks; the calendar is only read) ("use client")
- **plannerBackup.ts**: Planner export/import: days, daily tasks, day log, lists, tags, templates, goals, log items ("use client")
- **reminders.ts**: Reminder rules shared by the page and the server (no "use client"); also the checks (`dueChecks`, `missedBlocks`, `DEFAULT_CHECKS` 8:30 and 21:30)
- **push.ts**: Browser side of reminders: service worker, subscribing, notify(), the saved lead (loadReminderLead/saveReminderLead), and Money's asks (`reel-radar-money-reminders`)
- **pushReminders.ts**: Server side of reminders: subscriptions, what's due, sending
- **reminderActs.ts**: Server side of a notification's buttons (done, later, tomorrow, habit tick)
- **webPush.ts**: VAPID signing and RFC 8291 encryption with Node crypto (server only)
- **lists.ts**: Planner lists (wishlist, things to remember): items, quick-add parsing, archive (activeLists), order (reorderLists/reorderItems), addTodoToList, sync ("use client")
- **media.ts**: Photo/voice-note/file uploads to /api/media: shrinking, type and size limits, fileMime (type from the name), cleanMedia, copyMedia, fmtBytes
- **plannerMedia.ts**: Where each attachment is (task, list item, Bin), leftovers, attachments on old finished tasks, forgetMedia (Stats → App)
- **plannerStats.ts**: Planner stats aggregation, and computeUnscheduled (tasks with no `start` done per day by `doneAt`, open ones on past days) (pure; used by Stats)
- **plannerInsights.ts**: Sleep hours, day log trends and patterns, planned vs. actual time, review week, month data, goal progress (pure)
- **goals.ts**: Goal plans (pure): kinds (number, level, habit, limit, project), areas with examples, cleanPlan, planProblem, mergeEntries
- **goalProgress.ts**: judgeGoal: a goal's status (soon, on, behind, over, reached) against its pace; wantsStep, late and coming stages (pure)
- **goalSteps.ts**: Goals and the planner's stored days together: goalAsks (what Today asks), weekSessions, addGoalTask, settleStages, goalSteps (steps the day's plan offers), what was put away ("use client" data)
- **goalWork.ts**: What goals ask of a week and a day (pure): sessionsLeft, nudgesFor, placeNudges, planWeek, loadWith, stayingBehind
- **goalCoach.ts**: Step and stage ideas from a goal's name, area and size, by rules on the device: no AI, no request (pure)
- **goalLinks.ts**: Numbers from other apps: Books' finished books become entries, Money's stay in memory; LINKS_EVENT
- **moneyGoals.ts**: Money's side of a linked goal, worked out from this browser's Money copy; imported on demand
- **moneyBills.ts**: Money's bills and savings due by a day, and ticking them there ("use client")
- **focusSound.ts**: Rain or white noise made in the browser during a focus session; off by default, this device only
- **yearReview.ts**: A year's numbers and what they suggest for the next one (pure)
- **postpone.ts**: WHYS (8 reasons a task moved, each with a fix and a tip), countWhys, cleanWhys (pure)
- **plannerHabits.ts**: Habits: a day-log item against its target. dayStatus (done/partial/missed/off/none), habitStreak (days, or weeks for a weekly target), weekCount, habitProgress (the tile's "6/8"), bestStreak, habitRate, habitCells (Stats → Habits), habitSummary (the Habits tiles: mean rate, perfect days, longest run, weakest), targetLabel, waterItem (pure)
- **plannerSearch.ts**: Finds text in every day's tasks and day notes (pure; used by Search)
- **plannerToday.ts**: Today's rules: the line (`dayLine`: check-in, done, blocks, free time, events, now and wrap-up in order; `gapStart`/`gapSlots` the times a free stretch offers), the check-in (`bedtimeDay` which day's log a bedtime goes to, `checkInLeft`, `checkInOpen`), the current-task card's state (todayCard), the progress (dayProgress), the schedule's Done column (dayMarks), `timelineFrom` (the hour a laptop timeline starts: the earlier of wake and the first block, else 06:00), the timeline's Done lane (groupMarks merges ticks within 2 minutes, stackMarks pushes marks apart, laneMarks), and Left from earlier (leftFromEarlier, plus hideLeftover/leftoverHidden for the per-device hidden state, localStorage `reel-radar-planner-leftover-hidden` {date, ids}) (pure except those two)
- **plannerSettings.ts**: Tags, day templates, goals (activeGoals, setGoalArchived), day log items and countdown events: a synced doc, useTags(), useGoals(), useLogItems(), useEvents(), tagLabel(), tagColor() ("use client")
- **plannerEvents.ts**: Countdown events (pure): nextDate (yearly, 29 Feb on the 28th), daysBetween, upcoming, forToday (on the day + next 3 within 30 days)
- **autoSchedule.ts**: Proposes a day's plan from free time, priority and length (pure)
- **quickAdd.ts**: Reads the add-box shorthand: time, length, tag, priority, date, deadline, repeat; fromSpeech ("4 p.m.", "15 minutes", "hashtag work", "high priority" into shorthand), fromShare (shared title/text/url as one line, repeats dropped, 500 chars)
- **usageStats.ts**: Database reads/writes per local day (pure; used by Stats)
