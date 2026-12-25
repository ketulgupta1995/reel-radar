"use client";

import { EAR_DRILL } from "@/lib/piano/pianoEarDrill";
import { BLURBS } from "../blurbs";
import { DrillRunner } from "../DrillRunner";

export default function EarPage() {
  return (
    <DrillRunner
      def={EAR_DRILL}
      blurb={BLURBS.ear}
    />
  );
}
