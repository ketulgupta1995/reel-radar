"use client";

import { NOTE_DRILL } from "@/lib/piano/pianoNoteDrill";
import { BLURBS } from "../blurbs";
import { DrillRunner } from "../DrillRunner";

export default function NotesPage() {
  return (
    <DrillRunner
      def={NOTE_DRILL}
      blurb={BLURBS.notes}
    />
  );
}
