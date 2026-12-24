// Hold & Hop - the WhatsApp share card.

function fmtDay(day) {
  const d = new Date(day + 'T12:00:00Z');
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' });
}

function kolamBorder(g, x, y, w, h, color) {
  g.fillStyle = color;
  const step = 34;
  for (let i = x; i <= x + w + 0.5; i += step) {
    g.beginPath(); g.arc(i, y, 4, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(i, y + h, 4, 0, Math.PI * 2); g.fill();
  }
  for (let j = y + step; j < y + h; j += step) {
    g.beginPath(); g.arc(x, j, 4, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(x + w, j, 4, 0, Math.PI * 2); g.fill();
  }
  g.strokeStyle = color; g.lineWidth = 3;
  g.beginPath();
  for (let i = x; i < x + w - 1; i += step) {
    g.moveTo(i, y); g.quadraticCurveTo(i + step / 2, y - 14, i + step, y);
    g.moveTo(i, y + h); g.quadraticCurveTo(i + step / 2, y + h + 14, i + step, y + h);
  }
  for (let j = y; j < y + h - 1; j += step) {
    g.moveTo(x, j); g.quadraticCurveTo(x - 14, j + step / 2, x, j + step);
    g.moveTo(x + w, j); g.quadraticCurveTo(x + w + 14, j + step / 2, x + w, j + step);
  }
  g.stroke();
}

export async function makeCard(game, info) {
  try { await document.fonts.ready; } catch (e) {}
  const W = 1080, H = 1350;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  // red oxide card with a cream panel
  g.fillStyle = '#9b4430'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#f4ead8'; g.fillRect(70, 70, W - 140, H - 140);
  kolamBorder(g, 110, 110, W - 220, H - 220, 'rgba(155,68,48,0.55)');

  g.fillStyle = '#2a1f1a';
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.font = '56px "Rozha One", Georgia, serif';
  g.fillText('Hold & Hop', 160, 230);
  g.font = '600 34px Mukta, sans-serif';
  g.fillStyle = '#7a6252';
  g.fillText(info.mode === 'daily' ? "Today's course, " + fmtDay(info.day) : 'Practice run', 160, 285);

  g.fillStyle = '#b23a2c';
  g.font = '260px "Rozha One", Georgia, serif';
  g.fillText(String(info.score), 150, 560);

  g.fillStyle = '#2a1f1a';
  g.font = '600 40px Mukta, sans-serif';
  const line2 = info.perfects ? info.perfects + ' perfect landings' : 'Not one perfect landing, but I tried';
  g.fillText(line2, 160, 640);

  // little scene from the actual run
  const sw = W - 220, sh = 430;
  const scene = document.createElement('canvas'); scene.width = sw; scene.height = sh;
  game.drawCardScene(scene.getContext('2d'), sw, sh, info.score);
  g.drawImage(scene, 110, 690);

  g.fillStyle = '#2a1f1a';
  g.font = '62px "Rozha One", Georgia, serif';
  g.fillText('Can you beat me?', 160, 1205);
  return c;
}

export function shareText(info, link) {
  const what = info.mode === 'daily' ? "today's Hold & Hop course" : 'Hold & Hop';
  return `I scored ${info.score} on ${what}. Can you beat me?\n${link}`;
}

export async function shareRun(game, info, link) {
  const text = shareText(info, link);
  let canvas;
  try { canvas = await makeCard(game, info); } catch (e) { canvas = null; }
  if (canvas && navigator.canShare) {
    try {
      const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
      const file = new File([blob], 'hold-and-hop-' + info.score + '.png', { type: 'image/png' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], text });
        return 'shared';
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return 'cancelled';
    }
  }
  window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
  return 'whatsapp';
}
