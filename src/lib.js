import { isNative, nativeRequest, exportNative } from "./platform.js";
let sessionEpoch = 0;
export const invalidateSessionRequests = () => {
  sessionEpoch++;
};
export async function api(path, options = {}) {
  const epoch = sessionEpoch;
  const value = await request(path, options);
  if (epoch !== sessionEpoch)
    throw Error("Session changed; the old response was discarded.");
  return value;
}
async function request(path, options = {}) {
  if (isNative) return nativeRequest(path, options);
  const res = await fetch("/api" + path, {
    ...options,
    headers: { "Content-Type": "application/json", ...options.headers },
  });
  const data = await res.json().catch(() => ({ error: "Service unavailable" }));
  if (!res.ok)
    throw Object.assign(new Error(data.error || "Request failed"), {
      fields: data.fields || {},
    });
  return data;
}
export const post = (path, body) =>
  api(path, { method: "POST", body: JSON.stringify(body) });
export { gridCenter, maidenhead } from "../shared/grid.js";
export const timeAt = (date, zone = "UTC") =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
export function adif(rows) {
  const tag = (name, value) => `<${name}:${String(value).length}>${value}`;
  return (
    "AROAC ADIF export\n<ADIF_VER:5>3.1.4<EOH>\n" +
    rows
      .map((r) => {
        const d = new Date(r.created).toISOString();
        return (
          tag("CALL", r.callsign) +
          tag("QSO_DATE", d.slice(0, 10).replaceAll("-", "")) +
          tag("TIME_ON", d.slice(11, 19).replaceAll(":", "")) +
          tag("FREQ", r.frequency) +
          tag("MODE", r.mode) +
          (r.snapshot?.contact?.["Report sent"]
            ? tag("RST_SENT", r.snapshot.contact["Report sent"])
            : "") +
          (r.snapshot?.contact?.["Report received"]
            ? tag("RST_RCVD", r.snapshot.contact["Report received"])
            : "") +
          (r.snapshot?.contact?.["Power (W)"]
            ? tag("TX_PWR", r.snapshot.contact["Power (W)"])
            : "") +
          (r.snapshot?.station?.Grid
            ? tag("MY_GRIDSQUARE", r.snapshot.station.Grid)
            : "") +
          (r.snapshot?.remote?.Grid
            ? tag("GRIDSQUARE", r.snapshot.remote.Grid)
            : "") +
          "<EOR>"
        );
      })
      .join("\n")
  );
}
export async function download(name, text) {
  if (isNative) return exportNative(name, text);
  const url = URL.createObjectURL(
    new Blob([text], { type: "text/plain;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
