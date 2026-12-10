"use strict";

// A local stereographic projection keeps the figure continuous across 0h and at the poles.
const ConstellationChart = (() => {
  const layouts = new WeakMap();
  function layout(figure) {
    if (layouts.has(figure)) return layouts.get(figure);
    const rad = Math.PI / 180;
    const vectors = figure.nodes.map(([ra, dec]) => [
      Math.cos(dec * rad) * Math.cos(ra * rad), Math.cos(dec * rad) * Math.sin(ra * rad), Math.sin(dec * rad),
    ]);
    const sum = vectors.reduce((a, v) => a.map((n, i) => n + v[i]), [0, 0, 0]);
    const lon = Math.atan2(sum[1], sum[0]), lat = Math.atan2(sum[2], Math.hypot(sum[0], sum[1]));
    const points = vectors.map(([x, y, z], i) => {
      const meridian = x * Math.cos(lon) + y * Math.sin(lon);
      const scale = 2 / (1 + meridian * Math.cos(lat) + z * Math.sin(lat));
      return {
        x: (x * Math.sin(lon) - y * Math.cos(lon)) * scale,
        y: (meridian * Math.sin(lat) - z * Math.cos(lat)) * scale,
        star: ATLAS_BY_ID.get(figure.nodes[i][2]),
      };
    });
    const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const result = { points, dx: maxX - minX, dy: maxY - minY, cx: (maxX + minX) / 2, cy: (maxY + minY) / 2 };
    layouts.set(figure, result);
    return result;
  }
  function draw(canvas, figure, { width, height, ratio = 1, zoom = 1, panX = 0, panY = 0, thumbnail = false }) {
    const w = Math.max(1, Math.round(width * ratio)), h = Math.max(1, Math.round(height * ratio));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (thumbnail) {
      ctx.fillStyle = "#101c2a";
      ctx.fillRect(0, 0, width, height);
    }
    const { points, dx, dy, cx, cy } = layout(figure);
    const scale = zoom * Math.min(width * (thumbnail ? 0.76 : 0.74) / (dx || 1e-6),
      height * (thumbnail ? 0.76 : 0.64) / (dy || 1e-6));
    const plotted = points.map((p) => ({
      x: width * 0.5 + (p.x - cx) * scale + panX,
      y: height * (thumbnail ? 0.5 : 0.47) + (p.y - cy) * scale + panY, star: p.star,
    }));
    const unit = thumbnail ? width / 64 : Math.max(0.9, Math.min(1.8, width / 1050));
    ctx.lineJoin = "round";
    ctx.strokeStyle = thumbnail ? "#7ba9b6" : "#7199a8";
    ctx.lineWidth = 1.1 * unit;
    ctx.beginPath();
    for (const path of figure.paths) {
      path.forEach((index, i) => {
        const p = plotted[index];
        if (i) ctx.lineTo(p.x, p.y);
        else ctx.moveTo(p.x, p.y);
      });
    }
    ctx.stroke();
    for (const p of plotted) {
      const radius = Math.max(1.3, 3.7 - 0.47 * p.star.magnitude) * unit * (thumbnail ? 0.72 : 1);
      ctx.fillStyle = p.star.tint;
      if (!thumbnail) {
        ctx.globalAlpha = 0.09;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius * 3, 0, 2 * Math.PI);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, 2 * Math.PI);
      ctx.fill();
    }
    if (thumbnail) return;
    ctx.font = (13 * unit) + "px DM, sans-serif";
    const labels = [];
    for (const p of plotted.slice().sort((a, b) => a.star.magnitude - b.star.magnitude)) {
      if (labels.length >= Math.min(12, Math.ceil(4 * zoom))) break;
      const x = p.x + 8 * unit, y = p.y - 7 * unit, end = x + ctx.measureText(p.star.name).width;
      if (x < 4 || end > width - 4 || y < 18 || y > height - 8 ||
          labels.some((r) => x < r.end + 4 && end > r.x - 4 && Math.abs(y - r.y) < 18 * unit)) continue;
      ctx.lineWidth = 3 * unit;
      ctx.strokeStyle = "#0a111d";
      ctx.strokeText(p.star.name, x, y);
      ctx.fillStyle = "#dfded8";
      ctx.fillText(p.star.name, x, y);
      labels.push({ x, y, end });
    }
  }
  return { draw };
})();
