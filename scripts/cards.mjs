import { createHash } from 'node:crypto';

export const digest = body => createHash('sha256').update(body).digest('hex').slice(0, 20);
const palettes = {
  main: '#d98359', side: '#e4b968', vignette: '#bba0df', operator: '#68bfaf',
  module: '#84b7de', integrated: '#c79d68', reclamation: '#98be71', archive: '#d591a8', special: '#b4bbd1',
};
const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const clusters = new Intl.Segmenter('zh-Hans', { granularity: 'grapheme' });

function caption(text, width, lineLimit) {
  const units = value => /[^\x00-\x7F]/u.test(value) ? 2 : /[A-ZMW@]/.test(value) ? 1.4 : 1;
  const lines = [''];
  let used = 0;
  for (const { segment } of clusters.segment(text.replace(/\s+/g, ' ').trim())) {
    const size = units(segment);
    if (used + size > width) {
      if (lines.length === lineLimit) {
        if (used + 2 > width) {
          const parts = [...clusters.segment(lines.at(-1))];
          lines[lines.length - 1] = parts.slice(0, -2).map(part => part.segment).join('').trimEnd();
        }
        lines[lines.length - 1] += '…';
        break;
      }
      lines.push('');
      used = 0;
    }
    if (used || segment !== ' ') {
      used += size;
      lines[lines.length - 1] += segment;
    }
  }
  return lines.map(line => escape(line.trimEnd()));
}

// SVG title cards are standalone, same-origin images with no external fonts or resources.
export function titleCard(record, categoryName) {
  const seed = digest(record.id);
  const color = palettes[record.category];
  const facets = Array.from({length: 8}, (_, index) => {
    const y = 14 + parseInt(seed.slice(index * 2, index * 2 + 2), 16) % 80;
    const x = 160 + index * 21;
    return `<path d="M${x-36} 104 L${x} ${y} l29 17 15 39" fill="none" stroke="${color}" opacity=".48"/>`;
  }).join('');
  const zh = escape(record.title.zh);
  const zhLines = caption(record.title.zh, 29, 2);
  const enLines = caption(record.title.en ?? '', 37, zhLines.length === 1 ? 2 : 1);
  const drawLines = (lines, y, spacing) => lines.map((line, i) => `<tspan x="16" y="${y + i * spacing}">${line}</tspan>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 180" width="300" height="180">
<title>${zh}</title><rect width="300" height="180" fill="#19252a"/>
<path d="M0 0h7v180H0z" fill="${color}"/>${facets}
<text x="16" y="30" fill="${color}" font-family="sans-serif" font-size="13">${escape(categoryName)}</text>
<rect x="7" y="101" width="293" height="79" fill="#101a1e"/>
<text fill="#faf8ed" font-family="sans-serif" font-weight="600" font-size="18">${drawLines(zhLines, 126, 22)}</text>
<text fill="#c1c9c8" font-family="sans-serif" font-size="12">${drawLines(enLines, zhLines.length === 1 ? 148 : 168, 15)}</text></svg>\n`;
}
