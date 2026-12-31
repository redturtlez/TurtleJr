import { fromHex, toHex } from "@/lib/color-match/color";
import type { Paint } from "@/lib/color-match/shelf";
import { prisma } from "@/lib/database";

/** Database columns for a paint. The caller supplies the signed-in user's id. */
export function paintColumns(userId: string, paint: Omit<Paint, "id">) {
  return { userId, name: paint.name, color: toHex(paint.rgb), rawColor: toHex(paint.raw), whiteColor: toHex(paint.white) };
}

export async function getShelf(userId: string): Promise<Paint[]> {
  const rows = await prisma.paintSwatch.findMany({ where: { userId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    rgb: fromHex(row.color),
    raw: fromHex(row.rawColor),
    white: fromHex(row.whiteColor),
  }));
}
