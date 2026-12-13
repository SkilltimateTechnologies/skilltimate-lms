import { randomUUID } from "node:crypto";
import { crc32 } from "node:zlib";
import { fromBufferPromise } from "yauzl";
import { and, eq, asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { AuthError } from "@/lib/session";
import { maxProjectBytes } from "@/lib/project";
import {
  checkStaff,
  check,
  getCourse,
  record,
  text,
  type Staff,
} from "./curriculum";
import { requireAccess } from "./courses";
const p = schema.courseProjects;
export type Project = Omit<typeof p.$inferSelect, "archive">;
export async function listProjects(
  user: Staff,
  courseId: string,
): Promise<Project[]> {
  await requireAccess(user, courseId);
  return db
    .select({
      id: p.id,
      courseId: p.courseId,
      title: p.title,
      instructions: p.instructions,
      fileName: p.fileName,
      size: p.size,
      createdAt: p.createdAt,
    })
    .from(p)
    .where(eq(p.courseId, courseId))
    .orderBy(asc(p.createdAt), asc(p.id));
}
function found<T>(row: T | undefined): asserts row is T {
  if (!row) throw new AuthError("Project not found.", 404);
}
export async function downloadProject(user: Staff, id: string) {
  const [ref] = await db
    .select({ courseId: p.courseId })
    .from(p)
    .where(eq(p.id, id));
  found(ref);
  await requireAccess(user, ref.courseId);
  const [file] = await db
    .select({ fileName: p.fileName, archive: p.archive })
    .from(p)
    .where(and(eq(p.id, id), eq(p.courseId, ref.courseId)));
  found(file);
  return file;
}
// Inspect bounded streams without writing or executing any archive member.
async function validateZip(archive: Buffer) {
  try {
    check(
      archive.length > 4 && archive.readUInt32LE(0) === 0x04034b50,
      "Upload a valid source ZIP.",
    );
    const zip = await fromBufferPromise(archive, { strictFileNames: true });
    try {
      check(zip.entryCount <= 500, "Use at most 500 files and folders.");
      let files = 0,
        expanded = 0;
      for await (const entry of zip.eachEntry()) {
        const name = entry.fileName;
        check(
          !entry.isEncrypted() && [0, 8].includes(entry.compressionMethod),
          "Use a standard unencrypted ZIP.",
        );
        check(
          !/[\x00-\x1f:\\]/.test(name) &&
            !name
              .split("/")
              .some(
                (part) => part === ".." || part === "." || /[ .]$/.test(part),
              ) &&
            ((entry.externalFileAttributes >>> 16) & 0xf000) !== 0xa000,
          "Remove unsafe paths or symbolic links.",
        );
        if (name.endsWith("/")) continue;
        check(
          !/\.(exe|dll|com|scr|msi|lnk|bat|cmd|vbs|ps1|iso|zip|rar|7z|jar|apk|hta|url)$/i.test(
            name,
          ) && !/(^|\/)(\.env|\.git|node_modules)(\/|$)/i.test(name),
          "Upload source only. Remove executables, nested archives, dependencies and secret files.",
        );
        expanded += entry.uncompressedSize;
        check(
          expanded <= 16 * 1024 * 1024,
          "Keep the extracted files under 16 MB.",
        );
        const stream = await zip.openReadStreamPromise(entry);
        let hash = 0;
        for await (const chunk of stream) hash = crc32(chunk, hash);
        check(hash === entry.crc32, "Damaged ZIP file.");
        files++;
      }
      check(files && expanded, "Add source files to the ZIP.");
    } finally {
      zip.close();
    }
  } catch (error) {
    if (error instanceof AuthError) throw error;
    throw new AuthError("Invalid ZIP. Check the file and its paths.", 422);
  }
}
function scope(input: Record<string, unknown>) {
  check(input && typeof input === "object", "Missing project.");
  return text(input.courseId, "a course ID");
}
export async function saveProject(user: Staff, input: Record<string, unknown>) {
  checkStaff(user);
  const courseId = scope(input);
  const edit = input.id !== undefined;
  const id = edit ? text(input.id, "a project ID") : randomUUID();
  const title = text(input.title, "a project title", 140);
  const instructions = text(
    input.instructions,
    "setup and run instructions",
    6000,
  );
  let file: { archive: Buffer; fileName: string; size: number } | undefined;
  if (!edit || input.archive !== undefined || input.fileName !== undefined) {
    const fileName = text(input.fileName, "a ZIP filename", 150);
    check(
      /^[\p{L}\p{N} _().-]+\.zip$/iu.test(fileName),
      "Choose a .zip file with a simple filename.",
    );
    check(
      typeof input.archive === "string" &&
        input.archive.length <= 4 * Math.ceil(maxProjectBytes / 3),
      "Choose a source ZIP up to 2 MB.",
    );
    const archive = Buffer.from(input.archive, "base64");
    check(
      archive.length <= maxProjectBytes &&
        archive.toString("base64") === input.archive,
      "Invalid ZIP upload.",
    );
    await validateZip(archive);
    file = { archive, fileName, size: archive.length };
  }
  return db.transaction(async (tx) => {
    await getCourse(tx, courseId);
    if (edit) {
      const [updated] = await tx
        .update(p)
        .set({ title, instructions, ...file })
        .where(and(eq(p.id, id), eq(p.courseId, courseId)))
        .returning({ id: p.id });
      found(updated);
    } else {
      check(file, "Choose a ZIP file.");
      await tx.insert(p).values({ id, courseId, title, instructions, ...file });
    }
    await record(tx, user, edit ? "update" : "create", "project", id, courseId);
    return { id };
  });
}
export async function deleteProject(
  user: Staff,
  input: Record<string, unknown>,
) {
  checkStaff(user);
  const courseId = scope(input);
  const id = text(input.id, "a project ID");
  return db.transaction(async (tx) => {
    const [removed] = await tx
      .delete(p)
      .where(and(eq(p.id, id), eq(p.courseId, courseId)))
      .returning({ id: p.id });
    found(removed);
    await record(tx, user, "delete", "project", id, courseId);
    return { id };
  });
}
