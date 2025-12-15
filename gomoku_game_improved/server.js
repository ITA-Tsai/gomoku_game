const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

// Create Express application and HTTP server
const app = express();
const server = http.createServer(app);
// Initialise Socket.IO on the server
const io = new Server(server);

// Serve static files from the public directory
app.use(express.static('public'));

/**
 * The server pairs connecting players into rooms for a head‑to‑head match.
 * A simple matchmaking queue is implemented by keeping track of a single
 * waiting socket. When a second player connects they are matched together
 * and both are informed of their assigned colour (black goes first). The
 * server itself does not enforce game rules – the clients maintain board
 * state – but all moves are relayed through the server so both players
 * stay in sync.
 */
let waitingPlayer = null;

io.on('connection', (socket) => {
  console.log('A user connected', socket.id);
  // Attempt to pair this socket with a waiting player if available
  if (waitingPlayer) {
    // Create a unique room name based on both socket IDs
    const room = `room-${waitingPlayer.id}-${socket.id}`;
    // Join both sockets to the room
    socket.join(room);
    waitingPlayer.join(room);
    // Assign colours: the first player in the room (waitingPlayer) plays white
    // and the second (current socket) plays black. Black always makes the
    // opening move in Gomoku.
    socket.emit('playerAssignment', { color: 'black', room });
    waitingPlayer.emit('playerAssignment', { color: 'white', room });
    // Notify both clients that the match has started
    io.to(room).emit('startGame');
    // Clear waiting player
    waitingPlayer = null;
  } else {
    // No one is waiting – put this socket in the queue
    waitingPlayer = socket;
    // Inform the client that it is waiting for an opponent
    socket.emit('waiting');
  }

  /**
   * Listen for moves from clients. Each move contains the row, column,
   * colour and room information. Relay the move to the other client in
   * the same room. The clients are responsible for validating turns and
   * checking win conditions.
   */
  socket.on('makeMove', (data) => {
    const { room, row, col, color } = data;
    if (!room) return;
    // Broadcast the move to everyone in the room (including the sender).
    io.to(room).emit('moveMade', { row, col, color });
  });

  // Handle disconnections. If a waiting player disconnects they are
  // removed from the queue. If someone disconnects mid‑game a
  // 'opponentLeft' event is emitted to inform the remaining player.
  socket.on('disconnect', () => {
    console.log('User disconnected', socket.id);
    if (waitingPlayer && waitingPlayer.id === socket.id) {
      waitingPlayer = null;
    } else {
      // Find any rooms the socket was part of and notify the other players
      const rooms = Array.from(socket.rooms).filter((r) => r.startsWith('room-'));
      rooms.forEach((room) => {
        socket.to(room).emit('opponentLeft');
      });
    }
  });
});

// Start the server on the specified port or default to 3000
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Gomoku server running on port ${PORT}`);
});