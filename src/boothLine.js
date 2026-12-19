// The real line behind the 来电 page: 望舒电话亭.
// Her voice -> Lyra (≈3 kbps) -> wss://chat.izumi-xixi.com/booth/call -> Seoul -> his voice
// agent, and back. The Lyra codec (public/booth/) runs on threads, so the page has to be
// cross-origin isolated; /sw.js adds the headers, the first visit may need one reload.

const WS = "wss://chat.izumi-xixi.com/booth/call";
const SR = 16000;
const KEY_NAME = "booth-key";

export function boothKey() {
  try {
    const q = new URLSearchParams(location.search).get("k");
    if (q) localStorage.setItem(KEY_NAME, q);
    return q || localStorage.getItem(KEY_NAME) || "";
  } catch {
    return "";
  }
}

export function saveBoothKey(v) {
  try {
    localStorage.setItem(KEY_NAME, v.trim().replace(/^.*k=/, ""));
  } catch {
    // no storage
  }
}

let lyraPromise = null;
function loadLyra(onStep) {
  if (!lyraPromise) {
    lyraPromise = (async () => {
      const url = new URL("/booth/lyra_bundle.js", location.href).href;
      const m = await import(/* @vite-ignore */ url);
      for (let i = 0; i < 300 && !m.isLyraReady(); i++) {
        if (i % 10 === 0) onStep?.(`正在搬模型进来（约 7MB）… ${Math.round(i / 5)} 秒`);
        await new Promise((r) => setTimeout(r, 200));
      }
      if (!m.isLyraReady()) throw new Error("模型没搬进来");
      try { m.decodeWithLyra(m.encodeWithLyra(new Float32Array(SR), SR), SR, SR); } catch { /* warm-up only */ }
      return m;
    })();
    lyraPromise.catch(() => { lyraPromise = null; });
  }
  return lyraPromise;
}

// start fetching the codec while the phone is still ringing, so answering is quick
export function preloadLine() {
  if (self.crossOriginIsolated && boothKey()) loadLyra().catch(() => {});
}

// open(): returns a line object, or throws with a sentence she can read.
// handlers: onStep(text), onState("waiting"|"connected"|"ended"), onCaption(who, text)
export async function openLine(key, handlers) {
  const { onStep, onState, onCaption } = handlers;
  if (!key) throw new Error("还没有门票");
  if (!self.crossOriginIsolated) throw new Error("NEEDS_RELOAD");
  const lyra = await loadLyra(onStep);
  onStep?.("在借麦克风…");
  const ctx = new AudioContext();
  await ctx.resume();
  const ms = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  await ctx.audioWorklet.addModule("/booth/mic-worklet.js");
  const node = new AudioWorkletNode(ctx, "mic16k");
  ctx.createMediaStreamSource(ms).connect(node);

  const line = { muted: false, inCall: false, closed: false, ws: null, stats: { up: 0, down: 0 } };
  let seq = 0, pend = [], playAt = 0, wake = null;
  try { wake = await navigator.wakeLock?.request("screen"); } catch { /* fine */ }

  node.port.onmessage = (e) => {
    const ws = line.ws;
    if (!line.inCall || line.muted || !ws || ws.readyState !== 1) return;
    pend.push(e.data);
    if (pend.length < 2) return;
    const pcm = new Float32Array(640);
    pcm.set(pend[0], 0); pcm.set(pend[1], 320); pend = [];
    const enc = lyra.encodeWithLyra(pcm, SR);
    const pkt = new Uint8Array(6 + enc.length), dv = new DataView(pkt.buffer);
    dv.setUint16(0, seq++ & 0xffff); dv.setUint32(2, performance.now() >>> 0); pkt.set(enc, 6);
    ws.send(pkt); line.stats.up += pkt.length;
  };

  let opened = false, fails = 0;
  function connect() {
    if (line.closed) return;
    onStep?.("在接电话亭…");
    const ws = new WebSocket(`${WS}?k=${encodeURIComponent(key)}`);
    ws.binaryType = "arraybuffer";
    line.ws = ws;
    ws.onopen = () => { opened = true; fails = 0; };
    ws.onmessage = (e) => {
      if (typeof e.data === "string") {
        const d = JSON.parse(e.data);
        if (d.cap) { onCaption?.(d.cap.who, d.cap.text); return; }
        if (d.state) { line.inCall = d.state === "connected"; onState?.(d.state); }
        return;
      }
      if (!line.inCall) return;
      const u = new Uint8Array(e.data);
      const pcm = lyra.decodeWithLyra(u.subarray(6), SR, 640);
      const b = ctx.createBuffer(1, pcm.length, SR); b.copyToChannel(pcm, 0);
      const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination);
      const now = ctx.currentTime;
      if (playAt < now + 0.04) playAt = now + 0.15;
      s.start(playAt); playAt += b.duration; line.stats.down++;
    };
    ws.onclose = () => {
      line.inCall = false;
      if (line.closed) return;
      if (!opened && ++fails >= 3) { onState?.("badkey"); return; }
      onStep?.("线断了，正在重连…");
      setTimeout(connect, 1500);
    };
  }
  connect();

  line.text = (t) => { if (line.ws?.readyState === 1) line.ws.send(JSON.stringify({ cmd: "text", text: t })); };
  line.hangup = () => { if (line.ws?.readyState === 1) line.ws.send(JSON.stringify({ cmd: "hangup" })); };
  line.close = () => {
    line.closed = true; line.inCall = false;
    try { line.ws?.close(); } catch { /* gone */ }
    ms.getTracks().forEach((t) => t.stop());
    node.disconnect();
    ctx.close();
    try { wake?.release(); } catch { /* fine */ }
  };
  return line;
}
