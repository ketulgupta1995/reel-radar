import { tileHue } from "@/lib/books/bookCovers";

/** A book's cover on the shelf: the EPUB's own picture from this device, else a tile drawn from the title. `small` is for a cover about 50 px wide. */
export function BookCover({ title, src, small }: { title: string; src?: string; small?: boolean }) {
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element -- a blob URL of the cover read from the file on this device
    return <img src={src} alt="" className="aspect-[2/3] w-full rounded-lg bg-bf-s2 object-cover" />;
  }
  return (
    <span
      aria-hidden
      data-tile
      data-title={title}
      className={`flex aspect-[2/3] w-full items-end overflow-hidden rounded-lg text-left font-black leading-tight text-white/90 before:min-w-0 before:break-words before:content-[attr(data-title)] ${small ? "p-1 text-[8px] before:line-clamp-5" : "p-2 text-[13px] before:line-clamp-4"}`}
      style={{ background: `hsl(${tileHue(title)} 35% 30%)` }}
    />
  );
}
