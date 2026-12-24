import Peer from 'peerjs';

// Host-Authoritative WebRTC Online Lobbies & Private Parties (PeerJS)
export const PUBLIC_LOBBIES = ['PUB1', 'PUB2', 'PUB3', 'PUB4'];

export class PartyManager {
  constructor(callbacks) {
    this.cb = callbacks; // { onStatus, onPeerPose, onWorldSnapshot, onStartMatch, onPlayers }
    this.peer = null;
    this.conns = new Map();
    this.isHost = false;
    this.roomCode = null;
    this.players = [];
    this.myName = 'Player';
    this.myTeam = 'blue';
  }

  _genCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = '';
    for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }

  leave() {
    for (const c of this.conns.values()) { try { c.close(); } catch {} }
    this.conns.clear();
    if (this.peer) { try { this.peer.destroy(); } catch {} this.peer = null; }
    this.roomCode = null;
    this.isHost = false;
    this.players = [];
    this.cb.onStatus?.('Offline (Solo)');
    this.cb.onPlayers?.([]);
  }

  createParty(name = 'Host', forcedCode = null) {
    this.leave();
    this.isHost = true;
    this.myName = name || 'Host';
    this.myTeam = 'blue';
    this.roomCode = forcedCode || this._genCode();
    const peerId = `eurobot27-v5-${this.roomCode}`;
    this.cb.onStatus?.(`Opening lobby ${this.roomCode}...`);

    this.peer = new Peer(peerId, { debug: 0 });
    this.peer.on('open', () => {
      this.players = [{ id: peerId, name: this.myName, team: 'blue' }];
      this.cb.onStatus?.(`Lobby ${this.roomCode} OPEN (Host • Blue)`);
      this.cb.onPlayers?.(this.players);
    });
    this.peer.on('connection', (conn) => this._wireConn(conn));
    this.peer.on('error', (err) => {
      // If a public lobby ID is already taken, automatically join it as Guest!
      if (forcedCode && err.type === 'unavailable-id') {
        this.joinParty(forcedCode, 'Challenger');
      } else {
        this.cb.onStatus?.(`Lobby error: ${err.type || err.message}`);
      }
    });
    return this.roomCode;
  }

  joinOrHostPublic(slotCode, name = 'Player') {
    return this.createParty(name, slotCode);
  }

  joinParty(code, name = 'Guest') {
    this.leave();
    const clean = (code || '').trim().toUpperCase();
    if (clean.length < 3) return;
    this.isHost = false;
    this.myName = name || 'Guest';
    this.myTeam = 'yellow';
    this.roomCode = clean;
    this.cb.onStatus?.(`Joining lobby ${clean}...`);

    this.peer = new Peer(undefined, { debug: 0 });
    this.peer.on('open', () => {
      const hostId = `eurobot27-v5-${clean}`;
      const conn = this.peer.connect(hostId, { reliable: true });
      this._wireConn(conn);
      conn.on('open', () => {
        conn.send({ type: 'hello', name: this.myName, team: 'yellow' });
        this.cb.onStatus?.(`Joined Lobby ${clean} (Guest • Yellow)`);
      });
    });
    this.peer.on('error', (err) => this.cb.onStatus?.(`Join failed: ${err.type || err.message}`));
  }

  _wireConn(conn) {
    this.conns.set(conn.peer, conn);
    conn.on('data', (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'hello' && this.isHost) {
        const assignedTeam = this.players.some(p => p.team === 'yellow') ? 'spectator' : 'yellow';
        this.players = this.players.filter(p => p.id !== conn.peer);
        this.players.push({ id: conn.peer, name: msg.name || 'Guest', team: assignedTeam });
        this.broadcast({ type: 'roster', players: this.players });
        this.cb.onPlayers?.(this.players);
      } else if (msg.type === 'roster') {
        this.players = msg.players || [];
        this.cb.onPlayers?.(this.players);
      } else if (msg.type === 'start') {
        this.cb.onStartMatch?.(msg.mode);
      } else if (msg.type === 'pose') {
        this.cb.onPeerPose?.(conn.peer, msg);
        if (this.isHost) this.broadcast(msg, conn.peer);
      } else if (msg.type === 'world' && !this.isHost) {
        this.cb.onWorldSnapshot?.(msg);
      }
    });
    conn.on('close', () => {
      this.conns.delete(conn.peer);
      this.players = this.players.filter(p => p.id !== conn.peer);
      if (this.isHost) this.broadcast({ type: 'roster', players: this.players });
      this.cb.onPlayers?.(this.players);
    });
  }

  broadcast(data, exceptPeer = null) {
    for (const [id, c] of this.conns.entries()) {
      if (id !== exceptPeer && c.open) { try { c.send(data); } catch {} }
    }
  }

  isMultiplayer() { return this.conns.size > 0; }
  sendPose(poseData) { if (this.conns.size > 0) this.broadcast({ type: 'pose', ...poseData }); }
  sendWorldSnapshot(snap) { if (this.isHost && this.conns.size > 0) this.broadcast({ type: 'world', ...snap }); }
  broadcastStart(mode) { if (this.isHost) this.broadcast({ type: 'start', mode }); }

  getInviteUrl() {
    if (!this.roomCode) return '';
    const u = new URL(window.location.href);
    u.searchParams.set('party', this.roomCode);
    return u.toString();
  }
}
