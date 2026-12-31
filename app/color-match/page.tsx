import type { Metadata } from "next";
import { ColorMatcher } from "./ColorMatcher";

export const metadata: Metadata = { title: "Color Match", description: "Photograph your paints and match colors from cards and images." };

export default function ColorMatchPage() {
  return <ColorMatcher />;
}
