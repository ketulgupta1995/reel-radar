import type { CategoryId } from "@/lib/money/money";
import type { MoneyIconName } from "./MoneyIcon";

// What colour each thing has on every screen: its round icon, its piece of a ring and its bar.
export const PAINT = {
  green: { bg: "bg-mn-green", ink: "text-mn-green" },
  orange: { bg: "bg-mn-orange", ink: "text-mn-orange" },
  violet: { bg: "bg-mn-violet", ink: "text-mn-violet" },
  blue: { bg: "bg-mn-blue", ink: "text-mn-blue" },
  cyan: { bg: "bg-mn-cyan", ink: "text-mn-cyan" },
  pink: { bg: "bg-mn-pink", ink: "text-mn-pink" },
  lime: { bg: "bg-mn-lime", ink: "text-mn-lime" },
  teal: { bg: "bg-mn-teal", ink: "text-mn-teal" },
  plum: { bg: "bg-mn-plum", ink: "text-mn-plum" },
  sand: { bg: "bg-mn-sand", ink: "text-mn-sand" },
  grey: { bg: "bg-mn-grey", ink: "text-mn-grey" },
  ash: { bg: "bg-mn-ash", ink: "text-mn-ash" },
  mint: { bg: "bg-emerald-300", ink: "text-emerald-300" },
  gold: { bg: "bg-gold", ink: "text-gold" },
} as const;
export type Paint = keyof typeof PAINT;

const BY_ICON: Partial<Record<MoneyIconName | CategoryId, Paint>> = {
  groceries: "green", food: "orange", shopping: "violet", bills: "blue", transport: "cyan", health: "pink", entertainment: "lime", family: "teal", personal: "plum", education: "sand",
  bank: "blue", house: "blue", grow: "violet", shield: "violet", wallet: "violet", lock: "orange", calendar: "orange", me: "pink", cash: "mint", target: "mint", check: "mint", import: "gold", alert: "orange",
};
export const paintOf = (icon: MoneyIconName | CategoryId): Paint => BY_ICON[icon] ?? "grey";
