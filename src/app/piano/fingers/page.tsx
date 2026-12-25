"use client";

import { FINGER_DRILL } from "@/lib/piano/pianoFingerDrill";
import { BLURBS } from "../blurbs";
import { DrillRunner } from "../DrillRunner";

export default function FingersPage() {
  return (
    <DrillRunner
      def={FINGER_DRILL}
      blurb={BLURBS.fingers}
    />
  );
}
