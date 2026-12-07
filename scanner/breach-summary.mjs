// Private owner tool. Only aggregate counts go to stdout, including when redirected to a file.
import {pathToFileURL} from "node:url";
import {target} from "./worker.js";

export async function breachSummary(domain, key, request = fetch) {
  if (!domain || target(domain) !== domain) throw new Error("Provide a verified domain name, for example example.com.");
  if (!key) throw new Error("Set HIBP_API_KEY in your environment.");
  const headers = {"hibp-api-key": key, "user-agent": "GhostOp-Owner-Breach-Review/1.0", accept: "application/json"};
  const response = await request("https://haveibeenpwned.com/api/v3/breacheddomain/" + encodeURIComponent(domain), {
    headers, redirect: "error", signal: AbortSignal.timeout(15000)
  });
  if (response.status !== 404 && !response.ok) throw new Error("Have I Been Pwned returned HTTP " + response.status + ". Check domain verification, subscription coverage, and retry limits.");
  const matches = response.status === 404 ? {} : await response.json();
  if (!matches || Array.isArray(matches) || typeof matches !== "object") throw new Error("Unexpected breach provider response.");
  const lists = Object.values(matches);
  if (!lists.every(list => Array.isArray(list) && list.every(name => typeof name === "string"))) throw new Error("Unexpected breach provider response.");
  return {type: "ghostop-breach-summary-v1", domain, checkedAt: new Date().toISOString(),
    affectedAddresses: lists.length, breachCount: new Set(lists.flat()).size, source: "https://haveibeenpwned.com/"};
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log(JSON.stringify(await breachSummary(process.argv[2], process.env.HIBP_API_KEY), null, 2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
