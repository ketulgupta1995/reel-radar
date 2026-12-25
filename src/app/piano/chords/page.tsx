"use client";

import { CHORD_DRILL } from "@/lib/piano/pianoChordDrill";
import { BLURBS } from "../blurbs";
import { DrillRunner } from "../DrillRunner";

export default function ChordsPage() {
  return (
    <DrillRunner
      def={CHORD_DRILL}
      blurb={BLURBS.chords}
    />
  );
}
