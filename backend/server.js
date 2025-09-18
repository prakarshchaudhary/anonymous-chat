import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import dotenv from 'dotenv';

dotenv.config(); // load .env variables

const app = express();

// --- Middleware ---
app.use(cors()); // allow cross-origin requests
app.use(express.json()); // parse JSON payloads

// --- Simple health check route ---
app.get('/api/health', (req, res) => {
  res.send({ status: 'OK' });
});

// --- Create server and Socket.IO instance ---
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
});

// --- In-memory store for users and rooms ---
const rooms = {}; // { roomId: { socketId: publicKeyB64 } }

// --- Socket.IO connection ---
io.on('connection', (socket) => {
  console.log(`User connected: ${socket.id}`);

  // Join a room (default to 'global')
  const { room } = socket.handshake.query;
  const roomId = room || 'global';
  socket.join(roomId);

  if (!rooms[roomId]) rooms[roomId] = {};
  
  // Receive public key from client
  socket.on('publicKey', (pubKeyB64) => {
    rooms[roomId][socket.id] = pubKeyB64;

    // Send updated user list to all clients in the room
    io.to(roomId).emit('userList', rooms[roomId]);
  });

  // Receive encrypted message
  socket.on('message', ({ to, ciphertext }) => {
    if (to && rooms[roomId][to]) {
      // send only to specific user
      io.to(to).emit('message', { from: socket.id, ciphertext });
    } else {
      // broadcast to all in room except sender
      socket.to(roomId).emit('message', { from: socket.id, ciphertext });
    }
  });

  // Handle disconnect
  socket.on('disconnect', () => {
    console.log(`User disconnected: ${socket.id}`);
    if (rooms[roomId]) {
      delete rooms[roomId][socket.id];
      io.to(roomId).emit('userList', rooms[roomId]);
    }
  });
});

// --- Start server ---
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
