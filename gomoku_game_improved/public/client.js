// client.js
// This file implements the client‑side logic for the Gomoku game. It supports
// two modes: versus computer and versus a friend over the network via
// Socket.IO. The board is rendered as a 15×15 grid, and stones are placed
// by clicking on empty cells.

(() => {
  const boardElement = document.getElementById('board');
  const statusElement = document.getElementById('status');
  const resetButton = document.getElementById('reset');
  const vsComputerButton = document.getElementById('vsComputer');
  const vsFriendButton = document.getElementById('vsFriend');

  // Game variables
  const size = 15;
  let board = [];
  let currentColor = 'black';
  let myColor = null; // Only used in online mode
  let isOnline = false;
  let myTurn = false;
  let room = null;
  let socket = null;

  // Initialize an empty board data structure
  function initBoard() {
    board = [];
    for (let r = 0; r < size; r++) {
      const row = [];
      for (let c = 0; c < size; c++) {
        row.push(null);
      }
      board.push(row);
    }
  }

  // Render the 15×15 grid
  function renderBoard() {
    boardElement.innerHTML = '';
    boardElement.classList.remove('hidden');
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const cell = document.createElement('div');
        cell.classList.add('cell');
        cell.dataset.row = r;
        cell.dataset.col = c;
        boardElement.appendChild(cell);
      }
    }
  }

  // Reset UI and game state
  function resetGame() {
    initBoard();
    renderBoard();
    currentColor = 'black';
    myTurn = true;
    statusElement.textContent = '';
    resetButton.classList.remove('hidden');
  }

  // Place a stone on the board and update DOM
  function placeStone(row, col, color) {
    if (board[row][col]) return;
    board[row][col] = color;
    const index = row * size + col;
    const cell = boardElement.children[index];
    const stone = document.createElement('div');
    stone.classList.add('stone', color);
    cell.appendChild(stone);
  }

  // Check if placing a stone at (row, col) results in a win
  function checkWin(row, col, color) {
    // Helper to count consecutive stones in a direction
    function count(dirRow, dirCol) {
      let count = 0;
      let r = row + dirRow;
      let c = col + dirCol;
      while (
        r >= 0 && r < size && c >= 0 && c < size && board[r][c] === color
      ) {
        count++;
        r += dirRow;
        c += dirCol;
      }
      return count;
    }
    // Check four directions: horizontal, vertical, two diagonals
    const directions = [
      [0, 1],
      [1, 0],
      [1, 1],
      [1, -1],
    ];
    for (const [dr, dc] of directions) {
      const total = 1 + count(dr, dc) + count(-dr, -dc);
      if (total >= 5) return true;
    }
    return false;
  }

  /**
   * AI logic for selecting a move. This function employs a heuristic
   * evaluation to choose a strong move rather than selecting randomly.
   * It first checks for immediate wins or blocks, then evaluates every
   * available cell using pattern scoring: longer sequences with more open
   * ends receive higher scores. Blocking the opponent's threatening
   * sequences is also taken into account by adding a fraction of the
   * opponent's score to the candidate value. The move with the highest
   * score is chosen.
   */
  function computerMove() {
    // Check if there is an immediate winning move for the AI
    let move = findImmediateWin('white');
    if (!move) {
      // Check if the opponent has a winning move in the next turn; block it
      move = findImmediateWin('black');
    }
    // Evaluate all possible moves if no immediate win or block
    if (!move) {
      let bestScore = -Infinity;
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (!board[r][c]) {
            const score = evaluateMove(r, c);
            if (score > bestScore) {
              bestScore = score;
              move = { r, c };
            }
          }
        }
      }
    }
    if (move) {
      placeStone(move.r, move.c, 'white');
      if (checkWin(move.r, move.c, 'white')) {
        statusElement.textContent = '電腦勝利！';
        endGame();
        return;
      }
      currentColor = 'black';
      myTurn = true;
      statusElement.textContent = '輪到你下子。';
    }
  }

  /**
   * Evaluate a candidate move by summing pattern scores for both the AI
   * and the opponent. Higher scores correspond to more advantageous moves.
   * @param {number} row - Candidate row index
   * @param {number} col - Candidate column index
   * @returns {number} score
   */
  function evaluateMove(row, col) {
    // Discard already occupied positions
    if (board[row][col]) return -Infinity;
    // Score for AI (white) patterns
    const aiScore = evaluatePatterns(row, col, 'white');
    // Score for opponent (black) patterns – multiplied by a factor to
    // prioritise blocking when necessary
    const opponentScore = evaluatePatterns(row, col, 'black');
    // Combine scores with a weighting that favours our own advancement
    return aiScore + opponentScore * 0.8;
  }

  /**
   * Evaluate the board patterns for a specific colour if a stone were
   * placed at the given row and col. Patterns with more consecutive
   * stones and open ends yield higher scores.
   * @param {number} row
   * @param {number} col
   * @param {string} color - 'white' for AI, 'black' for opponent
   * @returns {number} The computed pattern score
   */
  function evaluatePatterns(row, col, color) {
    let totalScore = 0;
    // Four principal directions: horizontal, vertical, and two diagonals
    const directions = [
      [0, 1],
      [1, 0],
      [1, 1],
      [1, -1],
    ];

    // Temporarily set the stone
    board[row][col] = color;
    for (const [dr, dc] of directions) {
      // Count contiguous stones of the same colour in positive and negative directions
      let posCount = 0;
      let negCount = 0;
      let r = row + dr;
      let c = col + dc;
      while (
        r >= 0 && r < size && c >= 0 && c < size && board[r][c] === color
      ) {
        posCount++;
        r += dr;
        c += dc;
      }
      // Check if there is an open end beyond the contiguous sequence
      let openPos = 0;
      if (
        r >= 0 && r < size && c >= 0 && c < size && board[r][c] === null
      ) {
        openPos = 1;
      }
      // Negative direction
      r = row - dr;
      c = col - dc;
      while (
        r >= 0 && r < size && c >= 0 && c < size && board[r][c] === color
      ) {
        negCount++;
        r -= dr;
        c -= dc;
      }
      let openNeg = 0;
      if (
        r >= 0 && r < size && c >= 0 && c < size && board[r][c] === null
      ) {
        openNeg = 1;
      }
      const totalConsecutive = posCount + negCount;
      const openEnds = openPos + openNeg;
      // Assign scores based on pattern length and open ends
      let score = 0;
      // More than 4 in a row is an immediate win
      if (totalConsecutive >= 4) {
        score = 100000;
      } else if (totalConsecutive === 3) {
        // Four in a row when placing here
        if (openEnds === 2) score = 10000;
        else if (openEnds === 1) score = 1000;
      } else if (totalConsecutive === 2) {
        if (openEnds === 2) score = 500;
        else if (openEnds === 1) score = 100;
      } else if (totalConsecutive === 1) {
        if (openEnds === 2) score = 50;
        else if (openEnds === 1) score = 10;
      } else {
        // Single stone with no contiguous neighbours
        score = 1;
      }
      totalScore += score;
    }
    // Undo temporary placement
    board[row][col] = null;
    return totalScore;
  }

  // Find a move that will result in an immediate win for the specified colour
  function findImmediateWin(color) {
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!board[r][c]) {
          // Temporarily place the stone and check
          board[r][c] = color;
          const win = checkWin(r, c, color);
          board[r][c] = null;
          if (win) return { r, c };
        }
      }
    }
    return null;
  }

  // End the game by disabling clicks and showing reset
  function endGame() {
    myTurn = false;
    boardElement.classList.add('game-over');
    resetButton.classList.remove('hidden');
  }

  // Event handler for board clicks
  function onCellClick(event) {
    const cell = event.target.closest('.cell');
    if (!cell) return;
    const row = parseInt(cell.dataset.row, 10);
    const col = parseInt(cell.dataset.col, 10);
    if (board[row][col]) return; // occupied

    // In online mode, ensure it's the player's turn and correct colour
    if (isOnline) {
      if (!myTurn) return;
      placeStone(row, col, myColor);
      if (checkWin(row, col, myColor)) {
        statusElement.textContent = '你贏了！';
        socket.emit('makeMove', { room, row, col, color: myColor });
        endGame();
        return;
      }
      socket.emit('makeMove', { room, row, col, color: myColor });
      myTurn = false;
      statusElement.textContent = '對方思考中...';
      return;
    }

    // Offline mode (versus computer)
    if (!myTurn) return;
    placeStone(row, col, 'black');
    if (checkWin(row, col, 'black')) {
      statusElement.textContent = '你贏了！';
      endGame();
      return;
    }
    currentColor = 'white';
    myTurn = false;
    statusElement.textContent = '電腦思考中...';
    // Delay to simulate thinking
    setTimeout(() => {
      computerMove();
    }, 500);
  }

  // Set up event listeners for user interactions
  function setupEventListeners() {
    boardElement.addEventListener('click', onCellClick);
    resetButton.addEventListener('click', () => {
      if (isOnline && socket) {
        // Reset online match by refreshing the page
        window.location.reload();
      } else {
        resetGame();
      }
    });
    vsComputerButton.addEventListener('click', () => {
      startVsComputer();
    });
    vsFriendButton.addEventListener('click', () => {
      startVsFriend();
    });
  }

  // Start a game versus the computer
  function startVsComputer() {
    isOnline = false;
    myColor = 'black';
    vsComputerButton.disabled = true;
    vsFriendButton.disabled = true;
    resetGame();
    statusElement.textContent = '輪到你下子。';
  }

  // Start a game versus a friend online
  function startVsFriend() {
    isOnline = true;
    vsComputerButton.disabled = true;
    vsFriendButton.disabled = true;
    statusElement.textContent = '正在連接伺服器...';
    // Establish socket connection
    socket = io();
    // Wait for events from the server
    socket.on('waiting', () => {
      statusElement.textContent = '已加入等待隊列，等待對手加入...';
    });
    socket.on('playerAssignment', (data) => {
      myColor = data.color;
      room = data.room;
      myTurn = myColor === 'black';
    });
    socket.on('startGame', () => {
      resetGame();
      if (myTurn) {
        statusElement.textContent = '對手已加入，比賽開始！輪到你下子。';
      } else {
        statusElement.textContent = '對手已加入，比賽開始！對方先行。';
      }
    });
    socket.on('moveMade', ({ row, col, color }) => {
      placeStone(row, col, color);
      // If the move was made by opponent, switch turn
      if (color !== myColor) {
        // Check if opponent just won
        if (checkWin(row, col, color)) {
          statusElement.textContent = '對方勝利！';
          endGame();
          return;
        }
        myTurn = true;
        statusElement.textContent = '輪到你下子。';
      } else {
        // Our move has been relayed back; wait for opponent
        myTurn = false;
        statusElement.textContent = '對方思考中...';
      }
    });
    socket.on('opponentLeft', () => {
      statusElement.textContent = '對手離開了遊戲。';
      endGame();
    });
  }

  // Initialize the interface on page load
  function init() {
    initBoard();
    renderBoard();
    setupEventListeners();
  }

  // Start the app
  init();
})();