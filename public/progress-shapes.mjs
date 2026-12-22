import { PROGRESS_SHAPES } from './themes.mjs';
export const progressShape = value => PROGRESS_SHAPES.includes(value) ? value : 'straight';
export const progressRatio = (progress, duration) => Number.isFinite(progress) && Number.isFinite(duration) && duration > 0 ? Math.max(0, Math.min(1, progress / duration)) : 0;
export function lineY(shape, x, height = 16) {
  const middle = height / 2, amplitude = Math.min(4, height * .28), phase = ((x % 24) + 24) % 24 / 24;
  if (shape === 'wave') return middle - Math.sin(phase * Math.PI * 2) * amplitude;
  if (shape === 'zigzag') return middle + (1 - 4 * Math.abs(phase - .5)) * amplitude;
  if (shape === 'steps') return middle + (phase < .25 ? 0 : phase < .5 ? -amplitude : phase < .75 ? 0 : amplitude);
  return middle;
}
export function linePath(shape, width, height = 16) {
  height = Math.max(2, Math.min(128, Number(height) || 16));
  width = Math.max(1, Math.min(1920, Number(width) || 1)); shape = progressShape(shape);
  if (shape === 'straight' || shape === 'dots') return `M0 ${height / 2}H${width}`;
  let path = `M0 ${lineY(shape, 0, height).toFixed(2)}`;
  const step = shape === 'steps' ? 6 : 1.5;
  for (let x = step; x < width; x += step) path += shape === 'steps' ? `H${x}V${lineY(shape, x, height).toFixed(2)}` : `L${x} ${lineY(shape, x, height).toFixed(2)}`;
  return path + (shape === 'steps' ? `H${width}V${lineY(shape, width, height).toFixed(2)}` : `L${width} ${lineY(shape, width, height).toFixed(2)}`);
}
const NS = 'http://www.w3.org/2000/svg';
let serial = 0;
export function createProgressLine(host) {
  const svg = document.createElementNS(NS, 'svg'), defs = document.createElementNS(NS, 'defs');
  const clip = document.createElementNS(NS, 'clipPath'), rect = document.createElementNS(NS, 'rect');
  const trail = document.createElementNS(NS, 'path'), fill = document.createElementNS(NS, 'path'), head = document.createElementNS(NS, 'circle');
  const id = `island-progress-${++serial}`; clip.id = id; clip.append(rect); defs.append(clip);
  svg.classList.add('progress-line'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('preserveAspectRatio', 'none');
  trail.classList.add('line-trail'); fill.classList.add('line-fill'); head.classList.add('line-head');
  fill.setAttribute('clip-path', `url(#${id})`); head.setAttribute('r', '2.5');
  svg.append(defs, trail, fill, head); host.append(svg); let signature = '', width = 1, shape = 'straight';
  return (value, fraction) => {
    shape = progressShape(value); width = Math.max(1, host.clientWidth);
    const next = `${shape}:${width}`;
    if (signature !== next) {
      signature = next; svg.setAttribute('viewBox', `0 0 ${width} 16`);
      trail.setAttribute('d', `M0 8H${width}`); fill.setAttribute('d', linePath(shape, width));
      fill.setAttribute('stroke-dasharray', shape === 'dots' ? '.1 8' : 'none');
      rect.setAttribute('height', '16');
    }
    fraction = Math.max(0, Math.min(1, Number(fraction) || 0)); const x = fraction * width;
    rect.setAttribute('width', String(x)); head.setAttribute('cx', String(x)); head.setAttribute('cy', String(lineY(shape, x)));
    head.style.display = fraction > 0 && shape !== 'dots' && shape !== 'straight' ? '' : 'none';
  };
}
