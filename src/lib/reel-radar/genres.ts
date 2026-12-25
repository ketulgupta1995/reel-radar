// TMDB genre names for movies and series (pure; ids are shared where the names match).
export const GENRE_NAMES: Record<number, string> = {
  28: "Action",
  12: "Adventure",
  16: "Animation",
  35: "Comedy",
  80: "Crime",
  99: "Documentary",
  18: "Drama",
  10751: "Family",
  14: "Fantasy",
  36: "History",
  27: "Horror",
  10402: "Music",
  9648: "Mystery",
  10749: "Romance",
  878: "Science Fiction",
  10770: "TV Movie",
  53: "Thriller",
  10752: "War",
  37: "Western",
  10759: "Action & Adventure",
  10762: "Kids",
  10763: "News",
  10764: "Reality",
  10765: "Sci-Fi & Fantasy",
  10766: "Soap",
  10767: "Talk",
  10768: "War & Politics",
};

export const genreName = (id: number): string | undefined => GENRE_NAMES[id];

// Names for the original languages Reel Radar sees most.
export const LANGUAGE_NAMES: Record<string, string> = {
  en: "English", hi: "Hindi", ta: "Tamil", te: "Telugu", ml: "Malayalam", kn: "Kannada", bn: "Bengali", mr: "Marathi",
  pa: "Punjabi", gu: "Gujarati", ko: "Korean", ja: "Japanese", fr: "French", es: "Spanish", de: "German", it: "Italian", zh: "Chinese",
};

export const languageName = (code?: string): string => (code ? LANGUAGE_NAMES[code] ?? code.toUpperCase() : "");
