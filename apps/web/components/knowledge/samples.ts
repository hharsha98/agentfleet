// Three ready-made packs with invented, neutral content (public/samples).
import type { IconName } from "@/components/landing/icons";
import type { Hue } from "@/components/landing/icons";

export type SampleFile = { filename: string; path: string };

export type SamplePack = {
  id: string;
  title: string;
  blurb: string;
  icon: IconName;
  hue: Hue;
  files: SampleFile[];
};

const file = (filename: string): SampleFile => ({ filename, path: `/samples/${filename}` });

export const SAMPLE_PACKS: SamplePack[] = [
  {
    id: "coffee",
    title: "Coffee shop handbook",
    blurb: "How to pull a shot, steam milk and close up for the night.",
    icon: "briefcase",
    hue: "amber",
    files: [file("coffee-shop-handbook-service.md"), file("coffee-shop-handbook-cleaning.md")],
  },
  {
    id: "bike",
    title: "City bike rules",
    blurb: "Where to ride, where to park, and what the fees are.",
    icon: "compass",
    hue: "green",
    files: [file("city-bike-rules-riding.md"), file("city-bike-rules-fees.md")],
  },
  {
    id: "holiday",
    title: "Team holiday policy",
    blurb: "How to ask for time off and what happens to unused days.",
    icon: "calendar",
    hue: "violet",
    files: [file("team-holiday-policy-booking.md"), file("team-holiday-policy-carry-over.md")],
  },
];

/** Which of a pack's files are not in the library yet. */
export function missingFiles(pack: SamplePack, existingNames: string[]): SampleFile[] {
  const have = new Set(existingNames.map((n) => n.toLowerCase()));
  return pack.files.filter((f) => !have.has(f.filename.toLowerCase()));
}
