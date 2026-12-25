import type { GoalPlan, GoalStage, GoalWork } from "./goals";

// Helps someone turn a goal into steps, by rules on this device (no request, nothing leaves it): what the goal's name,
// area and kind suggest, sized by how much there is to do and how long there is. Everything is a suggestion to change.

export type CoachGoal = Pick<GoalPlan, "area" | "kind" | "target" | "unit" | "from" | "per" | "startOn" | "source"> & { name: string; by?: string };
export type StepIdea = Omit<GoalWork, "id"> & { why?: string; pick?: boolean }; // pick: ticked to begin with

type Topic = {
  id: string;
  test: RegExp;
  area?: string; // also used for a goal of this area whose name says nothing
  perUnit?: number; // minutes one of the goal's units takes, when it counts them
  main: StepIdea; // what you'd do again and again
  more: StepIdea[];
  stages?: string[];
};
const once = (text: string, minutes: number, why?: string): StepIdea => ({ text, minutes, times: 0, ...(why ? { why } : {}) });
const weekly = (text: string, minutes: number, times: number, why?: string): StepIdea => ({ text, minutes, times, ...(why ? { why } : {}) });
const monthly = (text: string, minutes: number, times = 1): StepIdea => ({ text, minutes, times, per: "month" });

// The first one that matches wins, so the narrower ones come first.
const TOPICS: Topic[] = [
  { id: "job", test: /\b(job|role|promotion|cv|resume|interview|career|salary|hike)\b/i, main: weekly("Work on finding a better role", 60, 2), more: [once("List what I did this year", 30, "The raw material for a CV"), once("Update CV and profile", 60), weekly("Practise interview questions", 30, 2), weekly("Apply to 2 places", 60, 1), once("Ask someone in that role for 20 minutes", 20)], stages: ["Update CV and profile", "Practise interviews", "Apply to 10 places", "Accept an offer"] },
  { id: "exam", test: /\b(exam|certificat\w*|degree)\b/i, main: weekly("Study one topic", 45, 4), more: [once("List every topic in the syllabus", 30), weekly("Do practice questions", 45, 1), once("Book the exam date", 15, "A date makes it real")], stages: ["List the topics", "Finish the first half", "Finish the second half", "Do 3 practice papers", "Take the exam"] },
  { id: "language", test: /\b(language|spanish|french|german|japanese|english|hindi|marathi|sanskrit|speak)\b/i, main: weekly("Practise the language", 20, 5), more: [weekly("Speak with someone", 30, 1), once("Pick one app or book and stay with it", 20), weekly("Learn 10 new words", 10, 3)], stages: ["Learn the 300 commonest words", "Hold a 5-minute talk", "Read a short book", "Talk for half an hour"] },
  { id: "code", test: /\b(app|website|site|software|build|launch|startup|business|shop|side project)\b/i, main: weekly("Work on it, one small piece", 60, 3), more: [once("Write what the first version does, in 5 lines", 20, "Keeps it small"), once("Show it to one person", 30), weekly("Look at what's done and pick the next piece", 15, 1)], stages: ["Decide what the first version does", "Make the smallest version that works", "Show it to 3 people", "Fix what they stumbled on", "Launch it"] },
  { id: "write", test: /\b(write|blog|posts?|novel|newsletter|articles?|journal)\b/i, perUnit: 150, main: weekly("Write", 30, 3), more: [once("List 10 things to write about", 20), weekly("Edit and put one out", 45, 1)], stages: ["Outline it", "Write a rough first draft", "Edit it", "Give it to someone to read", "Put it out"] },
  { id: "reading", test: /\b(read|books?|reading)\b/i, area: "reading", perUnit: 360, main: weekly("Read", 30, 4), more: [once("Choose the next 3 books", 15, "So a finished book doesn't end the habit"), weekly("Listen to a book on a walk or commute", 20, 3), weekly("Read in bed instead of the phone", 15, 5)] },
  { id: "piano", test: /\b(piano|guitar|songs?|music|sing|violin|tabla|play)\b/i, area: "piano", perUnit: 300, main: weekly("Practise", 20, 5), more: [once("Choose the next piece", 15), weekly("Play the hardest 4 bars slowly", 10, 3), monthly("Record myself and listen back", 15)], stages: ["Choose the piece", "Play each hand alone", "Play it slowly, both hands", "Play it at full speed", "Play it for someone"] },
  { id: "spend", test: /\b(spend\w*|eat(ing)? out|budget|expenses?|under|subscriptions?)\b/i, main: weekly("Check this week's spending", 10, 1), more: [weekly("Plan the week's meals", 20, 1, "Most eating out is unplanned"), once("Cancel one subscription I don't use", 15), monthly("Look at last month's spending", 20)] },
  { id: "saving", test: /\b(sav\w*|fund|invest\w*|money|loan|debt|emi)\b/i, area: "money", main: monthly("Move money to savings", 10), more: [once("Set up an automatic transfer", 20, "Then it happens by itself"), monthly("Fill in the month in Money", 10), once("Pick one cost to cut", 20)], stages: ["Decide how much a month", "Set up the transfer", "Reach the first quarter of it", "Reach half", "Reach all of it"] },
  { id: "weight", test: /\b(weight|kg|fat|lean|diet|slim)\b/i, main: weekly("Walk", 30, 5), more: [weekly("Weigh myself in the morning", 5, 2), weekly("Cook for two days at once", 45, 2), weekly("Strength exercises at home", 20, 2)] },
  { id: "run", test: /\b(run|running|marathon|10k|5k|cycle|cycling|swim|swimming|trek)\b/i, main: weekly("Train, easy enough to talk", 30, 3), more: [weekly("One longer session", 60, 1), weekly("Strength and stretching", 15, 2), once("Sign up for an event", 15, "A date makes it real")], stages: ["Do 20 minutes without stopping", "Do 30 minutes", "Reach half the distance", "Reach the full distance", "Do the event"] },
  { id: "body", test: /\b(walk\w*|yoga|gym|exercise|fit|fitness|strength|health\w*|stretch\w*|steps)\b/i, area: "health", main: weekly("Exercise", 30, 3), more: [weekly("Walk after dinner", 20, 5), once("Put the clothes and shoes out ready", 10, "Makes starting easy"), weekly("Stretch before bed", 10, 3)] },
  { id: "calm", test: /\b(meditat\w*|sleep|calm|stress|mindful\w*|gratitude)\b/i, main: weekly("Sit quietly", 10, 5), more: [weekly("Screens off an hour before bed", 15, 5), weekly("Write three lines about the day", 5, 5)] },
  { id: "trip", test: /\b(trips?|travel|visit|holiday|vacation|goa|abroad|visa|passport)\b/i, area: "travel", main: weekly("Plan the trip", 30, 1), more: [once("Shortlist 3 places", 30), once("Pick the dates and ask for leave", 15), once("Work out what it costs", 30), once("Book travel and stay", 60)], stages: ["Choose the place and dates", "Set the budget", "Book travel and stay", "Go"] },
  { id: "home", test: /\b(home|house|flat|room|kitchen|renovat\w*|declutter\w*|organi[sz]e|clean\w*|garden|move)\b/i, main: weekly("Do one corner", 30, 2), more: [once("Walk round and list what needs doing", 20), once("Get two prices", 30), weekly("Take one bag out", 15, 1)], stages: ["List what needs doing", "Set the budget", "Do the first room", "Do the rest"] },
  { id: "study", test: /\b(learn\w*|study|studying|course|class|skill|python|data|design|drawing|paint\w*|cook\w*)\b/i, area: "career", main: weekly("Study or practise", 30, 3), more: [once("Pick one course or book and stay with it", 30), once("Choose a small thing to make with it", 20, "Using it is what makes it stick"), weekly("Go over last week's notes", 15, 1)], stages: ["Pick the course", "Finish the first half", "Finish the course", "Use it in one project"] },
  { id: "people", test: /\b(family|friends?|parents?|mum|mom|dad|wife|husband|partner|kids?|son|daughter|people|call)\b/i, main: weekly("Call or meet someone", 30, 1), more: [once("List the people I want to see more", 10), monthly("Plan a day out together", 20)] },
];
const GENERIC: Topic = {
  id: "any",
  test: /./,
  main: weekly("Spend time on it", 30, 3),
  more: [once("Write down what “done” looks like", 15, "One or two lines are enough"), once("List what I need to find out or get", 20), once("Ask someone who has done it", 20), weekly("Look at how it's going and pick the next step", 10, 1)],
  stages: ["Write down what “done” looks like", "Get what's needed", "Do the first half", "Do the second half", "Show it or use it"],
};

const topicOf = (g: Pick<CoachGoal, "name" | "area" | "unit">): Topic => TOPICS.find((t) => t.test.test(g.name) || (g.unit && t.test.test(g.unit))) ?? TOPICS.find((t) => t.area && t.area === g.area) ?? GENERIC;

const DAY = 86400000;
const weeksOf = (g: CoachGoal, today: string) => (g.by ? Math.max(1, (Date.parse(g.by) - Date.parse(g.startOn && g.startOn > today ? g.startOn : today)) / DAY / 7) : null);

// How long and how often, so that `target` units fit in the weeks there are.
function sized(main: StepIdea, minutesAWeek: number): StepIdea {
  for (const minutes of [main.minutes, 45, 60, 90, 120]) {
    if (minutes < main.minutes) continue;
    const times = Math.ceil(minutesAWeek / minutes);
    if (times <= 6) return { ...main, minutes, times: Math.max(2, times) };
  }
  return { ...main, minutes: 120, times: 7 };
}

const hours = (mins: number) => (mins < 60 ? `${Math.round(mins / 5) * 5} min` : `${Math.round((mins / 60) * 2) / 2} h`);

// Ideas for a goal's steps, the one to do again and again first. A limit or a level needs something to do too.
export function suggestSteps(g: CoachGoal, today: string): StepIdea[] {
  const topic = topicOf(g);
  let main = topic.main;
  const weeks = weeksOf(g, today);
  if (g.kind === "habit" && g.target) {
    const text = g.name.replace(/\s*\b(every day|daily|once|twice|\d+\s*(x|times|days?)?\s*(a|per|each)\s*(week|month)|every (week|month))\b.*$/i, "").trim();
    main = { ...main, text: text || main.text, times: g.target, ...(g.per === "month" ? { per: "month" } : {}) };
    if (g.per !== "month") delete main.per;
  } else if (g.kind === "number" && g.target && weeks) {
    if (g.unit === "₹") {
      if (main.per === "month") main = { ...main, text: `Move ₹${(Math.ceil(g.target / Math.max(1, weeks / 4.345) / 100) * 100).toLocaleString("en-IN")} to savings`, why: "What it takes each month" };
    } else if (topic.perUnit) {
      const total = g.target * topic.perUnit;
      main = { ...sized(main, total / weeks), why: `About ${hours(topic.perUnit)} for each, so ${hours(total / weeks)} a week` };
    }
  }
  return [{ ...main, pick: true }, ...topic.more.filter((m) => !(g.kind === "habit" && m.times > 0 && m.text === main.text))];
}

const MOVING = /\b(walk\w*|yoga|gym|exercise|workout|run\w*|cycl\w*|swim\w*|steps)\b/i;
const HELPS: Record<string, RegExp> = {
  weight: MOVING,
  body: MOVING,
  run: MOVING,
  piano: /\b(piano|guitar|practi[sc]e|music|sing\w*)\b/i,
  reading: /\b(read\w*|listen\w*|books?)\b/i,
  calm: /\b(meditat\w*|yoga|sleep|journal|gratitude)\b/i,
  write: /\b(writ\w*|journal)\b/i,
};
// The day log habits (by label) that would help with this goal. None for a goal that is a habit or a limit itself.
export function helpfulHabits<T extends { label: string }>(g: Pick<CoachGoal, "name" | "area" | "unit" | "kind">, items: T[]): T[] {
  const helps = g.kind === "habit" || g.kind === "limit" ? undefined : HELPS[topicOf(g).id];
  return helps ? items.filter((i) => helps.test(i.label)) : [];
}

// Stages for a project, from its name.
export const suggestStages = (g: Pick<CoachGoal, "name" | "area" | "unit">): string[] => topicOf(g).stages ?? GENERIC.stages!;

// Give the stages dates, evenly from `start` to `by`; the ones already done or dated keep theirs.
export function spreadStages(stages: GoalStage[], start: string, by: string): GoalStage[] {
  const open = stages.filter((s) => !s.doneAt && !s.by);
  const from = Date.parse(start);
  const each = (Date.parse(by) - from) / Math.max(1, open.length);
  if (!(each > 0)) return stages;
  return stages.map((s) => (open.includes(s) ? { ...s, by: new Date(from + each * (open.indexOf(s) + 1)).toISOString().slice(0, 10) } : s));
}

// Questions that lead to steps when no idea fits; an answer becomes a step.
export const COACH_ASKS: { id: string; ask: string; hint: string; minutes: number; times: number }[] = [
  { id: "first", ask: "What has to happen before anything else?", hint: "Find a teacher", minutes: 30, times: 0 },
  { id: "again", ask: "What would you do every week if it was going well?", hint: "Practise with a friend", minutes: 30, times: 2 },
  { id: "block", ask: "What will get in the way, and what can you do about it now?", hint: "Pack the bag the night before", minutes: 15, times: 0 },
];

// Minutes a week that steps add up to. A step done once isn't weekly work.
export const weeklyMinutes = (work: Pick<GoalWork, "minutes" | "times" | "per">[]): number => Math.round(work.reduce((n, w) => n + (w.minutes * w.times) / (w.per === "month" ? 4.345 : 1), 0));

export const timesLabel = (w: Pick<GoalWork, "times" | "per">): string => (w.times === 0 ? "once" : `${w.times}× a ${w.per ?? "week"}`);
