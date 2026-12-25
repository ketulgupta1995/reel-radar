// What each suggestion says. Kinds of products only: never a company, a fund or a share.
import type { About, Tip, TipId } from "@/lib/money/moneyTips";
import type { MoneyIconName } from "../MoneyIcon";
import type { CategoryId } from "@/lib/money/money";
import { listed, rs, short, worded } from "../format";

export const TIP_ICON: Record<TipId, { icon: MoneyIconName | CategoryId; tone: string }> = {
  about: { icon: "family", tone: "text-gold" },
  health: { icon: "health", tone: "text-bf-late" },
  term: { icon: "shield", tone: "text-gold" },
  safety: { icon: "wallet", tone: "text-emerald-300" },
  banks: { icon: "bank", tone: "text-sky-300" },
  invest: { icon: "grow", tone: "text-emerald-300" },
};

const NUMBER = ["no one", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const number = (n: number) => NUMBER[n] ?? String(n);
const capital = (s: string) => s.replace(/^./, (c) => c.toUpperCase());

export type Said = { title: string; sub: string; why: string; steps: { title: string; sub: string }[]; done: string };

const healthSteps = (a: About): Said["steps"] => [
  { title: `One policy for you${a.spouse || a.children ? ` and ${listed([a.spouse && "your husband or wife", a.children && (a.children === 1 ? "your child" : "your children")].filter((x): x is string => !!x))}` : ""}`, sub: "Compare ₹10 lakh and ₹25 lakh of cover." },
  ...(a.parents ? [{ title: `A separate one for your parent${a.parents === 1 ? "" : "s"}`, sub: `So ${a.parents === 1 ? "their age doesn’t" : "their ages don’t"} raise your price. Look at a plan for seniors from 60.` }] : []),
  ...(a.siblings ? [{ title: "Ask about brothers and sisters", sub: "Some policies cover them, many don’t. If not, each can have a small one of their own." }] : []),
  { title: "Tell them about any illness", sub: "If you hide it, they can refuse to pay." },
];

export function sayTip(t: Tip): Said {
  switch (t.id) {
    case "about":
      return { title: "Answer a few quick questions", sub: "So the suggestions fit your family", why: "", steps: [], done: "" };
    case "health":
      return {
        title: "Get health insurance",
        sub: t.people === 1 ? "You have no cover" : `No cover for a family of ${number(t.people)}`,
        why: `You told the app ${t.people === 1 ? "you have no health cover" : "nobody in the family has health cover"}. A long hospital stay can cost several lakhs, and today it would come out of your savings. Cover from work ends when the job does.`,
        steps: healthSteps(t.about),
        done: t.people === 1 ? "Done, I’m covered" : "Done, we’re covered",
      };
    case "term":
      return {
        title: "Get term insurance",
        sub: `${capital(number(t.people))} ${t.people === 1 ? "person depends" : "people depend"} on your pay`,
        why: `If something happened to you, your pay would stop but the home’s costs wouldn’t. Term insurance pays your family one large amount. It’s the cheapest kind of life cover, and it costs less the younger you start.`,
        steps: [
          { title: `Look at ${worded(t.low)} to ${worded(t.high)} of cover`, sub: "That’s 10 to 15 years of your pay." },
          { title: "Cover until about 60 or 65", sub: "By then your savings should do this job." },
          { title: "Pick plain term cover", sub: "Not one that returns your money or mixes in investing. Those cost far more for the same cover." },
          { title: "Answer every health question truthfully", sub: "And tell your family where the policy is." },
        ],
        done: "Done, I have it",
      };
    case "safety":
      return {
        title: "Build a safety fund",
        sub: `${t.months < 1 ? "Less than a month" : `About ${Math.floor(t.months)} month${Math.floor(t.months) === 1 ? "" : "s"}`} of spending is in the bank`,
        why: "If your pay stopped, this is the money you’d live on. Six months of spending in the bank or in FDs lets you wait for the right job, and keeps you from selling anything at a bad time.",
        steps: [
          { title: `Aim for ${rs(t.need)}`, sub: "Six months of what you plan to spend." },
          { title: "Fill it before anything else", sub: "Each month’s saving goes here first." },
          { title: "Keep it easy to reach", sub: "A savings account, a sweep-in FD, or an FD you can break." },
        ],
        done: "Done, it’s there",
      };
    case "banks":
      return {
        title: "Spread your deposits",
        sub: `${short(t.over)} is over one bank’s ₹5 L cover`,
        why: `If a bank fails, a government scheme pays back up to ₹5 lakh for each person at each bank, savings and FDs together. ${t.bank} holds ${short(t.over)} more than that. Large banks rarely fail, so this is a safety step, not an alarm.`,
        steps: [
          { title: "Move part of it to other banks", sub: "Up to ₹5 lakh in each, interest included, is fully covered." },
          { title: "Do it as FDs end", sub: "Breaking one early usually costs some interest." },
          { title: "Joint accounts count on their own", sub: "One with your husband, wife or parent has its own ₹5 lakh." },
          { title: "Don’t spread it too thin", sub: "Keep to banks you can manage. A big, well-known bank is a fair place for the rest." },
        ],
        done: "Done, or I’m fine with it",
      };
    case "invest":
      return {
        title: "Let a small part grow more",
        sub: `${Math.round(t.share * 100)}% of everything is in deposits`,
        why: "Deposits are safe, but after tax they often only keep up with rising prices. A small part in something that grows faster can help over many years. It can also fall in value, so only money you won’t need for at least five to seven years.",
        steps: [
          { title: "Start small and steady", sub: "The same amount each month, about a tenth of what you save." },
          { title: "Choose a calm mix", sub: "Funds that hold both shares and bonds move less than shares alone." },
          { title: "Decide now not to sell in a fall", sub: "If a drop of a fifth would make you sell, put in less." },
          { title: "Check the yearly cost", sub: "Lower is better. A “direct” plan has no seller’s fee inside." },
        ],
        done: "Done, I’ve started",
      };
  }
}
