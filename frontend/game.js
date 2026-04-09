(function initGameModule() {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const state = {
    running: false,
    seed: 1,
    startTime: 0,
    now: 0,
    score: 0,
    sentDead: false,
    pipes: [],
    nextPipeIndex: 0,
    lastStateSentAt: 0,
    opponent: {
      score: 0,
      alive: true,
      y: 220,
      color: "blue",
      flapFlashUntil: 0
    },
    self: {
      y: 220,
      velocityY: 0,
      radius: 12,
      color: "red",
      alive: true
    }
  };

  const physics = {
    gravity: 1200,
    flapImpulse: -360,
    pipeWidth: 56,
    pipeGap: 150,
    pipeSpacing: 180,
    scrollSpeed: 130
  };

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(320, Math.floor(rect.width));
    canvas.height = Math.max(420, Math.floor(rect.height));
  }

  function seededRandom(seed) {
    let x = Math.sin(seed) * 10000;
    return x - Math.floor(x);
  }

  function generatePipes() {
    state.pipes = [];
    for (let i = 0; i < 50; i += 1) {
      const gapCenter = 100 + seededRandom(state.seed + i * 17) * (canvas.height - 200);
      state.pipes.push({
        x: canvas.width + i * physics.pipeSpacing,
        scored: false,
        gapCenter
      });
    }
    state.nextPipeIndex = 0;
  }

  function resetForMatch({ seed, startTime, selfColor, opponentColor }) {
    resizeCanvas();
    state.seed = seed;
    state.startTime = startTime;
    state.running = true;
    state.score = 0;
    state.sentDead = false;
    state.lastStateSentAt = 0;
    state.self.y = canvas.height * 0.45;
    state.self.velocityY = 0;
    state.self.alive = true;
    state.self.color = selfColor;
    state.opponent.score = 0;
    state.opponent.alive = true;
    state.opponent.y = canvas.height * 0.45;
    state.opponent.color = opponentColor || "blue";
    generatePipes();
  }

  function flap() {
    if (!state.running || !state.self.alive) return;
    if (Date.now() < state.startTime) return;
    state.self.velocityY = physics.flapImpulse;
    if (window.FlappyNet) window.FlappyNet.sendFlap();
  }

  function update(dt) {
    const started = Date.now() >= state.startTime;
    if (!started) return;

    state.self.velocityY += physics.gravity * dt;
    state.self.y += state.self.velocityY * dt;

    for (const pipe of state.pipes) {
      pipe.x -= physics.scrollSpeed * dt;
    }

    if (state.nextPipeIndex < state.pipes.length) {
      const next = state.pipes[state.nextPipeIndex];
      if (next.x + physics.pipeWidth < canvas.width * 0.35) {
        if (!next.scored && state.self.alive) {
          next.scored = true;
          state.score += 1;
        }
        state.nextPipeIndex += 1;
      }
    }

    const topHit = state.self.y - state.self.radius < 0;
    const bottomHit = state.self.y + state.self.radius > canvas.height;
    let pipeHit = false;
    const birdX = canvas.width * 0.35;
    for (const pipe of state.pipes) {
      const inX = birdX + state.self.radius > pipe.x && birdX - state.self.radius < pipe.x + physics.pipeWidth;
      if (!inX) continue;
      const gapTop = pipe.gapCenter - physics.pipeGap / 2;
      const gapBottom = pipe.gapCenter + physics.pipeGap / 2;
      if (state.self.y - state.self.radius < gapTop || state.self.y + state.self.radius > gapBottom) {
        pipeHit = true;
        break;
      }
    }

    if ((topHit || bottomHit || pipeHit) && state.self.alive) {
      state.self.alive = false;
      if (!state.sentDead && window.FlappyNet) {
        state.sentDead = true;
        window.FlappyNet.sendDead(state.score);
      }
    }

    if (window.FlappyNet) {
      const now = Date.now();
      if (now - state.lastStateSentAt > 90) {
        state.lastStateSentAt = now;
        window.FlappyNet.sendState({
          score: state.score,
          alive: state.self.alive,
          y: state.self.y,
          velocityY: state.self.velocityY
        });
      }
    }
  }

  function drawPipe(pipe) {
    const gapTop = pipe.gapCenter - physics.pipeGap / 2;
    const gapBottom = pipe.gapCenter + physics.pipeGap / 2;
    ctx.fillStyle = "#2f9e44";
    ctx.fillRect(pipe.x, 0, physics.pipeWidth, gapTop);
    ctx.fillRect(pipe.x, gapBottom, physics.pipeWidth, canvas.height - gapBottom);
  }

  function drawBird(x, y, color, isGhost) {
    ctx.beginPath();
    ctx.fillStyle = color;
    ctx.globalAlpha = isGhost ? 0.55 : 1;
    ctx.arc(x, y, state.self.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function render() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#70c5ff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (const pipe of state.pipes) {
      if (pipe.x + physics.pipeWidth < 0) continue;
      if (pipe.x > canvas.width) continue;
      drawPipe(pipe);
    }

    drawBird(canvas.width * 0.35, state.self.y, state.self.color, false);
    drawBird(canvas.width * 0.22, state.opponent.y, state.opponent.color, true);

    if (!state.self.alive) {
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 20px sans-serif";
      ctx.fillText("You crashed", 16, 30);
    }
  }

  function loop(ts) {
    if (!state.now) state.now = ts;
    const dt = Math.min(0.05, (ts - state.now) / 1000);
    state.now = ts;
    if (state.running) {
      update(dt);
      render();
    }
    requestAnimationFrame(loop);
  }

  function setOpponentState(payload) {
    if (!payload) return;
    if (typeof payload.score === "number") state.opponent.score = payload.score;
    if (typeof payload.alive === "boolean") state.opponent.alive = payload.alive;
    if (typeof payload.y === "number") state.opponent.y = payload.y;
    if (typeof payload.color === "string") state.opponent.color = payload.color;
    if (payload.flapped) state.opponent.flapFlashUntil = Date.now() + 130;
  }

  function setSelfScore(score) {
    if (typeof score === "number") state.score = score;
  }

  function getSnapshot() {
    return {
      score: state.score,
      selfAlive: state.self.alive,
      selfY: state.self.y,
      opponentScore: state.opponent.score
    };
  }

  canvas.addEventListener("pointerdown", flap);
  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();
  requestAnimationFrame(loop);

  window.FlappyGame = {
    resetForMatch,
    setOpponentState,
    setSelfScore,
    getSnapshot,
    showCanvas(show) {
      canvas.classList.toggle("hidden", !show);
    }
  };
})();
