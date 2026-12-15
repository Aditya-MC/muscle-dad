/**
 * Dev-only font preview: open any page with `?font=Inter` (any Google Font name) to try it.
 * The choice sticks across pages; `?font=` with no value goes back to the app font.
 * Loads straight from Google, which is fine in `pnpm dev` (no CSP there); production never
 * imports this file.
 */
const KEY = 'dev-font';

async function loadFont(name: string) {
  const family = encodeURIComponent(name).replace(/%20/g, '+');
  // Not every family has italics or every weight; ask for less until Google says yes.
  const specs = [
    `${family}:ital,wght@0,400;0,500;0,600;0,700;1,700`,
    `${family}:wght@400;500;600;700`,
    family,
  ];
  for (const spec of specs) {
    const res = await fetch(`https://fonts.googleapis.com/css2?family=${spec}&display=swap`);
    if (!res.ok) continue;
    const style = document.createElement('style');
    style.textContent = await res.text();
    document.head.append(style);
    const stack = `'${name}', ui-sans-serif, system-ui, sans-serif`;
    document.documentElement.style.setProperty('--font-sans', stack);
    document.documentElement.style.setProperty('--font-display', stack);
    return;
  }
  console.warn(`[font preview] Google Fonts has no family called "${name}"`);
}

const param = new URLSearchParams(location.search).get('font');
if (param !== null) {
  if (param) localStorage.setItem(KEY, param);
  else localStorage.removeItem(KEY);
}
const chosen = localStorage.getItem(KEY);
if (chosen) void loadFont(chosen);

export {};
