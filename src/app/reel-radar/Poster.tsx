import { poster, posterSrcSet } from "@/lib/reel-radar/tmdb";
import { Title } from "@/types/title";

// A title's poster, or its name on a tinted block when TMDB has none.
const TINTS = ["#4a2a18", "#1d3040", "#352040", "#20362a", "#402a2a", "#2a2a36", "#3a3018", "#18303a", "#3a1d2a"];

export function Poster({ t, sizes = "160px", className = "" }: { t: Pick<Title, "id" | "title" | "posterPath">; sizes?: string; className?: string }) {
  return (
    <div className={`relative overflow-hidden bg-bf-s2 ${className}`} style={t.posterPath ? undefined : { background: TINTS[t.id % TINTS.length] }}>
      {t.posterPath ? (
        <img src={poster(t.posterPath, "w342")!} srcSet={posterSrcSet(t.posterPath)} sizes={sizes} alt="" loading="lazy" className="h-full w-full object-cover" />
      ) : (
        <span className="absolute inset-x-2 bottom-2 text-[13px] font-black uppercase leading-tight [font-stretch:75%]">{t.title}</span>
      )}
    </div>
  );
}
