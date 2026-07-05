// 22phy oda senkron sunucusu.
// Tek işi var: her oda kodu için gönderilen JSON'u bellekte tutmak,
// istenince geri vermek. kvdb.io'nun yerini alıyor - aynı basit
// GET/POST mantığı, ama kendi sunucumuz olduğu için istek sınırı yok.

const http = require('http');

const rooms = new Map(); // roomCode -> { json: string, updatedAt: number }
const PORT = process.env.PORT || 3000;

function send(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const parts = url.pathname.split('/').filter(Boolean); // e.g. ['room', '12345']

  if (req.method === 'OPTIONS') return send(res, 204, '');

  if (url.pathname === '/') {
    return send(res, 200, JSON.stringify({ ok: true, rooms: rooms.size, uptimeSec: Math.floor(process.uptime()) }));
  }

  if (parts[0] === 'room' && parts[1]) {
    const code = parts[1];

    if (req.method === 'GET') {
      const entry = rooms.get(code);
      if (!entry) return send(res, 404, JSON.stringify({ error: 'not found' }));
      return send(res, 200, entry.json);
    }

    if (req.method === 'POST') {
      let body = '';
      let tooBig = false;
      req.on('data', (chunk) => {
        body += chunk;
        if (body.length > 500000) { // 500KB safety cap per room
          tooBig = true;
          req.destroy();
        }
      });
      req.on('end', () => {
        if (tooBig) return;
        try {
          JSON.parse(body); // just validate it's real JSON
          rooms.set(code, { json: body, updatedAt: Date.now() });
          return send(res, 200, JSON.stringify({ ok: true }));
        } catch (e) {
          return send(res, 400, JSON.stringify({ error: 'invalid json' }));
        }
      });
      return;
    }
  }

  send(res, 404, JSON.stringify({ error: 'not found' }));
});

// Housekeeping: drop rooms nobody has touched in hours so memory doesn't grow forever.
setInterval(() => {
  const cutoff = Date.now() - 6 * 60 * 60 * 1000; // 6 saat
  for (const [code, entry] of rooms) {
    if (entry.updatedAt < cutoff) rooms.delete(code);
  }
}, 30 * 60 * 1000);

server.listen(PORT, () => console.log(`22phy room server listening on port ${PORT}`));
