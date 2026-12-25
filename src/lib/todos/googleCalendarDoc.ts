import { deleteDoc, readDoc, writeDoc } from "@/lib/docStore";
import { GOOGLE_DOC, type GoogleDoc } from "@/lib/todos/googleCalendar";

// The google-calendar doc (server only): encrypted by docStore like the Money docs, read and written only
// by the /api/calendar routes, never /api/sync. Read fresh on each request so a sign-in finished through
// one server instance is seen at once by the others.

export async function readGoogleDoc(): Promise<GoogleDoc | null> {
  const doc = await readDoc(GOOGLE_DOC);
  const data = doc && "data" in doc ? (doc.data as Partial<GoogleDoc>) : null;
  if (!data || typeof data.clientId !== "string" || typeof data.clientSecret !== "string") return null;
  return {
    clientId: data.clientId,
    clientSecret: data.clientSecret,
    ...(typeof data.refreshToken === "string" ? { refreshToken: data.refreshToken } : {}),
    ...(Array.isArray(data.calendars) ? { calendars: data.calendars.filter((c): c is string => typeof c === "string") } : {}),
    ...(data.tags && typeof data.tags === "object" ? { tags: Object.fromEntries(Object.entries(data.tags).filter(([, t]) => typeof t === "string" && t)) } : {}),
  };
}

export const writeGoogleDoc = (doc: GoogleDoc) => writeDoc(GOOGLE_DOC, doc);
export const deleteGoogleDoc = () => deleteDoc(GOOGLE_DOC);
