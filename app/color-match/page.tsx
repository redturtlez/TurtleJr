import { auth } from "@clerk/nextjs/server";
import { Prisma } from "@prisma/client";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { Paint } from "@/lib/color-match/shelf";
import { ColorMatcher } from "./ColorMatcher";
import { getShelf } from "./paintData";

export const metadata: Metadata = { title: "Color Match", description: "Photograph your paints and match colors from cards and images." };

export default async function ColorMatchPage() {
  const { userId } = await auth();
  if (!userId) redirect("/");

  let shelf: Paint[] | null = null;
  let problem = "";
  try {
    shelf = await getShelf(userId);
  } catch (error) {
    // P2021: the table does not exist yet.
    if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2021")) throw error;
    problem = "The paint table is not in the database yet. Run the Color Match migration, then reload.";
  }

  return <ColorMatcher userId={userId} initialShelf={shelf} problem={problem} />;
}
