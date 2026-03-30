/**
 * Renders a line chart with an average overlay onto the given canvas element.
 *
 * Uses device pixel ratio for crisp rendering on high-DPI screens.
 * The canvas's CSS dimensions must already be established via CSS before
 * this function is called (so clientWidth / clientHeight are correct).
 *
 * @param {HTMLCanvasElement} canvas
 * @param {Array<{id: string, timestamp: number, count: number}>} data - sorted ascending by timestamp
 * @returns {Array<{cx: number, cy: number, data: object}>} Hit targets for tooltip detection (CSS px coords)
 */
export function renderChart(canvas, data) {
  const dpr = window.devicePixelRatio || 1;
  const cssW = canvas.clientWidth || 400;
  const cssH = canvas.clientHeight || 180;

  // Set intrinsic resolution to match display density.
  canvas.width = cssW * dpr;
  canvas.height = cssH * dpr;

  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const W = cssW;
  const H = cssH;
  const PAD = { top: 20, right: 24, bottom: 36, left: 44 };
  const CW = W - PAD.left - PAD.right;
  const CH = H - PAD.top - PAD.bottom;

  // Background fill.
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, W, H);

  if (!data || data.length === 0) {
    ctx.fillStyle = '#475569';
    ctx.font = '13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('No data in the selected range', W / 2, H / 2);
    return [];
  }

  const counts = data.map(d => d.count);
  const maxC = Math.max(...counts, 1);
  const minT = data[0].timestamp;
  const maxT = data[data.length - 1].timestamp;
  const tRange = maxT - minT || 1;
  const avg = counts.reduce((a, b) => a + b, 0) / counts.length;

  const toX = t => PAD.left + ((t - minT) / tRange) * CW;
  const toY = c => PAD.top + CH - (c / maxC) * CH;

  // Y-axis gridlines and labels.
  const ySteps = 4;
  ctx.font = '10px system-ui, sans-serif';
  for (let i = 0; i <= ySteps; i++) {
    const val = Math.round((maxC / ySteps) * i);
    const y = toY(val);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(PAD.left, y);
    ctx.lineTo(PAD.left + CW, y);
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(val, PAD.left - 5, y);
  }

  // X-axis labels (up to 5, evenly spaced across the data).
  const xLabelCount = Math.min(data.length, 5);
  ctx.fillStyle = '#475569';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let i = 0; i < xLabelCount; i++) {
    const idx = Math.round(((data.length - 1) * i) / Math.max(xLabelCount - 1, 1));
    const d = data[idx];
    const x = toX(d.timestamp);
    ctx.fillText(formatXLabel(d.timestamp, tRange), x, PAD.top + CH + 5);
  }

  // Area gradient fill (only meaningful with 2+ points).
  if (data.length > 1) {
    const grad = ctx.createLinearGradient(0, PAD.top, 0, PAD.top + CH);
    grad.addColorStop(0, 'rgba(59, 130, 246, 0.30)');
    grad.addColorStop(1, 'rgba(59, 130, 246, 0.02)');

    ctx.beginPath();
    data.forEach((d, i) => {
      const x = toX(d.timestamp);
      const y = toY(d.count);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.lineTo(toX(data[data.length - 1].timestamp), PAD.top + CH);
    ctx.lineTo(toX(data[0].timestamp), PAD.top + CH);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Line.
    ctx.beginPath();
    ctx.strokeStyle = '#3b82f6';
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    data.forEach((d, i) => {
      const x = toX(d.timestamp);
      const y = toY(d.count);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.stroke();
  }

  // Average dashed line.
  const avgY = toY(avg);
  ctx.strokeStyle = '#f97316';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(PAD.left, avgY);
  ctx.lineTo(PAD.left + CW, avgY);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = '#f97316';
  ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillText(`avg ${avg.toFixed(1)}`, PAD.left + CW, avgY - 3);

  // Data point ticks — thin vertical lines with minimum spacing.
  const hitTargets = [];
  const MIN_POINT_SPACING = 4;
  let lastRenderedX = -Infinity;

  data.forEach(d => {
    const cx = toX(d.timestamp);
    const cy = toY(d.count);

    if (cx - lastRenderedX >= MIN_POINT_SPACING) {
      const px = Math.round(cx) + 0.5;
      ctx.beginPath();
      ctx.moveTo(px, cy - 3);
      ctx.lineTo(px, cy + 3);
      ctx.strokeStyle = '#60a5fa';
      ctx.lineWidth = 1;
      ctx.stroke();
      lastRenderedX = cx;
    }

    hitTargets.push({ cx, cy, data: d });
  });

  return hitTargets;
}

/**
 * Formats a timestamp as a readable x-axis label, adapting to the range size.
 */
function formatXLabel(ts, rangeMs) {
  const date = new Date(ts);
  const DAY = 86400000;
  if (rangeMs < DAY) {
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }
  if (rangeMs < 7 * DAY) {
    const day = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'][date.getDay()];
    return `${day} ${String(date.getHours()).padStart(2, '0')}h`;
  }
  return `${date.getMonth() + 1}/${date.getDate()}`;
}
