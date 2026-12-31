"use server";

import { auth } from "@clerk/nextjs/server";
import { z } from "zod";
import { mergeBackup } from "@/lib/color-match/backup";
import { MAX_PAINTS, paintInputSchema, paintPatchSchema, paintSchema, type Paint } from "@/lib/color-match/shelf";
import { prisma } from "@/lib/database";
import { getShelf, paintColumns, toKind } from "./paintData";

/** Errors come back as values, because production hides the message of a thrown one. */
export type ShelfResult = { ok: true; shelf: Paint[] } | { ok: false; message: string };

const idSchema = z.string().min(1).max(64);
const FULL = `A shelf holds up to ${MAX_PAINTS} paints. Remove some first.`;
const failed = (message: string): ShelfResult => ({ ok: false, message });

/** Every change is scoped to the signed-in user and answers with their fresh shelf. */
async function asUser(change: (userId: string) => Promise<string | void>): Promise<ShelfResult> {
  const { userId } = await auth();
  if (!userId) return failed("Sign in again to save changes.");
  try {
    const problem = await change(userId);
    return problem ? failed(problem) : { ok: true, shelf: await getShelf(userId) };
  } catch (error) {
    console.error("Color Match save failed", error instanceof Error ? error.name : "unknown error");
    return failed("Could not save. Check your connection and try again.");
  }
}

export async function addPaintAction(input: unknown): Promise<ShelfResult> {
  return asUser(async (userId) => {
    const parsed = paintInputSchema.safeParse(input);
    if (!parsed.success) return "That paint could not be saved. Check its name.";
    if ((await prisma.paintSwatch.count({ where: { userId } })) >= MAX_PAINTS) return FULL;
    await prisma.paintSwatch.create({ data: paintColumns(userId, parsed.data) });
  });
}

export async function updatePaintAction(id: unknown, patch: unknown): Promise<ShelfResult> {
  return asUser(async (userId) => {
    const paintId = idSchema.safeParse(id);
    const changes = paintPatchSchema.safeParse(patch);
    if (!paintId.success || !changes.success) return "That change is not valid.";
    const { kind, ...rest } = changes.data;
    await prisma.paintSwatch.updateMany({ where: { id: paintId.data, userId }, data: { ...rest, ...(kind ? { kind: toKind(kind) } : {}) } });
  });
}

export async function removePaintAction(id: unknown): Promise<ShelfResult> {
  return asUser(async (userId) => {
    const paintId = idSchema.safeParse(id);
    if (!paintId.success) return "That paint was not found.";
    await prisma.paintSwatch.deleteMany({ where: { id: paintId.data, userId } });
  });
}

/** Adds paints from a backup file or an older browser-only shelf, skipping ones already saved. */
export async function restorePaintsAction(paints: unknown): Promise<ShelfResult> {
  return asUser(async (userId) => {
    const parsed = z.array(paintSchema).max(MAX_PAINTS).safeParse(paints);
    if (!parsed.success) return "Those paints could not be read.";
    const current = await getShelf(userId);
    const merged = mergeBackup(current, parsed.data);
    if (!merged) return FULL;
    const additions = merged.shelf.slice(current.length);
    if (!additions.length) return;
    // Spaced creation times keep the backup's order.
    const now = Date.now();
    await prisma.paintSwatch.createMany({ data: additions.map((paint, index) => ({ ...paintColumns(userId, paint), createdAt: new Date(now + index) })) });
  });
}
