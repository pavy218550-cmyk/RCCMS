// Detect that the app was rebuilt while this tab was open (the main script file name changes on every build).
const mine = () => document.querySelector('script[type="module"][src*="/assets/"]')?.getAttribute('src');

export async function newVersionAvailable() {
  const current = mine();
  if (!current) return false; // dev server: nothing to compare
  try {
    const html = await (await fetch('/', { cache: 'no-store' })).text();
    const m = html.match(/<script type="module"[^>]*src="([^"]+)"/);
    return !!m && m[1] !== current;
  } catch { return false; }
}
