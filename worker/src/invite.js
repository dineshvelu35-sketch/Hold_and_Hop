// The page a group invite link opens, for people who got the link on WhatsApp.
// "Open in Hold & Hop" hands the group code to the app (holdnhop://join?g=CODE);
// if the app isn't installed yet, the phone goes to the download link instead.

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const RANGOLI = '<svg viewBox="0 0 24 24" width="64" height="64" aria-hidden="true"><g fill="#e8457e"><ellipse cx="12" cy="5.5" rx="2.6" ry="4.5"/><ellipse cx="12" cy="18.5" rx="2.6" ry="4.5"/><ellipse cx="5.5" cy="12" rx="4.5" ry="2.6"/><ellipse cx="18.5" cy="12" rx="4.5" ry="2.6"/></g><g fill="#f7b52e" transform="rotate(45 12 12)"><ellipse cx="12" cy="5.5" rx="2.6" ry="4.5"/><ellipse cx="12" cy="18.5" rx="2.6" ry="4.5"/><ellipse cx="5.5" cy="12" rx="4.5" ry="2.6"/><ellipse cx="18.5" cy="12" rx="4.5" ry="2.6"/></g><circle cx="12" cy="12" r="3" fill="#fff"/></svg>';

export function invitePage(group, appLink, asked) {
  const code = group ? group.code : '';
  const fallback = appLink ? ';S.browser_fallback_url=' + encodeURIComponent(appLink) : '';
  const open = `intent://join?g=${code}#Intent;scheme=holdnhop${fallback};end`;
  const get = appLink ? `<a class="btn light" href="${esc(appLink)}">Get the app</a>` : '';
  let title, text, main;
  if (group) {
    title = `You're invited to ${esc(group.name)}`;
    text = `Hold &amp; Hop is a one-finger jumping game. Everyone in ${esc(group.name)} plays the same course each day, and you can see who did best.`;
    main = `<a class="btn" href="${open}">Open in Hold &amp; Hop</a>${get}<p class="small">New to the game? Get the app first, then come back here and tap Open in Hold &amp; Hop to join the group.</p>`;
  } else {
    title = 'Hold &amp; Hop';
    text = 'A one-finger jumping game. Press and hold to charge, let go to hop across tiffins, carrom boards and Athangudi tiles. A new course every day at 7pm.';
    if (asked) text = "That group link didn't work. Ask whoever sent it to send it again. " + text;
    main = `${get}<p class="small">Got a group link from family? Install the game, then open that link again.</p>`;
  }
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${group ? 'Join ' + esc(group.name) + ' on Hold & Hop' : 'Hold & Hop'}</title>
<meta property="og:title" content="${group ? 'Join ' + esc(group.name) + ' on Hold &amp; Hop' : 'Hold &amp; Hop'}">
<meta property="og:description" content="Same course for the whole family every day. Who hops the farthest?">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Baloo+2:wght@700;800&family=Mukta:wght@400;600&display=swap" rel="stylesheet">
<style>
body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #74d1c1; font-family: Mukta, system-ui, sans-serif; color: #1f1b2d; font-size: 18px; line-height: 1.45; }
body::before { content: ""; position: fixed; inset: 0; background: repeating-linear-gradient(60deg, rgba(255,255,255,.14) 0 3px, transparent 3px 90px), repeating-linear-gradient(-60deg, rgba(255,255,255,.14) 0 3px, transparent 3px 90px); pointer-events: none; }
main { position: relative; width: calc(100% - 32px); max-width: 420px; box-sizing: border-box; margin: 24px 0; padding: 28px 24px 24px; background: #fff; border-radius: 26px; box-shadow: 0 6px 0 rgba(31, 27, 45, .18); text-align: center; }
h1 { margin: 10px 0 8px; font-family: "Baloo 2", system-ui, sans-serif; font-weight: 800; font-size: 32px; line-height: 1.05; }
p { margin: 0 0 18px; color: rgba(31, 27, 45, .8); }
.btn { display: block; margin: 10px 0 0; padding: 15px 18px 13px; border-radius: 16px; background: #f04a3a; color: #fff; box-shadow: 0 4px 0 #b8331f; font-family: "Baloo 2", system-ui, sans-serif; font-weight: 700; font-size: 21px; line-height: 1.1; text-decoration: none; }
.btn.light { background: #f1efec; color: #1f1b2d; box-shadow: 0 4px 0 #d6d2cc; }
.small { margin: 16px 0 0; font-size: 15px; }
</style>
</head>
<body>
<main>
${RANGOLI}
<h1>${title}</h1>
<p>${text}</p>
${main}
</main>
</body>
</html>`;
}
