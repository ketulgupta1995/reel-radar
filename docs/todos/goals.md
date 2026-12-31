# Planner: goals

- **Goals**: live in `planner-settings` (no extra doc to read).
  Todos and daily tasks hold a `goalId`, which each day's copy of a repeat inherits, and `syncDailyFrom` carries a change to later days.
  A deleted goal's id stays on its tasks and just stops matching.
  `computeGoalProgress()` is the one place that decides what counts.
  The percentage covers one-off tasks only, because repeats have no end; every finished copy of a linked repeat counts, including cleared ones (`doneDates`), and missed copies don't.
  A goal may carry a `GoalPlan` (additive: `kind`, `area`, `why`, `target`, `unit`, `per`, `source`, `stages`, `entries`; always through `cleanPlan()`, also on restore).
  A goal without a `kind` works as before.
  `judgeGoal()` is the one place that decides whether a goal is behind; a merge keeps the entries logged on both devices (`newerGoal`), whichever copy is newer.
  A habit or level with a `source` reads the day log and is never logged by hand.
- **Goal steps**: `Goal.work` (`GoalWork`: minutes, times a week or month, 0 = once) is what Today and the week plan offer; a task made from one has `goalStep`.
  A stage whose task is ticked is ticked too (`settleStages`, `doneBy`; `reopenedAt` keeps one unticked by hand open).
  Today shows one offer at most until +n is tapped, and none while `currentAsk` has a question.
  The week plan is offered Monday to Wednesday until answered on that device.
  All these fields are additive
- **Habits that help a goal**: `Goal.habits` holds day log item ids (water too).
  They stay habits: ticked in the day log, never offered or made into tasks, and no extra load in TooMany.
  The card shows `habitsThisWeek` against each item's own target; a goal behind for 3 weeks says which habit was missed, or that they were kept (`habitsKept`).
  `helpfulHabits` (goalCoach) preselects them for a new goal by their names
- **Goals linked to other apps**: `Goal.source` is a day log item, `weight`, or `app:books`, `app:piano`, `app:tasks`, `app:savings`, `app:spending`.
  Books are copied in as entries (`book:<id>`, once each; `skip` holds the ones that don't count).
  Songs mastered in Piano come the same way (`song:<id>`, by `SongProgress.masteredAt`; one mastered before that was kept has no day and is left out).
  A savings goal's `count` is `added` (the rise), `saved` (only what was put in, by Money's `growth()`) or `balance`.
  `components/GoalNote` shows a linked goal in one line on Books, Piano and Money (a percentage there, never an amount), and syncs only when this device has such a goal.
  **Money numbers are never stored in a goal, logged or sent**: `planner-settings` isn't encrypted, so a goal keeps only holding and category ids, and `measuredGoals()` holds the amounts in memory.
  `refreshGoalLinks()` syncs only the docs a linked goal needs
- **Goal archive**: `Goal.archivedAt` (additive, set by `setGoalArchived`, kept by `updateGoal`/`setGoalDone`, the settings merge and `restoreSettings`) puts a goal away.
  `activeGoals()` (not archived; achieved ones stay, like `activeLists()`) feeds the add box, task details (which still shows a task's current goal even when archived), the stuck-goal heads-up and the review;
  Search still finds it and opens Plans › Goals with Archived open.
  A goal that is both achieved and archived shows only under Archived.
  Tasks keep their `goalId` and progress still counts.
