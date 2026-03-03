const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const { v4: uuidv4 } = require("uuid");
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*" },
});

const PORT = process.env.PORT || 3000;

// Serve static files
app.use(express.static(path.join(__dirname, "public")));

// Landing page
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// Create room API
app.get("/api/create-room", (req, res) => {
  const roomId = uuidv4().split("-")[0];
  res.json({ roomId });
});

// Room page
app.get("/room/:id", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "room.html"));
});

// Track rooms and participants
const rooms = new Map();

io.on("connection", (socket) => {
  console.log(`✅ User connected: ${socket.id}`);

  socket.on("join-room", ({ roomId, userName }) => {
    socket.join(roomId);
    socket.roomId = roomId;
    socket.userName = userName || "Anônimo";

    // Add to room tracking
    if (!rooms.has(roomId)) {
      rooms.set(roomId, new Map());
    }
    rooms.get(roomId).set(socket.id, {
      id: socket.id,
      userName: socket.userName,
      isMuted: false,
      isCameraOff: false,
    });

    // Notify existing users about the new peer
    socket.to(roomId).emit("user-joined", {
      userId: socket.id,
      userName: socket.userName,
    });

    // Send the new user the current participants
    const participants = [];
    rooms.get(roomId).forEach((user, id) => {
      if (id !== socket.id) {
        participants.push(user);
      }
    });
    socket.emit("existing-participants", participants);

    // Broadcast updated participant list
    broadcastParticipants(roomId);

    console.log(`👤 ${socket.userName} joined room ${roomId}`);
  });

  // WebRTC signaling
  socket.on("offer", ({ to, offer }) => {
    socket.to(to).emit("offer", {
      from: socket.id,
      userName: socket.userName,
      offer,
    });
  });

  socket.on("answer", ({ to, answer }) => {
    socket.to(to).emit("answer", {
      from: socket.id,
      answer,
    });
  });

  socket.on("ice-candidate", ({ to, candidate }) => {
    socket.to(to).emit("ice-candidate", {
      from: socket.id,
      candidate,
    });
  });

  // Chat messages
  socket.on("chat-message", ({ roomId, message }) => {
    io.to(roomId).emit("chat-message", {
      userId: socket.id,
      userName: socket.userName,
      message,
      timestamp: new Date().toISOString(),
    });
  });

  // Media state changes
  socket.on("media-state-change", ({ roomId, isMuted, isCameraOff }) => {
    if (rooms.has(roomId)) {
      const user = rooms.get(roomId).get(socket.id);
      if (user) {
        user.isMuted = isMuted;
        user.isCameraOff = isCameraOff;
      }
    }
    socket.to(roomId).emit("user-media-state", {
      userId: socket.id,
      isMuted,
      isCameraOff,
    });
  });

  // Screen sharing state
  socket.on("screen-share-started", ({ roomId }) => {
    socket.to(roomId).emit("user-screen-sharing", {
      userId: socket.id,
      userName: socket.userName,
      isSharing: true,
    });
  });

  socket.on("screen-share-stopped", ({ roomId }) => {
    socket.to(roomId).emit("user-screen-sharing", {
      userId: socket.id,
      userName: socket.userName,
      isSharing: false,
    });
  });

  // Disconnect
  socket.on("disconnect", () => {
    const { roomId, userName } = socket;
    if (roomId && rooms.has(roomId)) {
      rooms.get(roomId).delete(socket.id);
      if (rooms.get(roomId).size === 0) {
        rooms.delete(roomId);
      } else {
        broadcastParticipants(roomId);
      }
    }
    socket.to(roomId).emit("user-left", {
      userId: socket.id,
      userName,
    });
    console.log(
      `❌ ${userName || "User"} disconnected from ${roomId || "no room"}`,
    );
  });
});

function broadcastParticipants(roomId) {
  if (!rooms.has(roomId)) return;
  const participants = [];
  rooms.get(roomId).forEach((user) => {
    participants.push(user);
  });
  io.to(roomId).emit("participants-update", participants);
}

server.listen(PORT, () => {
  console.log(`\n🚀 MeetFlow is running at http://localhost:${PORT}\n`);
});
