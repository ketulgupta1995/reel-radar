"use client";

import { useParams } from "next/navigation";
import { scaleSongById } from "@/lib/piano/pianoScales";
import { SongPlayer } from "../../songs/SongPlayer";
import { BackLink } from "@/components/AppFrame";

export default function ScalePage() {
  const { id } = useParams<{ id: string }>();
  const song = scaleSongById(id);
  if (!song) {
    return (
      <div className="mx-auto max-w-3xl space-y-3 px-4 pb-10 pt-3 lg:px-8 lg:pt-7">
        <p>That scale isn&apos;t in the list.</p>
        <BackLink href="/piano/scales">Scales</BackLink>
      </div>
    );
  }
  return <SongPlayer key={song.id} song={song} scale back={{ href: "/piano/scales", label: "Scales" }} />;
}
