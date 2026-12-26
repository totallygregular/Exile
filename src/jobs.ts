import { cloud, request } from "./api";
import type { JobSpec } from "./job-spec";
export type Job = {
  id: string;
  spec: JobSpec;
  status: "queued" | "running" | "failed" | "cancelled" | "complete";
  created_at: string;
  updated_at: string;
  attempt: number;
  failure: string | null;
  tried: number | null;
};
const table = "architect_jobs";
const fields = "id,created_at,updated_at,status,attempt,spec,failure,tried";
export function pending(job: Job) {
  return job.status === "running" || job.status === "queued";
}
export async function history(
  character_id: string,
  league: string,
): Promise<Job[]> {
  if (!cloud)
    return request("jobs?" + new URLSearchParams({ character_id, league }));
  const { data, error } = await cloud
    .from(table)
    .select(fields)
    .eq("character_id", character_id)
    .eq("league", league)
    .order("created_at", { ascending: false })
    .limit(30);
  if (error)
    throw Error("Could not read the queue. Check your connection and sign-in.");
  return data;
}
export async function enqueue(
  character_id: string,
  league: string,
  spec: JobSpec,
): Promise<string> {
  const entry = { character_id, league, spec };
  if (!cloud) return request("jobs", entry);
  const { data, error } = await cloud
    .from(table)
    .insert(entry)
    .select("id")
    .single();
  if (error)
    throw Error(
      error.code === "P0001"
        ? "Ten simulations are already waiting or running. Cancel one or wait for a result."
        : "Could not submit this brief. Check the queue before retrying.",
    );
  return data.id;
}
export async function endJob(id: string, action: "cancel" | "remove") {
  if (!cloud) return request("jobs/" + id + "/" + action, {});
  const op =
    action === "cancel"
      ? cloud
          .from(table)
          .update({ status: "cancelled" })
          .in("status", ["queued", "running"])
      : cloud
          .from(table)
          .delete()
          .in("status", ["complete", "failed", "cancelled"]);
  const { error, data } = await op.eq("id", id).select("id");
  if (error)
    throw Error("Could not change this simulation. Refresh the queue.");
  return !!data.length;
}
export async function archive(id: string): Promise<string> {
  if (!cloud) return request("jobs/" + id);
  const { data, error } = await cloud
    .from(table)
    .select("archive")
    .eq("id", id)
    .eq("status", "complete")
    .single();
  if (error) throw Error("Could not read this simulation. Refresh the queue.");
  return data.archive;
}
