// Hold & Hop - the picture that goes with a WhatsApp message.

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y);
  g.closePath();
}

// The whole card is the floor, with the last landing in the middle.
export async function makeCard(game, info) {
  const L = game.look;
  try { await document.fonts.load(`${L.weight} 64px ${L.font}`); await document.fonts.load('600 44px Mukta'); } catch (e) {}
  const W = 1080, H = 1350;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  game.drawCardScene(g, W, H);
  const fam = `${L.font}, system-ui, sans-serif`;
  g.fillStyle = L.ink; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.font = `${L.weight} 62px ${fam}`;
  g.fillText('Hold & Hop', 72, 124);
  g.font = `${L.weight} 310px ${fam}`;
  g.fillText(String(info.score), 60, 418);
  g.font = '600 46px Mukta, system-ui, sans-serif';
  g.fillText(info.mode === 'daily' ? `on today's course, No. ${info.course}` : 'on a practice run', 74, 492);

  const bx = 72, bh = 148, by = H - 72 - bh, bw = W - 144;
  g.fillStyle = L.ink; roundRect(g, bx, by, bw, bh, L.outline ? 10 : 34); g.fill();
  g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `${L.weight} 70px ${fam}`;
  g.fillText('Can you beat me?', W / 2, by + bh / 2 + 5);
  return c;
}

export function shareText(info, link) {
  const what = info.mode === 'daily' ? "today's Hold & Hop course" : 'Hold & Hop';
  return `I scored ${info.score} on ${what}. Can you beat me?` + (link ? `\n${link}` : '');
}
