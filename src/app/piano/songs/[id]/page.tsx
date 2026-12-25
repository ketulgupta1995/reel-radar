"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { loadImportedSong, pullSongDoc } from "@/lib/piano/pianoData";
import { exerciseById } from "@/lib/piano/pianoExercises";
import { songById } from "@/lib/piano/pianoSongLibrary";
import { Song } from "@/lib/piano/pianoSongs";
import { SongPlayer } from "../SongPlayer";
import { BackLink } from "@/components/AppFrame";

export default function SongPage() {
  const { id } = useParams<{ id: string }>();
  const builtIn = songById(id) ?? exerciseById(id);
  // An imported song comes from this device's storage, read after the first render (so it matches the prerender),
  // and from the server when another device imported it and this one hasn't pulled it yet.
  const [imported, setImported] = useState<Song | undefined>();
  const [looked, setLooked] = useState(false);
  useEffect(() => {
    if (builtIn) return;
    let live = true;
    const done = () => {
      if (!live) return;
      setImported(loadImportedSong(id));
      setLooked(true);
    };
    if (loadImportedSong(id)) return done();
    void pullSongDoc(id).then(done, done);
    return () => {
      live = false;
    };
  }, [id, builtIn]);
  const song = builtIn ?? imported;
  if (!song) {
    return (
      <div className="mx-auto max-w-3xl space-y-3 px-4 pb-10 pt-3 lg:px-8 lg:pt-7">
        <p>{looked ? "That song isn't in the list." : "Loading…"}</p>
        <BackLink href="/piano/songs">Songs</BackLink>
      </div>
    );
  }
  return <SongPlayer key={song.id} song={song} />;
}
