const http = require("http");
const WebSocket = require("ws");
const { TikTokLiveConnection, WebcastEvent } = require("tiktok-live-connector");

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
function handleChatEvent(data) {
  const user =
    (data && data.user && (data.user.nickname || data.user.uniqueId)) ||
    data?.nickname ||
    data?.uniqueId ||
    "Viewer";

  const comment =
    (data &&
      (data.comment ||
        data.content ||
        data.text ||
        data.message ||
        data.msgContent ||
        (data.common && (data.common.defaultStr || data.common.text)))) ||
    "";

  console.log("CHAT RECEIVED:", user, "->", JSON.stringify(comment));
  if (!comment) {
    console.log("RAW CHAT DATA:", JSON.stringify(data).slice(0, 1500));
  }

  broadcast({
    type: "comment",
    username: user,
    comment: comment
  });
}

function connectTikTok(username) {
  const cleanUser = String(username || "").trim().replace(/^@+/, "");
  if (!cleanUser) return;
  if (tiktokConn && currentUser === cleanUser) return;

  if (tiktokConn) {
    try {
      tiktokConn.disconnect();
    } catch (_) {}
    tiktokConn = null;
  }

  currentUser = cleanUser;
  tiktokConn = new TikTokLiveConnection(cleanUser, {
    processInitialData: false,
    enableExtendedGiftInfo: false
  });

  tiktokConn
    .connect()
    .then((state) => {
      console.log(`Connected to @${cleanUser} (roomId: ${state.roomId})`);
      broadcast({
        type: "status",
        message: `@${cleanUser} Live ချိတ်ဆက်ပြီးပါပြီ`
      });
    })
    .catch((err) => {
      console.error("TikTok connect error:", err && err.message ? err.message : err);
      currentUser = "";
    });

  if (WebcastEvent && WebcastEvent.CHAT) {
    tiktokConn.on(WebcastEvent.CHAT, handleChatEvent);
  }
  tiktokConn.on("chat", handleChatEvent);

  tiktokConn.on("gift", (data) => {
    if (data && data.giftType === 1 && !data.repeatEnd) return;
    const giftUser =
      (data && data.user && (data.user.nickname || data.user.uniqueId)) ||
      data?.nickname ||
      data?.uniqueId ||
      "Viewer";
    const giftName = (data && data.gift && data.gift.giftName) || data?.giftName || "";
    const repeatCount = (data && data.repeatCount) || 1;

    console.log("GIFT RECEIVED:", giftUser, "->", giftName, "x" + repeatCount);

    broadcast({
      type: "gift",
      username: giftUser,
      giftName: giftName,
      repeatCount: repeatCount
    });
  });
}

wss.on("connection", (ws) => {
  ws.on("message", (data) => {
    const rawStr = data.toString();

    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(rawStr);
      }
    });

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
