const http = require("http");
const WebSocket = require("ws");
const { WebcastPushConnection } = require("tiktok-live-connector");

const port = process.env.PORT || 8080;

const server = http.createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Teahouse Relay Server Running");
});

const wss = new WebSocket.Server({ server });

let tiktokConn = null;
let currentUser = "";

function broadcast(obj) {
  const msg = JSON.stringify(obj);
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  });
}

function connectTikTok(username) {
  const cleanUser = String(username || "").trim().replace(/^@+/, "");
  if (!cleanUser) return;
  if (tiktokConn && currentUser === cleanUser) return;

  if (tiktokConn) {
    try { tiktokConn.disconnect(); } catch (_) {}
    tiktokConn = null;
  }

  currentUser = cleanUser;
  tiktokConn = new WebcastPushConnection(cleanUser, {
    processInitialData: false,
    enableExtendedGiftInfo: true
  });

  tiktokConn.connect()
    .then((state) => {
      console.log(`Connected to @${cleanUser} (roomId: ${state.roomId})`);
      broadcast({ type: "status", message: `@${cleanUser} Live ချိတ်ဆက်ပြီးပါပြီ` });
    })
    .catch((err) => {
      console.error("TikTok connect error:", err.message);
      currentUser = "";
    });

  tiktokConn.on("chat", (data) => {
    broadcast({
      type: "comment",
      username: data.nickname || data.uniqueId,
      comment: data.comment
    });
  });

  tiktokConn.on("gift", (data) => {
    if (data.giftType === 1 && !data.repeatEnd) return;
    broadcast({
      type: "gift",
      username: data.nickname || data.uniqueId,
      giftName: data.giftName
    });
  });

  tiktokConn.on("member", (data) => {
    broadcast({
      type: "join",
      username: data.nickname || data.uniqueId
    });
  });

  tiktokConn.on("follow", (data) => {
    broadcast({
      type: "follow",
      username: data.nickname || data.uniqueId
    });
  });
}

wss.on("connection", (ws, req) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const userParam = url.searchParams.get("user");
    if (userParam) connectTikTok(userParam);
  } catch (_) {}

  ws.on("message", (data) => {
    const rawStr = data.toString();

    // Relay raw messages to all connected clients as before
    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(rawStr);
      }
    });

    // Also handle join_live requests to connect TikTok Live
    try {
      const parsed = JSON.parse(rawStr);
      if (parsed && parsed.type === "join_live" && parsed.username) {
        connectTikTok(parsed.username);
      }
    } catch (_) {}
  });
});

server.listen(port, () => {
  console.log("Relay running on port " + port);
});