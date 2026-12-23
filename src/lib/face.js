// Face Login — browser side. The face is read here with @vladmandic/human and turned into an "embedding"
// (a list of numbers). Only that list is sent to the server; a photo never leaves the browser.
// Models are fetched once from a CDN and cached by the browser. getUserMedia shows the usual camera
// permission prompt and active-camera indicator — a browser rule that cannot be hidden.
let humanPromise = null;
let humanReady = false;
const USED_KEY = 'rccms.faceUsed';

/** True once the engine is loaded in this tab. */
export const isHumanReady = () => humanReady;

/** Remember that this device uses Face Login, so the login page can preload the model next time. */
export function markFaceUsed() { try { localStorage.setItem(USED_KEY, '1'); } catch { /* ignore */ } }
export function faceUsedHere() { try { return localStorage.getItem(USED_KEY) === '1'; } catch { return false; } }

/** Start loading the engine in the background (no-op if already loading). */
export function preloadHuman() { getHuman().catch(() => { humanPromise = null; }); }

/** Load (once) and return the Human engine. */
export async function getHuman() {
  if (humanPromise) return humanPromise;
  humanPromise = (async () => {
    const { Human } = await import('@vladmandic/human');
    const h = new Human({
      modelBasePath: 'https://cdn.jsdelivr.net/npm/@vladmandic/human/models',
      backend: 'webgl',
      cacheSensitivity: 0.7,
      filter: { enabled: true, equalization: false },
      face: {
        enabled: true,
        detector: { rotation: false, maxDetected: 1, minConfidence: 0.2, return: false },
        mesh: { enabled: true },         // needed for a good, aligned embedding
        description: { enabled: true },  // the embedding
        iris: { enabled: false },
        emotion: { enabled: false },
        antispoof: { enabled: false },   // off for speed (capture was too slow)
        liveness: { enabled: false },    // off for speed
      },
      body: { enabled: false }, hand: { enabled: false }, object: { enabled: false }, gesture: { enabled: false },
    });
    await h.load();
    await h.warmup();
    humanReady = true;
    return h;
  })();
  humanPromise.catch(() => { humanPromise = null; }); // allow a retry after a network failure
  return humanPromise;
}

/**
 * Detect one face in a video/canvas element and return its embedding and quality signals.
 * Returns { error } when no usable single face is found.
 */
export async function readFace(source) {
  const h = await getHuman();
  const res = await h.detect(source);
  const faces = res.face || [];
  if (!faces.length) return { error: 'no-face' };
  if (faces.length > 1) return { error: 'many-faces' };
  const f = faces[0];
  const emb = f.embedding || f.descriptor;
  if (!emb || emb.length < 64) return { error: 'no-embedding' };
  const a = f.rotation?.angle || {};
  const deg = (r) => (r == null ? 0 : Math.round((r * 180) / Math.PI));
  return {
    embedding: Array.from(emb),
    faceScore: f.faceScore ?? f.score ?? 0,
    real: f.real ?? null,     // antispoof 0..1 (higher = real, not a printed photo)
    live: f.live ?? null,     // liveness 0..1
    size: f.box ? Math.min(f.box[2], f.box[3]) : 0,
    yaw: deg(a.yaw),          // head turned left/right (deg)
    pitch: deg(a.pitch),      // head tilted up/down (deg)
    roll: deg(a.roll),
  };
}

/** Is this reading good enough to use? Lenient so the scan is easy, but still rejects an obvious flat photo. */
export function faceUsable(r) {
  if (!r || r.error) return false;
  if ((r.faceScore ?? 0) < 0.4) return false;
  if (r.real != null && r.real < 0.1) return false; // looks like a printed photo held to the camera
  return true;
}
