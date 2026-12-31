export interface RoomInfo {
  code: string;
  hostId: string;
  started: boolean;
  members: { id: string; name: string; char: number; ready: boolean; online: boolean }[];
}

export type NetData = any;

export function randomId() {
  const a = new Uint8Array(16);
  crypto.getRandomValues(a); // available on plain-HTTP LAN origins, unlike randomUUID
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
}

export class Net {
  id = "";
  room: RoomInfo | null = null;
  status: "online" | "reconnecting" | "closed" = "online";
  onRoom: (r: RoomInfo) => void = () => {};
  onMessage: (from: string, data: NetData) => void = () => {};
  onStatus: () => void = () => {};
  private es: EventSource | null = null;
  private chain: Promise<unknown> = Promise.resolve();
  private snapBusy = false;

  constructor(private token: string) {}

  get isHost() {
    return !!this.room && this.room.hostId === this.id;
  }

  private async call(body: object) {
    const res = await fetch("/api/room", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, token: this.token, code: (body as { code?: string }).code ?? this.room?.code }) });
    const json = await res.json().catch(() => ({ error: "Server tidak merespons" }));
    if (!res.ok) throw new Error(json.error ?? "Gagal");
    return json;
  }

  async enter(op: "create" | "join", name: string, char: number, code?: string) {
    const r = await this.call({ op, name, char, code });
    this.id = r.id;
    this.room = r.room;
    this.listen();
    return this.room!;
  }

  private listen() {
    this.es?.close();
    const es = (this.es = new EventSource(`/api/room/stream?code=${this.room!.code}&token=${this.token}`));
    es.onopen = () => {
      this.status = "online";
      this.onStatus();
    };
    es.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.type === "room") {
        this.room = m.room;
        this.onRoom(m.room);
      } else if (m.type === "msg") this.onMessage(m.from, m.data);
      else if (m.type === "closed") {
        this.status = "closed";
        es.close();
        this.onStatus();
      }
    };
    es.onerror = () => {
      // EventSource retries by itself; a 404 means the room is gone.
      this.status = es.readyState === EventSource.CLOSED ? "closed" : "reconnecting";
      this.onStatus();
    };
  }

  ready(ready: boolean) {
    return this.call({ op: "ready", ready });
  }

  start() {
    return this.call({ op: "start" });
  }

  /** Ordered, fire-and-forget delivery. */
  send(to: string, data: NetData) {
    this.chain = this.chain.then(() => this.call({ op: "send", to, data }).catch(() => {}));
  }

  /** World snapshots: skip when the previous one is still in flight. */
  snapshot(data: NetData) {
    if (this.snapBusy) return;
    this.snapBusy = true;
    this.call({ op: "send", to: "all", data })
      .catch(() => {})
      .finally(() => (this.snapBusy = false));
  }

  leave() {
    this.es?.close();
    if (this.room) this.call({ op: "leave" }).catch(() => {});
    this.room = null;
  }
}

type Peer = { pc: RTCPeerConnection; audio: HTMLAudioElement; polite: boolean; making: boolean };

/** WebRTC mesh voice chat, signalled over the room relay. */
export class Voice {
  enabled = false;
  talking = false;
  open = false;
  volume = 1;
  muted = new Set<string>();
  error = "";
  private stream: MediaStream | null = null;
  private peers = new Map<string, Peer>();

  constructor(private net: Net) {}

  async enable() {
    if (this.enabled) return true;
    if (!navigator.mediaDevices?.getUserMedia) {
      this.error = "Mikrofon butuh HTTPS atau localhost (lihat README untuk LAN).";
      return false;
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      this.error = "Izin mikrofon ditolak.";
      return false;
    }
    this.enabled = true;
    this.error = "";
    this.apply();
    for (const m of this.net.room?.members ?? []) if (m.id !== this.net.id) this.addTracks(m.id);
    this.net.send("all", { k: "voice-on" });
    return true;
  }

  private apply() {
    this.stream?.getAudioTracks().forEach((t) => (t.enabled = this.talking || this.open));
  }
  setTalking(v: boolean) {
    this.talking = v;
    this.apply();
  }
  toggleOpen() {
    this.open = !this.open;
    this.apply();
  }

  private peer(id: string) {
    let p = this.peers.get(id);
    if (p) return p;
    const pc = new RTCPeerConnection({ iceServers: [] }); // LAN: host candidates are enough
    const audio = new Audio();
    audio.autoplay = true;
    const peer: Peer = { pc, audio, polite: this.net.id > id, making: false };
    p = peer;
    this.peers.set(id, p);
    pc.onicecandidate = (e) => e.candidate && this.net.send(id, { k: "rtc", ice: e.candidate });
    pc.ontrack = (e) => {
      audio.srcObject = e.streams[0];
      audio.play().catch(() => {});
    };
    pc.onnegotiationneeded = async () => {
      try {
        peer.making = true;
        await pc.setLocalDescription();
        this.net.send(id, { k: "rtc", sdp: pc.localDescription });
      } finally {
        peer.making = false;
      }
    };
    return p;
  }

  private addTracks(id: string) {
    const p = this.peer(id);
    if (!this.stream) return;
    for (const t of this.stream.getAudioTracks()) if (!p.pc.getSenders().some((s) => s.track === t)) p.pc.addTrack(t, this.stream);
  }

  async signal(from: string, data: { k: string; sdp?: RTCSessionDescriptionInit; ice?: RTCIceCandidateInit }) {
    try {
      if (data.k === "voice-on") {
        if (this.enabled) {
          this.peers.get(from)?.pc.close();
          this.peers.delete(from);
          this.addTracks(from);
        }
        return;
      }
      const p = this.peer(from);
      if (data.sdp) {
        const collision = data.sdp.type === "offer" && (p.making || p.pc.signalingState !== "stable");
        if (collision && !p.polite) return;
        await p.pc.setRemoteDescription(data.sdp);
        if (data.sdp.type === "offer") {
          this.addTracks(from);
          await p.pc.setLocalDescription();
          this.net.send(from, { k: "rtc", sdp: p.pc.localDescription });
        }
      } else if (data.ice) await p.pc.addIceCandidate(data.ice);
    } catch (e) {
      console.warn("voice", e);
    }
  }

  /** Proximity attenuation: full volume within 8 m, fading to 25%. */
  spatial(distances: Record<string, number>) {
    for (const [id, p] of this.peers) {
      const d = distances[id] ?? 0;
      p.audio.volume = this.muted.has(id) ? 0 : Math.max(0, Math.min(1, this.volume * Math.max(0.25, 1 - Math.max(0, d - 8) / 50)));
    }
  }

  dispose() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.peers.forEach((p) => p.pc.close());
    this.peers.clear();
    this.enabled = false;
  }
}
