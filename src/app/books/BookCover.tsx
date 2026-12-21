import { tileHue } from "@/lib/bookCovers";

/** A book's cover on the shelf: the EPUB's own picture from this device, else a tile drawn from the title. */
export function BookCover({ title, src }: { title: string; src?: string }) {
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element -- a blob URL of the cover read from the file on this device
    return <img src={src} alt="" className="aspect-[2/3] w-full rounded-lg bg-bf-s2 object-cover" />;
  }
  return (
    <span
      aria-hidden
      data-tile
      data-title={title}
      className="flex aspect-[2/3] w-full items-end overflow-hidden rounded-lg p-2 text-left text-[13px] font-black leading-tight text-white/90 before:line-clamp-4 before:content-[attr(data-title)]"
      style={{ background: `hsl(${tileHue(title)} 35% 30%)` }}
    />
  );
}
