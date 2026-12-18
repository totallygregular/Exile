import { edits, type Kind, type Entry } from "./domain";
const url = import.meta.env.VITE_SUPABASE_URL,
  key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const loopback = ["127.0.0.1", "localhost"].includes(location.hostname);
export const local = loopback && !url && !key;
export const secure = loopback || location.protocol === "https:";
export const cloud =
  secure &&
  url &&
  /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) &&
  key?.startsWith("sb_publishable_")
    ? (await import("@supabase/supabase-js")).createClient(url, key, {
        auth: { persistSession: false, detectSessionInUrl: false },
      })
    : null;
export interface State {
  events: Entry[];
  demo?: boolean;
  conflicts?: Entry[];
  status: {
    watcher: string;
    cloud: string;
    checked?: string;
    lastImport?: string;
    pending?: number;
    synced?: string;
    conflicts?: number;
  };
}
export async function request(path: string, body?: unknown) {
  if (!local) throw Error("Only available on the local companion");
  const r = await fetch("/api/" + path, {
    method: body ? "POST" : "GET",
    headers: { "X-Exile": "1", "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  if (!r.ok)
    throw Error((await r.json()).detail || "Could not load the account.");
  return r.json();
}
export async function load(
  previous?: State & { cursor?: number; marker?: string },
): Promise<State & { cursor?: number; marker?: string }> {
  if (!cloud) {
    const next = await request(
      "account" +
        (previous?.marker
          ? "?known=" + encodeURIComponent(previous.marker)
          : ""),
    );
    return next.events ? next : { ...previous, ...next };
  }
  const owner = await cloud.from("exile_owner").select("user_id").single();
  if (!owner.data) throw Error("Owner access required.");
  const events: Entry[] = [];
  let cursor = previous?.cursor || 0;
  for (;;) {
    const { data, error } = await cloud
      .from("events")
      .select("*")
      .gt("seq", cursor)
      .order("seq")
      .limit(40);
    if (error) throw Error("Could not fetch history. Check the network.");
    if (!data.length) break;
    events.push(...data);
    cursor = data.at(-1)!.seq;
  }
  return {
    events: events.length
      ? [...(previous?.events || []), ...events]
      : previous?.events || [],
    cursor,
    status: {
      watcher: "Cloud account",
      cloud: "Connected",
      synced: new Date().toISOString(),
    },
  };
}
export async function write(
  kind: Kind,
  subject: string,
  payload: unknown,
  expected: number,
) {
  const parsed = edits[kind].safeParse(payload);
  if (!parsed.success)
    throw Error(
      "Check required fields, amounts and trade links. " +
        parsed.error.issues[0].message,
    );
  const data = parsed.data;
  if (!subject && kind === "currency" && "name" in data)
    subject = JSON.stringify([data.league, data.name]);
  if (!cloud) return request("save", { kind, subject, data, expected });
  const { error } = await cloud.from("events").insert({
    kind,
    subject: subject || crypto.randomUUID(),
    data,
    version: expected + 1,
    at: new Date().toISOString(),
    id: crypto.randomUUID(),
    source: "web",
  });
  if (error)
    throw Error(
      error.code === "23505"
        ? "Revision changed. Refresh before editing."
        : "Could not save. Check the connection and owner access.",
    );
}
