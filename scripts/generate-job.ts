import { readFileSync } from "node:fs";
import { prepare } from "../src/job-spec.ts";
const load = (name: string) =>
  JSON.parse(
    readFileSync(new URL("../public/" + name, import.meta.url), "utf8"),
  );
const input = readFileSync(0, "utf8");
let result;
try {
  if (Buffer.byteLength(input) > 32000) throw Error();
  result = prepare(
    load("architect-1_0.json"),
    load("passives-1_0.json"),
    JSON.parse(input),
  );
} catch {
  result = { error: "invalid" };
}
process.stdout.write(JSON.stringify(result));
