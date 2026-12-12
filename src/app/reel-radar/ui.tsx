"use client";

// Small controls shared by the movie app's pages.

export function Segment<T extends string>({ label, options, value, onPick }: { label: string; options: [T, string][]; value: T; onPick: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex rounded-xl bg-bf-s1 p-[3px]">
      {options.map(([v, l]) => (
        <button
          key={v}
          onClick={() => onPick(v)}
          aria-pressed={value === v}
          className={`min-h-[36px] flex-1 whitespace-nowrap rounded-[9px] px-2.5 text-xs font-extrabold lg:px-3.5 lg:text-[13px] ${value === v ? "bg-gold text-bf-ontag" : "text-bf-ink/75"}`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

export const chipClass = (on: boolean) =>
  `min-h-[36px] shrink-0 whitespace-nowrap rounded-full border px-3.5 text-[13px] font-bold ${on ? "border-bf-ink bg-bf-ink text-bf-bg" : "border-bf-line text-bf-ink/85"}`;

