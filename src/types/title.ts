export type MediaType = "movie" | "tv";

export type PersonInfo = {
  id: number;
  name: string;
};

// The owner's own reaction to a watched title. None counts as a mild like.
export type Reaction = "love" | "like" | "dislike";

export type Title = {
  id: number;
  mediaType: MediaType;
  title: string;
  year: number | null;
  posterPath: string | null;
  overview: string;
  genres: number[];
  genreNames?: string[];
  rating: number;
  popularity: number;
  voteCount?: number;
  cast?: PersonInfo[];
  creators?: PersonInfo[];
  keywords?: string[];
  numberOfSeasons?: number;
  watchedSeasons?: number[];
  originalLanguage?: string;
  originCountry?: string[];
  trailerYoutubeId?: string;
  why?: string;
  similarityScore?: number;
  // Added by the 2026-12 revamp; all optional, so older saved titles still read.
  reaction?: Reaction;
  watchedAt?: string; // YYYY-MM-DD; missing = "earlier"
  addedAt?: string; // YYYY-MM-DD, when it went on the watchlist
  runtime?: number; // minutes (a series: one episode); 0 = TMDB has none
  episodes?: number; // a series' episode count
  enrichedAt?: string; // YYYY-MM-DD the TMDB details were last copied in
  match?: number; // 0-100, one picks run only (not stored)
};

export const keyOf = (t: Pick<Title, "id" | "mediaType">) => `${t.mediaType}:${t.id}`;
