import { gridCenter, maidenhead } from "../shared/grid.js";
import { boundedText, publicFetch } from "./sources.js";

export const gridPattern = /^[A-R]{2}\d{2}(?:[A-X]{2})?$/;
const metrics = {
  temperature_2m: "Temperature",
  apparent_temperature: "Feels like",
  relative_humidity_2m: "Humidity",
  dew_point_2m: "Dew point",
  precipitation: "Precipitation",
  rain: "Rain",
  snowfall: "Snowfall",
  weather_code: "WMO code",
  cloud_cover: "Cloud cover",
  pressure_msl: "Sea-level pressure",
  surface_pressure: "Surface pressure",
  wind_speed_10m: "Wind",
  wind_direction_10m: "Wind direction",
  wind_gusts_10m: "Gusts",
  shortwave_radiation: "Solar irradiance",
  is_day: "Daylight",
};
const clean = (value) =>
  typeof value === "string" ? value.trim().slice(0, 200) : "";

async function directory(call, get) {
  const base = call
    .split("/")
    .filter((s) => /[A-Z]/.test(s) && /\d/.test(s))
    .sort((a, b) => b.length - a.length)[0];
  if (!base) return { Status: "No base callsign" };
  try {
    const result = (await get(`https://api.hamdb.org/v1/${base}/json/aroac`))
      .hamdb;
    if (result.messages?.status === "NOT_FOUND")
      return { Status: "Not listed" };
    const r = result.callsign;
    if (clean(r.call).toUpperCase() !== base) throw Error();
    const info = {
      Callsign: base,
      Name: [r.fname, r.mi, r.name, r.suffix]
        .map(clean)
        .filter(Boolean)
        .join(" "),
      City: clean(r.addr2),
      Region: clean(r.state),
      Country: clean(r.country),
      Class: clean(r.class),
      Licence: clean(r.status),
      Expires: clean(r.expires),
    };
    const grid = clean(r.grid).toUpperCase();
    if (gridPattern.test(grid)) info.Grid = grid;
    else if (
      clean(r.lat) &&
      clean(r.lon) &&
      Math.abs(r.lat) <= 90 &&
      Math.abs(r.lon) <= 180 &&
      (+r.lat || +r.lon)
    )
      info.Grid = maidenhead(+r.lat, +r.lon).toUpperCase();
    return Object.fromEntries(Object.entries(info).filter(([, v]) => v));
  } catch {
    return { Status: "Directory unavailable" };
  }
}

async function weather(station, created, get) {
  if (!station.Grid) return { Weather: "Location unknown" };
  if (Date.parse(created) > Date.now()) return { Weather: "Future contact" };
  const archive = Date.now() - Date.parse(created) > 6 * 86400000;
  const day = created.slice(0, 10),
    hour = created.slice(0, 13) + ":00";
  const url = new URL(
    archive
      ? "https://archive-api.open-meteo.com/v1/archive"
      : "https://api.open-meteo.com/v1/forecast",
  );
  const { lat, lng } = gridCenter(station.Grid);
  url.search = new URLSearchParams({
    latitude: lat.toFixed(3),
    longitude: lng.toFixed(3),
    start_date: day,
    end_date: day,
    timezone: "GMT",
    hourly: Object.keys(metrics).join(","),
  });
  try {
    const data = await get(url);
    const i = data.hourly.time.indexOf(hour);
    if (i < 0) throw Error();
    const values = {};
    for (const [key, label] of Object.entries(metrics)) {
      const value = data.hourly[key]?.[i];
      if (Number.isFinite(value))
        values[label] =
          key === "is_day"
            ? value
              ? "Yes"
              : "No"
            : `${value} ${clean(data.hourly_units?.[key])}`.trim();
    }
    if (!Object.keys(values).length) throw Error();
    if (Number.isFinite(data.elevation))
      values.Elevation = `${data.elevation} m`;
    return {
      Weather: `Open-Meteo · ${archive ? "reanalysis" : "model"} · ${hour}Z`,
      ...values,
    };
  } catch {
    return { Weather: "Weather unavailable" };
  }
}

function pathMetrics(a, b) {
  if (!a || !b) return {};
  const p = gridCenter(a),
    q = gridCenter(b),
    rad = Math.PI / 180;
  const x = p.lat * rad,
    y = q.lat * rad,
    d = (q.lng - p.lng) * rad;
  const h =
    Math.sin((y - x) / 2) ** 2 +
    Math.cos(x) * Math.cos(y) * Math.sin(d / 2) ** 2;
  const distance = 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
  const bearing =
    Math.atan2(
      Math.sin(d) * Math.cos(y),
      Math.cos(x) * Math.sin(y) - Math.sin(x) * Math.cos(y) * Math.cos(d),
    ) / rad;
  return {
    Distance: `${distance.toFixed(1)} km`,
    ...(distance && h < 1
      ? { "Initial bearing": `${Math.round(bearing + 360) % 360}° true` }
      : {}),
  };
}

export async function captureQso({
  callsign,
  operator,
  myGrid,
  remoteGrid,
  created,
  online,
  isOffline,
  fetcher = publicFetch,
}) {
  const enabled = online && !isOffline();
  const get = async (url) => {
    if (isOffline()) throw Error();
    const response = await fetcher(new URL(url), {
      signal: AbortSignal.timeout(4500),
      redirect: "error",
    });
    return JSON.parse(await boundedText(response, 128000));
  };
  const unavailable = online ? "Offline" : "Lookup disabled";
  const station = { Callsign: operator, Grid: myGrid };
  const localWeather = enabled && weather(station, created, get);
  const listing = enabled
    ? await directory(callsign, get)
    : { Status: unavailable };
  const remote = {
    Callsign: callsign,
    Grid: remoteGrid || (!callsign.includes("/") && listing.Grid) || "",
    Source: remoteGrid
      ? "Entered grid"
      : !callsign.includes("/") && listing.Grid
        ? "Directory estimate"
        : "Unknown",
  };
  const remoteWeather = enabled && weather(remote, created, get);
  Object.assign(station, (await localWeather) || { Weather: unavailable });
  Object.assign(remote, (await remoteWeather) || { Weather: unavailable });
  return {
    contact: {
      Captured: new Date().toISOString(),
      ...pathMetrics(myGrid, remote.Grid),
    },
    listing,
    station,
    remote,
  };
}

export function parseSnapshot(value) {
  if (value == null) return null;
  const data = typeof value === "string" ? JSON.parse(value) : value;
  if (
    !data ||
    JSON.stringify(data).length > 12000 ||
    Object.keys(data).length !== 4 ||
    !["contact", "listing", "station", "remote"].every((key) => {
      const group = data[key];
      return (
        group &&
        typeof group === "object" &&
        !Array.isArray(group) &&
        Object.entries(group).every(
          ([k, v]) =>
            k.length <= 60 && typeof v === "string" && v.length <= 1000,
        ) &&
        (!group.Grid || gridPattern.test(group.Grid))
      );
    })
  )
    throw Error("Invalid contact snapshot");
  return data;
}
