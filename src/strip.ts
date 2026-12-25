// The strip: the time until noon laid out left to right, with every pass you have made through it.
import { HZ, clock, type Sim } from './sim'

export class Strip {
  c = document.getElementById('strip') as HTMLCanvasElement; g = this.c.getContext('2d')!
  pad = 34; w = 0; h = 104; hover = -1
  x(t: number, N: number) { return this.pad + (this.w - 2 * this.pad) * t / N }
  tickAt(px: number, N: number) { return Math.max(0, Math.min(N, (px - this.pad) / (this.w - 2 * this.pad) * N)) }
  draw(s: Sim, tf: number, inv: boolean, real: number, peek: boolean) {
    const pr = Math.min(2, devicePixelRatio), g = this.g; this.w = innerWidth
    if (this.c.width !== Math.round(this.w * pr)) { this.c.width = Math.round(this.w * pr); this.c.height = this.h * pr }
    g.setTransform(pr, 0, 0, pr, 0, 0)
    const bg = inv ? '#fff3d0' : '#2b1633', fg = inv ? '#2b1633' : '#fff3d0', red = '#ff4a33', cy = inv ? '#0094ab' : '#19d3ec', debt = '#ff2f8e'
    g.fillStyle = bg; g.fillRect(0, 0, this.w, this.h)
    const N = s.N, X = (t: number) => this.x(t, N), y0 = 34, y1 = this.h - 24
    g.font = '600 13px Saira, sans-serif'; g.textBaseline = 'middle'
    for (let q = 0; q <= s.L.T; q++) { const big = (q - s.noon / HZ) % 5 === 0; g.fillStyle = fg; g.globalAlpha = big ? .55 : .25; g.fillRect(X(q * HZ) - .5, y1 + 2, 1, big ? 7 : 4) }
    g.globalAlpha = .9; g.fillStyle = fg
    const labs: [number, CanvasTextAlign][] = [[0, 'left'], [N, 'right']]
    for (let t = s.noon % (10 * HZ); t < N; t += 10 * HZ) if (t > 0 && (t === s.noon || (X(t) - X(0) > 100 && X(N) - X(t) > 100 && Math.abs(X(t) - X(s.noon)) > 90))) labs.push([t, 'center'])
    for (const [t, a] of labs) { g.textAlign = a; g.fillText(clock(t, s.noon), a === 'left' ? X(0) : a === 'right' ? X(N) : X(t), this.h - 8) }
    g.globalAlpha = 1; g.fillRect(X(s.noon) - (s.noon === N ? 0 : s.noon ? 2 : 4), y0 - 14, 4, y1 - y0 + 18)      // noon

    // scheduled things
    for (const [id, iv] of Object.entries(s.L.sched ?? {})) if (id !== 'E') for (const [a, b] of iv) {      // the entrance goes with the shutter
      const xa = X(a * HZ), xb = X(b * HZ)
      g.fillStyle = fg; g.globalAlpha = .13; g.fillRect(xa, y0 - 8, xb - xa, y1 - y0 + 10); g.globalAlpha = .8
      g.textAlign = 'left'; const lab = s.L.schedName?.[id] ?? 'shutter open'; if (xb - xa > g.measureText(lab).width + 12) g.fillText(lab, xa + 6, y1 - 7); g.globalAlpha = 1
    }
    if (s.blastTiles.length) { const x = X(s.blastTick()); g.fillStyle = red; g.fillRect(x - 1.5, y0 - 8, 3, y1 - y0 + 10); g.textAlign = 'left'; g.fillText('blast', x + 6, y1 - 7) }

    // every pass
    const segs = [...s.ghosts, ...s.segs], rh = Math.min(15, (y1 - y0 - 8) / Math.max(3, segs.length)); let last: [number, number] | null = null
    segs.forEach((q, i) => {
      const a = X(q.from), b = X(q.frames[q.frames.length - 1].t), y = y0 + 4 + i * rh, ghost = i < s.ghosts.length
      g.strokeStyle = q.dir === 1 ? red : cy; g.lineWidth = 4; g.lineCap = 'butt'; g.globalAlpha = 1
      if (last && !ghost) { g.beginPath(); g.moveTo(last[0], last[1]); g.lineTo(a, y); g.lineWidth = 2; g.strokeStyle = fg; g.stroke(); g.strokeStyle = q.dir === 1 ? red : cy; g.lineWidth = 4 }
      g.beginPath(); g.moveTo(a, y); g.lineTo(b, y); g.stroke()
      if (i === segs.length - 1) { g.fillStyle = g.strokeStyle; g.beginPath(); g.moveTo(b + q.dir * 9, y); g.lineTo(b, y - 6); g.lineTo(b, y + 6); g.fill() }
      last = ghost ? null : [b, y]
    })

    // debts: a gap in the past, waiting to be filled
    let end = -1
    for (const d of [...s.debts].sort((a, b) => a.t0 - b.t0)) {
      if (d.t1 - d.t0 < 3 || (d.paid === d.need && s.L.stranger)) continue
      const ok = d.paid >= d.need, fresh = !!s.L.due && !s.seenOpen(d), a = X(d.t0) - 2, w = Math.max(9, X(d.t1) - X(d.t0) + 4), y = 14
      g.fillStyle = debt; g.globalAlpha = ok ? .35 : fresh ? .8 : .65 + .35 * Math.sin(real * 6)
      if (ok) g.fillRect(a, y, w, 13); else { g.lineWidth = 2; g.strokeStyle = debt; g.strokeRect(a + 1, y + 1, w - 2, 11); { const f = w * d.paid / d.need; g.fillRect(d.dir === 1 ? a + w - f : a, y, f, 13) }      // from the side it is held from
     ; g.globalAlpha = .28; g.fillRect(a, y, w, y1 - y) }
      g.globalAlpha = 1; g.fillStyle = fg; g.textAlign = 'left'
      const lab = s.doors[d.door].id + (ok ? ' held' : fresh ? ' open' : ' owed'), next = s.debts.some(o => o !== d && o.t1 - o.t0 >= 3 && X(o.t0) > a + w - 4 && X(o.t0) < a + w + 10 + g.measureText(lab).width)
      if (!next && a + w + 5 > end) { g.fillText(lab, a + w + 5, y + 7); end = a + w + 5 + g.measureText(lab).width }      // neighbours share the last one's name
    }
    // now
    const x = X(tf); g.fillStyle = fg; g.fillRect(x - 1, 6, 2, y1 - 2); g.beginPath(); g.arc(x, 7, 5, 0, 7); g.fill()
    if (peek) { g.textAlign = x > this.w - 150 ? 'right' : 'left'; g.fillText(clock(tf, s.noon, true), x + (x > this.w - 150 ? -10 : 10), 34) }
  }
}
