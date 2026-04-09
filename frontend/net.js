(function initNetModule() {
  const COLORS = ["red", "blue", "green", "yellow", "purple"];
  const CLIENT = {
    CREATE_ROOM: "create_room",
    JOIN_ROOM: "join_room",
    START_MATCH: "start_match",
    SELECT_COLOR: "select_color",
    FLAP: "flap",
    STATE_UPDATE: "state_update",
    PLAYER_DEAD: "player_dead"
  };
  const SERVER = {
    ROOM_CREATED: "room_created",
    ROOM_JOINED: "room_joined",
    ROOM_READY: "room_ready",
    START_MATCH: "start_match",
    PLAYER_UPDATE: "player_update",
    PLAYER_LEFT: "player_left",
    MATCH_RESULT: "match_result",
    ERROR: "error"
  };

  const playWithFriendBtn = document.getElementById("playWithFriendBtn");
  const joinRoomBtn = document.getElementById("joinRoomBtn");
  const roomCodeInput = document.getElementById("roomCodeInput");
  const inviteWrap = document.getElementById("inviteWrap");
  const inviteLinkInput = document.getElementById("inviteLinkInput");
  const copyInviteBtn = document.getElementById("copyInviteBtn");
  const startMatchBtn = document.getElementById("startMatchBtn");
  const loadingSpinner = document.getElementById("loadingSpinner");
  const lobbyStatus = document.getElementById("lobbyStatus");
  const roomCodeText = document.getElementById("roomCodeText");
  const colorPicker = document.getElementById("colorPicker");
  const lobby = document.getElementById("lobby");
  const hud = document.getElementById("hud");
  const selfScore = document.getElementById("selfScore");
  const oppScore = document.getElementById("oppScore");
  const countdown = document.getElementById("countdown");
  const result = document.getElementById("result");
  const resultTitle = document.getElementById("resultTitle");
  const resultText = document.getElementById("resultText");
  const backToLobbyBtn = document.getElementById("backToLobbyBtn");

  let ws = null;
  let playerId = null;
  let roomCode = "";
  let hostId = null;
  let selectedColor = COLORS[0];
  let players = [];
  let pendingAutoJoinRoomCode = "";
  let isLoadingJoin = false;

  function connect() {
    const wsProtocol = window.location.protocol === "https:" ? "wss" : "ws";
    ws = new WebSocket(`${wsProtocol}://${window.location.host}`);
    ws.onopen = () => {
      setStatus("Connected.");
      if (pendingAutoJoinRoomCode) {
        send(CLIENT.JOIN_ROOM, { roomCode: pendingAutoJoinRoomCode });
        setStatus(`Joining room ${pendingAutoJoinRoomCode}...`);
      }
    };
    ws.onmessage = (event) => {
      let msg = null;
      try {
        msg = JSON.parse(event.data);
      } catch (error) {
        return;
      }
      handleServerEvent(msg.type, msg.payload || {});
    };
    ws.onclose = () => {
      setJoinLoading(false);
      setStatus("Disconnected. Refresh to reconnect.");
    };
  }

  function send(type, payload = {}) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ type, payload }));
  }

  function setStatus(text) {
    lobbyStatus.textContent = text;
  }

  function setJoinLoading(loading, statusText) {
    isLoadingJoin = loading;
    if (statusText) setStatus(statusText);
    loadingSpinner.classList.toggle("hidden", !loading);
    playWithFriendBtn.disabled = loading;
    joinRoomBtn.disabled = loading;
    roomCodeInput.disabled = loading;
    copyInviteBtn.disabled = loading;
    if (loading) {
      joinRoomBtn.textContent = "Joining...";
    } else {
      joinRoomBtn.textContent = "Join Room";
    }
  }

  function renderColorPicker() {
    colorPicker.innerHTML = "";
    for (const color of COLORS) {
      const btn = document.createElement("button");
      btn.className = "color-dot" + (color === selectedColor ? " active" : "");
      btn.style.background = color;
      btn.title = color;
      btn.addEventListener("click", () => {
        selectedColor = color;
        renderColorPicker();
        send(CLIENT.SELECT_COLOR, { color });
      });
      colorPicker.appendChild(btn);
    }
  }

  function getMe() {
    return players.find((p) => p.playerId === playerId) || null;
  }

  function getOpponent() {
    return players.find((p) => p.playerId !== playerId) || null;
  }

  function refreshScores() {
    const me = getMe();
    const op = getOpponent();
    selfScore.textContent = `You: ${me ? me.score : 0}`;
    oppScore.textContent = `Opponent: ${op ? op.score : 0}`;
  }

  function showGameUi() {
    lobby.classList.add("hidden");
    result.classList.add("hidden");
    hud.classList.remove("hidden");
    window.FlappyGame.showCanvas(true);
  }

  function backToLobby() {
    lobby.classList.remove("hidden");
    hud.classList.add("hidden");
    result.classList.add("hidden");
    window.FlappyGame.showCanvas(false);
    roomCode = "";
    hostId = null;
    players = [];
    playerId = null;
    roomCodeText.textContent = "";
    setStatus("Create or join a room.");
    inviteWrap.classList.add("hidden");
    startMatchBtn.classList.add("hidden");
    inviteLinkInput.value = "";
    roomCodeInput.value = "";
    setJoinLoading(false);
    window.history.replaceState({}, "", window.location.pathname);
  }

  function buildInviteLink(code) {
    const url = new URL(window.location.href);
    url.search = "";
    url.hash = "";
    url.searchParams.set("room", code);
    return url.toString();
  }

  function updateHostControls() {
    const isHost = playerId && hostId && playerId === hostId;
    const fullRoom = players.length === 2;
    startMatchBtn.classList.toggle("hidden", !isHost);
    startMatchBtn.disabled = !fullRoom;
    if (isHost && !fullRoom) {
      startMatchBtn.textContent = "Waiting for friend...";
    } else {
      startMatchBtn.textContent = "Start Match";
    }
  }

  function runCountdown(startTime) {
    const timer = setInterval(() => {
      const diff = startTime - Date.now();
      if (diff <= 0) {
        countdown.textContent = "Go!";
        clearInterval(timer);
        return;
      }
      countdown.textContent = `Starts in ${Math.ceil(diff / 1000)}`;
    }, 100);
  }

  function handleStart(payload) {
    players = payload.players || players;
    hostId = payload.hostId || hostId;
    const me = getMe();
    const op = getOpponent();
    showGameUi();
    refreshScores();
    runCountdown(payload.startTime);
    window.FlappyGame.resetForMatch({
      seed: payload.seed,
      startTime: payload.startTime,
      selfColor: me ? me.color : selectedColor,
      opponentColor: op ? op.color : "blue"
    });
  }

  function handlePlayerUpdate(payload) {
    if (payload.hostId) hostId = payload.hostId;
    if (Array.isArray(payload.players)) {
      players = payload.players;
      const me = getMe();
      const op = getOpponent();
      if (me) window.FlappyGame.setSelfScore(me.score);
      if (op) {
        const state = { score: op.score, alive: op.alive, color: op.color };
        if (payload.positions && payload.positions[op.playerId]) {
          state.y = payload.positions[op.playerId].y;
        }
        if (payload.flapBy === op.playerId) state.flapped = true;
        window.FlappyGame.setOpponentState(state);
      }
      refreshScores();
      updateHostControls();
    }
  }

  function handleResult(payload) {
    const me = getMe();
    const didWin = payload.winnerId && me && payload.winnerId === me.playerId;
    const draw = !payload.winnerId;
    resultTitle.textContent = draw ? "Draw" : didWin ? "You Win" : "You Lose";
    resultText.textContent = `Final score: ${me ? me.score : 0}`;
    hud.classList.add("hidden");
    window.FlappyGame.showCanvas(false);
    result.classList.remove("hidden");
  }

  function handleServerEvent(type, payload) {
    switch (type) {
      case SERVER.ROOM_CREATED:
      case SERVER.ROOM_JOINED:
        setJoinLoading(false);
        pendingAutoJoinRoomCode = "";
        roomCode = payload.roomCode || roomCode;
        hostId = payload.hostId || hostId;
        playerId = payload.player ? payload.player.playerId : playerId;
        roomCodeText.textContent = roomCode ? `Room: ${roomCode}` : "";
        setStatus("Room ready. Share link and wait for friend.");
        inviteWrap.classList.remove("hidden");
        inviteLinkInput.value = buildInviteLink(roomCode);
        players = payload.player ? [payload.player] : players;
        updateHostControls();
        send(CLIENT.SELECT_COLOR, { color: selectedColor });
        return;
      case SERVER.ROOM_READY:
        setStatus("Both players joined. Host can start the match.");
        if (payload.hostId) hostId = payload.hostId;
        if (Array.isArray(payload.players)) {
          players = payload.players;
          refreshScores();
        }
        updateHostControls();
        return;
      case SERVER.START_MATCH:
        handleStart(payload);
        return;
      case SERVER.PLAYER_UPDATE:
        handlePlayerUpdate(payload);
        return;
      case SERVER.PLAYER_LEFT:
        if (payload.hostId) hostId = payload.hostId;
        if (Array.isArray(payload.players)) players = payload.players;
        setStatus("Opponent left. Wait for friend or create a new room.");
        updateHostControls();
        return;
      case SERVER.MATCH_RESULT:
        handleResult(payload);
        return;
      case SERVER.ERROR:
        setJoinLoading(false);
        pendingAutoJoinRoomCode = "";
        setStatus(payload.message || "Server error.");
        return;
      default:
        return;
    }
  }

  playWithFriendBtn.addEventListener("click", () => send(CLIENT.CREATE_ROOM));
  joinRoomBtn.addEventListener("click", () => {
    const code = roomCodeInput.value.trim().toUpperCase();
    if (!code) {
      setStatus("Enter a room code.");
      return;
    }
    setJoinLoading(true, `Joining room ${code}...`);
    send(CLIENT.JOIN_ROOM, { roomCode: code });
  });
  copyInviteBtn.addEventListener("click", async () => {
    if (!inviteLinkInput.value) return;
    try {
      await navigator.clipboard.writeText(inviteLinkInput.value);
      setStatus("Invite link copied.");
    } catch (error) {
      setStatus("Could not copy automatically. Copy manually.");
    }
  });
  startMatchBtn.addEventListener("click", () => send(CLIENT.START_MATCH));
  backToLobbyBtn.addEventListener("click", backToLobby);

  renderColorPicker();
  const roomFromUrl = new URLSearchParams(window.location.search).get("room");
  if (roomFromUrl) {
    pendingAutoJoinRoomCode = roomFromUrl.toUpperCase();
    roomCodeInput.value = pendingAutoJoinRoomCode;
    setJoinLoading(true, "Invite detected. Auto-joining room...");
  } else {
    setJoinLoading(false);
  }
  connect();

  window.FlappyNet = {
    sendFlap() {
      send(CLIENT.FLAP);
    },
    sendState(data) {
      send(CLIENT.STATE_UPDATE, data);
    },
    sendDead(score) {
      send(CLIENT.PLAYER_DEAD, { score });
    }
  };
})();
