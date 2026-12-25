import { DiscoverOptions, discover, genreList } from "@/lib/reel-radar/tmdb";
import { MediaType, Title } from "@/types/title";
import { LIST_MAX_AGE, cachedJson } from "@/lib/http";

export const maxDuration = 10;

export async function GET(request: Request) {
  try {
    const p = new URL(request.url).searchParams;
    const type = (p.get("type") as MediaType | "all") || "all";
    const page = Number(p.get("page") || 1);
    const genre = Number(p.get("genre")) || undefined;
    const region = p.get("region") || "all";
    // Find's feeds: popular (default), new releases (newest already out), top rated.
    const sort = p.get("sort");
    const today = new Date().toISOString().slice(0, 10);
    const sorted = (t: MediaType): DiscoverOptions =>
      sort === "new"
        ? { sortBy: t === "movie" ? "primary_release_date.desc" : "first_air_date.desc", maxDate: today }
        : sort === "top"
        ? { sortBy: "vote_average.desc" }
        : {};
    const minVotes = (t: MediaType, indian: boolean) =>
      sort === "top" ? (indian ? (t === "tv" ? 20 : 50) : 300) : indian ? (t === "tv" ? 2 : 5) : undefined;

    const types: MediaType[] = type === "all" ? ["movie", "tv"] : [type];
    let results: Title[] = [];

    const indianOptions = (t: MediaType): DiscoverOptions => ({
      ...sorted(t),
      originCountry: "IN",
      minVotes: minVotes(t, true), // Indian TV shows have far fewer TMDB votes
    });
    const globalOptions = (t: MediaType): DiscoverOptions => ({ ...sorted(t), minVotes: minVotes(t, false) });

    if (region === "in") {
      results = (
        await Promise.all(
          types.map((t) => discover(t, page, genre, indianOptions(t)))
        )
      ).flat();
    } else if (region === "global") {
      results = (
        await Promise.all(types.map((t) => discover(t, page, genre, globalOptions(t))))
      ).flat();
    } else {
      // Blended feed: alternate global and Indian titles
      const [globalTitles, indianTitles] = await Promise.all([
        Promise.all(types.map((t) => discover(t, page, genre, globalOptions(t)))).then((res) => res.flat()),
        Promise.all(
          types.map((t) => discover(t, page, genre, indianOptions(t)))
        ).then((res) => res.flat()),
      ]);

      const maxLen = Math.max(globalTitles.length, indianTitles.length);
      for (let i = 0; i < maxLen; i++) {
        if (globalTitles[i]) results.push(globalTitles[i]);
        if (indianTitles[i]) results.push(indianTitles[i]);
      }
    }

    return cachedJson(
      { results, genres: { movie: genreList("movie"), tv: genreList("tv") } },
      LIST_MAX_AGE
    );
  } catch (e) {
    return Response.json(
      { error: e instanceof Error ? e.message : "Unable to load titles" },
      { status: 500 }
    );
  }
}