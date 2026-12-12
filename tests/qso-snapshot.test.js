import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server/app.js";
import { captureQso } from "../server/qsoSnapshot.js";

const contact = {
  callsign: "W1AW",
  frequency: 14.074,
  mode: "FT8",
  created: "2024-06-22T23:59:00.000Z",
  enrich: true,
  received: "-12",
};

test("save a scoped QSO with exact UTC hour, independent weather and portable backup", async (t) => {
  const requests = [];
  const { app, db } = createApp({
    dbPath: ":memory:",
    sourceFetcher: async (url) => {
      requests.push(url);
      if (url.hostname === "api.hamdb.org")
        return Response.json({
          hamdb: {
            callsign: {
              call: "W1AW",
              name: "Test Club",
              grid: "FN31pr",
              addr1: "not stored",
            },
          },
        });
      const temp = url.searchParams.get("longitude") < -75 ? 10 : 18;
      return Response.json({
        hourly: {
          time: ["2024-06-22T22:00", "2024-06-22T23:00"],
          temperature_2m: [99, temp],
        },
        hourly_units: { temperature_2m: "°C" },
      });
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  t.after(() => {
    server.close();
    db.close();
  });
  let cookie = "";
  async function request(path, data, method = data ? "POST" : "GET") {
    const res = await fetch(
      `http://127.0.0.1:${server.address().port}/api${path}`,
      {
        method,
        headers: { cookie, "Content-Type": "application/json" },
        body: JSON.stringify(data),
      },
    );
    if (res.headers.has("set-cookie"))
      cookie = res.headers.get("set-cookie").split(";")[0];
    const result = await res.json();
    assert.ok(res.ok, JSON.stringify(result));
    return result;
  }
  await request("/register", {
    callsign: "VE3ABC",
    name: "Test Operator",
    email: "test@example.org",
    grid: "FN03ck",
    password: "testing-password-123",
  });
  const { id, snapshot } = await request("/logbook", contact);
  assert.equal(snapshot.station.Temperature, "10 °C");
  assert.equal(snapshot.remote.Temperature, "18 °C");
  assert.equal(snapshot.listing.Name, "Test Club");
  assert.equal(snapshot.contact["Report received"], "-12");
  assert.equal(snapshot.contact.Distance, "610.0 km");
  assert.ok(!JSON.stringify(snapshot).includes("not stored"));
  assert.equal(
    requests.filter(
      (u) =>
        u.hostname === "archive-api.open-meteo.com" &&
        u.searchParams.get("start_date") === "2024-06-22",
    ).length,
    2,
  );
  const data = await request("/library/export");
  assert.deepEqual(data.qsos[0].snapshot, snapshot);
  await request("/logbook/" + id, undefined, "DELETE");
  await request("/library/import", { data, includeLogbook: true });
  assert.deepEqual((await request("/logbook"))[0].snapshot, snapshot);
  assert.equal(requests.length, 3);
});

test("offline mode, opt-out and unavailable providers never invent weather", async () => {
  let calls = 0;
  const opts = {
    ...contact,
    operator: "VE3ABC",
    myGrid: "FN03CK",
    remoteGrid: "FN31PR",
    fetcher: async () => {
      calls++;
      throw Error();
    },
    isOffline: () => false,
  };
  await captureQso({ ...opts, online: false });
  await captureQso({ ...opts, online: true, isOffline: () => true });
  assert.equal(calls, 0);
  const partial = await captureQso({ ...opts, online: true });
  assert.equal(partial.remote.Weather, "Weather unavailable");
  assert.equal(partial.contact.Distance, "610.0 km");
  const portable = await captureQso({
    ...opts,
    callsign: "W1AW/P",
    remoteGrid: "",
    online: true,
    fetcher: async () =>
      Response.json({ hamdb: { callsign: { call: "W1AW", grid: "FN31PR" } } }),
  });
  assert.equal(portable.remote.Weather, "Location unknown");
  assert.equal(portable.listing.Grid, "FN31PR");
});
