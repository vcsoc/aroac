export function gridCenter(grid = "JJ00") {
  const g = grid.toUpperCase();
  return {
    lng:
      (g.charCodeAt(0) - 65) * 20 +
      Number(g[2]) * 2 -
      180 +
      (g.length === 6 ? (g.charCodeAt(4) - 65) / 12 + 1 / 24 : 1),
    lat:
      (g.charCodeAt(1) - 65) * 10 +
      Number(g[3]) -
      90 +
      (g.length === 6 ? (g.charCodeAt(5) - 65) / 24 + 1 / 48 : 0.5),
  };
}
export function maidenhead(lat, lng) {
  const x = Math.min(359.99999, Math.max(0, lng + 180)),
    y = Math.min(179.99999, Math.max(0, lat + 90));
  return (
    String.fromCharCode(65 + Math.floor(x / 20), 65 + Math.floor(y / 10)) +
    Math.floor((x % 20) / 2) +
    Math.floor(y % 10) +
    String.fromCharCode(
      97 + Math.floor((x % 2) * 12),
      97 + Math.floor((y % 1) * 24),
    )
  );
}
