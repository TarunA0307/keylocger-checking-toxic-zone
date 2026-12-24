(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  // UI Elements
  const scoreEl = document.getElementById("scoreValue");
  const waveEl = document.getElementById("waveValue");
  const highScoreEl = document.getElementById("highScoreValue");
  const healthBarEl = document.getElementById("healthBar");
  const filterBarEl = document.getElementById("filterBar");
  const filterValueEl = document.getElementById("filterValue");
  const mainMenuOverlay = document.getElementById("mainMenuOverlay");
  const instructionsOverlay = document.getElementById("instructionsOverlay");
  const settingsOverlay = document.getElementById("settingsOverlay");
  const creditsOverlay = document.getElementById("creditsOverlay");
  const gameOverOverlay = document.getElementById("gameOverOverlay");
  const finalScoreEl = document.getElementById("finalScore");
  const finalWaveEl = document.getElementById("finalWave");
  const playBtn = document.getElementById("playBtn");
  const instructionsBtn = document.getElementById("instructionsBtn");
  const settingsBtn = document.getElementById("settingsBtn");
  const creditsBtn = document.getElementById("creditsBtn");
  const instructionsBackBtn = document.getElementById("instructionsBackBtn");
  const settingsBackBtn = document.getElementById("settingsBackBtn");
  const creditsBackBtn = document.getElementById("creditsBackBtn");
  const difficultySelect = document.getElementById("difficultySelect");
  const gridToggle = document.getElementById("gridToggle");
  const restartBtn = document.getElementById("restartBtn");

  const LOGICAL_WIDTH = 800;
  const LOGICAL_HEIGHT = 500;
  const HIGH_SCORE_KEY = "toxic_zone_high_score";

  const clamp = (val, min, max) => Math.max(min, Math.min(max, val));
  const randRange = (min, max) => Math.random() * (max - min) + min;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  class Player {
    constructor(x, y) {
      this.x = x;
      this.y = y;
      this.vx = 0;
      this.vy = 0;
      this.radius = 14;
      this.maxSpeed = 240;
      this.accel = 1600;
      this.friction = 10;
      this.angle = -Math.PI / 2;
      this.walkPhase = 0;
      this.idlePhase = 0;
      this.maxHealth = 100;
      this.health = this.maxHealth;
      this.maxFilter = 100;
      this.filter = this.maxFilter;
      this.invulnTimer = 0;
      this.inToxicZone = false;
    }

    update(dt, keys, obstacles = []) {
      let dx = 0;
      let dy = 0;
      if (keys.has("ArrowUp") || keys.has("KeyW")) dy -= 1;
      if (keys.has("ArrowDown") || keys.has("KeyS")) dy += 1;
      if (keys.has("ArrowLeft") || keys.has("KeyA")) dx -= 1;
      if (keys.has("ArrowRight") || keys.has("KeyD")) dx += 1;

      if (dx !== 0 || dy !== 0) {
        const len = Math.hypot(dx, dy);
        dx /= len;
        dy /= len;

        this.vx += dx * this.accel * dt;
        this.vy += dy * this.accel * dt;

        // Smoothly rotate toward movement direction
        const targetAngle = Math.atan2(dy, dx);
        let diff = targetAngle - this.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.angle += diff * Math.min(1, dt * 14);
      } else {
        // Smooth deceleration
        const damp = Math.exp(-this.friction * dt);
        this.vx *= damp;
        this.vy *= damp;
      }

      const speed = Math.hypot(this.vx, this.vy);
      if (speed > this.maxSpeed) {
        this.vx = (this.vx / speed) * this.maxSpeed;
        this.vy = (this.vy / speed) * this.maxSpeed;
      }

      this.x += this.vx * dt;
      this.y += this.vy * dt;

      // Resolve collisions against environmental obstacles (circle vs AABB)
      for (const obs of obstacles) {
        const closestX = clamp(this.x, obs.x, obs.x + obs.w);
        const closestY = clamp(this.y, obs.y, obs.y + obs.h);
        const dxObs = this.x - closestX;
        const dyObs = this.y - closestY;
        const distSq = dxObs * dxObs + dyObs * dyObs;

        if (distSq < this.radius * this.radius) {
          const d = Math.sqrt(distSq);
          if (d > 0.0001) {
            const overlap = this.radius - d;
            const nx = dxObs / d;
            const ny = dyObs / d;
            this.x += nx * overlap;
            this.y += ny * overlap;
            // Slide smoothly along obstacle edges
            const dot = this.vx * nx + this.vy * ny;
            if (dot < 0) {
              this.vx -= dot * nx;
              this.vy -= dot * ny;
            }
          } else {
            // Fallback if center is inside obstacle
            this.x += this.radius;
          }
        }
      }

      // Prevent movement outside the playable arena
      this.x = clamp(this.x, this.radius, LOGICAL_WIDTH - this.radius);
      this.y = clamp(this.y, this.radius, LOGICAL_HEIGHT - this.radius);

      // Walk & idle animation timers
      if (speed > 15) {
        this.walkPhase += dt * (speed / 22);
      } else {
        this.idlePhase += dt * 3;
      }

      if (this.invulnTimer > 0) {
        this.invulnTimer = Math.max(0, this.invulnTimer - dt);
      }
    }

    takeDamage(amount) {
      if (this.invulnTimer > 0) return false;
      this.health = Math.max(0, this.health - amount);
      this.invulnTimer = 0.45;
      return true;
    }

    heal(amount) {
      this.health = Math.min(this.maxHealth, this.health + amount);
    }

    draw(ctx) {
      const speed = Math.hypot(this.vx, this.vy);
      const isMoving = speed > 15;
      const swing = isMoving ? Math.sin(this.walkPhase) * 4.5 : 0;
      const bob = isMoving ? Math.abs(Math.cos(this.walkPhase)) * 1.5 : Math.sin(this.idlePhase) * 0.8;

      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.rotate(this.angle);

      if (this.invulnTimer > 0 && Math.floor(this.invulnTimer * 16) % 2 === 0) {
        ctx.globalAlpha = 0.45;
      }

      // Outer hazmat glow (turns brighter green when inside a contaminated zone)
      ctx.beginPath();
      ctx.arc(0, 0, this.radius + (this.inToxicZone ? 9 : 5), 0, Math.PI * 2);
      ctx.fillStyle = this.inToxicZone
        ? "rgba(57, 255, 20, 0.34)"
        : "rgba(57, 255, 20, 0.14)";
      ctx.fill();

      // Animated feet
      ctx.fillStyle = "#1f2937";
      ctx.beginPath();
      ctx.arc(swing, -8, 4.5, 0, Math.PI * 2);
      ctx.arc(-swing, 8, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // Oxygen/hazmat backpack
      ctx.fillStyle = "#2d4a34";
      ctx.strokeStyle = "#39ff14";
      ctx.lineWidth = 1.5;
      ctx.fillRect(-13, -7, 7, 14);
      ctx.strokeRect(-13, -7, 7, 14);

      // Animated arms
      ctx.fillStyle = "#cbd5e1";
      ctx.beginPath();
      ctx.arc(4 - swing * 0.6, -11, 4, 0, Math.PI * 2);
      ctx.arc(4 + swing * 0.6, 11, 4, 0, Math.PI * 2);
      ctx.fill();

      // Survivor helmet / body
      ctx.beginPath();
      ctx.arc(0, 0, 10 + bob * 0.3, 0, Math.PI * 2);
      ctx.fillStyle = "#e6f4ea";
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = "#39ff14";
      ctx.stroke();

      // Glowing visor facing forward (+X)
      ctx.beginPath();
      ctx.arc(5, 0, 4.5, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.fillStyle = "#39ff14";
      ctx.fill();

      ctx.restore();
    }
  }

  class ToxicPool {
    constructor(x, y, maxRadius) {
      this.x = x;
      this.y = y;
      this.radius = 10;
      this.maxRadius = maxRadius;
      this.life = 9 + Math.random() * 4;
      this.age = 0;
    }

    update(dt) {
      this.age += dt;
      if (this.age < 1.2) {
        this.radius = (this.age / 1.2) * this.maxRadius;
      } else if (this.age > this.life - 1.5) {
        const t = Math.max(0, (this.life - this.age) / 1.5);
        this.radius = t * this.maxRadius;
      } else {
        this.radius = this.maxRadius + Math.sin(this.age * 4) * 3;
      }
      return this.age < this.life;
    }

    draw(ctx) {
      ctx.save();
      const gradient = ctx.createRadialGradient(
        this.x,
        this.y,
        this.radius * 0.15,
        this.x,
        this.y,
        Math.max(1, this.radius)
      );
      gradient.addColorStop(0, "rgba(57, 255, 20, 0.55)");
      gradient.addColorStop(0.7, "rgba(34, 197, 94, 0.3)");
      gradient.addColorStop(1, "rgba(22, 101, 52, 0.05)");

      ctx.beginPath();
      ctx.arc(this.x, this.y, Math.max(0, this.radius), 0, Math.PI * 2);
      ctx.fillStyle = gradient;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "rgba(57, 255, 20, 0.5)";
      ctx.stroke();

      // Animated toxic ripple ring
      const rippleR = ((this.age * 18) % Math.max(8, this.radius));
      const rippleAlpha = Math.max(0, 1 - rippleR / Math.max(8, this.radius)) * 0.45;
      ctx.beginPath();
      ctx.arc(this.x, this.y, rippleR, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(57, 255, 20, ${rippleAlpha})`;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }
  }

  class Mutant {
    constructor(x, y, speed) {
      this.x = x;
      this.y = y;
      this.radius = 12;
      this.speed = speed;
    }

    update(dt, player) {
      const angle = Math.atan2(player.y - this.y, player.x - this.x);
      this.x += Math.cos(angle) * this.speed * dt;
      this.y += Math.sin(angle) * this.speed * dt;
    }

    draw(ctx) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
      ctx.fillStyle = "#ef4444";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#fca5a5";
      ctx.stroke();

      // Mutant eyes
      ctx.fillStyle = "#1f0808";
      ctx.beginPath();
      ctx.arc(this.x - 4, this.y - 2, 2.2, 0, Math.PI * 2);
      ctx.arc(this.x + 4, this.y - 2, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  class BioCore {
    constructor(x, y) {
      this.x = x;
      this.y = y;
      this.radius = 9;
      this.pulse = 0;
    }

    update(dt) {
      this.pulse += dt * 5;
    }

    draw(ctx) {
      const r = this.radius + Math.sin(this.pulse) * 2;
      ctx.save();
      ctx.beginPath();
      ctx.arc(this.x, this.y, r + 5, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(245, 158, 11, 0.22)";
      ctx.fill();

      ctx.beginPath();
      ctx.arc(this.x, this.y, r, 0, Math.PI * 2);
      ctx.fillStyle = "#f59e0b";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#fef3c7";
      ctx.stroke();
      ctx.restore();
    }
  }

  class RecoveryStation {
    constructor(x, y) {
      this.x = x;
      this.y = y;
      this.radius = 28;
      this.pulse = 0;
      this.active = false;
    }

    update(dt) {
      this.pulse += dt * (this.active ? 7 : 3);
    }

    draw(ctx) {
      ctx.save();
      const ringR = this.radius + Math.sin(this.pulse) * (this.active ? 4 : 2);

      // Safe zone aura
      ctx.beginPath();
      ctx.arc(this.x, this.y, ringR + 6, 0, Math.PI * 2);
      ctx.fillStyle = this.active
        ? "rgba(56, 189, 248, 0.24)"
        : "rgba(56, 189, 248, 0.1)";
      ctx.fill();

      // Pad base
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(12, 28, 38, 0.85)";
      ctx.fill();
      ctx.lineWidth = this.active ? 2.5 : 1.5;
      ctx.strokeStyle = this.active ? "#38bdf8" : "rgba(56, 189, 248, 0.55)";
      ctx.stroke();

      // Air-filter / medical cross icon
      ctx.fillStyle = this.active ? "#e0f2fe" : "#38bdf8";
      ctx.fillRect(this.x - 8, this.y - 2.5, 16, 5);
      ctx.fillRect(this.x - 2.5, this.y - 8, 5, 16);

      // Status label
      ctx.font = "bold 9px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = this.active ? "#e0f2fe" : "rgba(56, 189, 248, 0.85)";
      ctx.fillText(this.active ? "RESTORING" : "FILTER PAD", this.x, this.y + this.radius + 12);
      ctx.restore();
    }
  }

  class Particle {
    constructor(x, y, color) {
      this.x = x;
      this.y = y;
      const angle = Math.random() * Math.PI * 2;
      const speed = randRange(40, 140);
      this.vx = Math.cos(angle) * speed;
      this.vy = Math.sin(angle) * speed;
      this.life = randRange(0.25, 0.55);
      this.maxLife = this.life;
      this.color = color;
      this.size = randRange(2, 4.5);
    }

    update(dt) {
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.life -= dt;
      return this.life > 0;
    }

    draw(ctx) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, this.life / this.maxLife);
      ctx.fillStyle = this.color;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  class Game {
    constructor() {
      this.state = "menu"; // menu | playing | paused | gameover
      this.keys = new Set();
      this.highScore = Number(localStorage.getItem(HIGH_SCORE_KEY) || 0);
      this.difficulty = "normal";
      this.showGrid = true;
      highScoreEl.textContent = this.highScore;

      this.lastTime = 0;
      this.ruins = this.createRuins();
      this.atmoMotes = Array.from({ length: 32 }, () => ({
        x: randRange(0, LOGICAL_WIDTH),
        y: randRange(0, LOGICAL_HEIGHT),
        r: randRange(1, 2.4),
        vx: randRange(-12, 12),
        vy: randRange(-18, -4),
        alpha: randRange(0.15, 0.45),
      }));
      this.reset();
      this.bindEvents();
      requestAnimationFrame((t) => this.loop(t));
    }

    createRuins() {
      return [
        // Concrete bunker walls
        { x: 45, y: 55, w: 95, h: 20, type: "wall" },
        { x: 650, y: 60, w: 105, h: 20, type: "wall" },
        { x: 65, y: 405, w: 110, h: 20, type: "wall" },
        { x: 615, y: 405, w: 120, h: 20, type: "wall" },
        // Rusted shipping containers
        { x: 165, y: 135, w: 68, h: 38, type: "container", color: "#2b1d17", accent: "#6e3b26" },
        { x: 560, y: 295, w: 72, h: 40, type: "container", color: "#192622", accent: "#2d5246" },
        // Abandoned machinery
        { x: 185, y: 310, w: 48, h: 44, type: "machinery" },
        { x: 565, y: 135, w: 48, h: 44, type: "machinery" },
        // Leaking pipes
        { x: 350, y: 78, w: 100, h: 12, type: "pipe" },
        { x: 330, y: 418, w: 140, h: 12, type: "pipe" },
      ];
    }

    reset() {
      this.player = new Player(LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2);
      this.pools = [];
      this.mutants = [];
      this.cores = [];
      this.particles = [];
      this.stations = [
        new RecoveryStation(95, 250),
        new RecoveryStation(705, 250),
      ];
      this.score = 0;
      this.wave = 1;
      this.poolTimer = 1.0;
      this.mutantTimer = 2.0;
      this.coreTimer = 0.5;
      // Seed initial contaminated zones across the arena
      this.pools.push(new ToxicPool(260, 210, 52));
      this.pools.push(new ToxicPool(530, 195, 48));
      this.pools.push(new ToxicPool(400, 340, 55));
      this.updateHUD();
    }

    bindEvents() {
      window.addEventListener("keydown", (e) => {
        if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
          e.preventDefault();
        }
        if (e.code === "KeyP" && (this.state === "playing" || this.state === "paused")) {
          this.state = this.state === "playing" ? "paused" : "playing";
        }
        this.keys.add(e.code);
      });

      window.addEventListener("keyup", (e) => {
        this.keys.delete(e.code);
      });

      playBtn.addEventListener("click", () => this.start());
      restartBtn.addEventListener("click", () => this.start());

      const showMenuPanel = (panel) => {
        mainMenuOverlay.classList.add("hidden");
        instructionsOverlay.classList.add("hidden");
        settingsOverlay.classList.add("hidden");
        creditsOverlay.classList.add("hidden");
        panel.classList.remove("hidden");
      };

      instructionsBtn.addEventListener("click", () => showMenuPanel(instructionsOverlay));
      settingsBtn.addEventListener("click", () => showMenuPanel(settingsOverlay));
      creditsBtn.addEventListener("click", () => showMenuPanel(creditsOverlay));
      instructionsBackBtn.addEventListener("click", () => showMenuPanel(mainMenuOverlay));
      settingsBackBtn.addEventListener("click", () => showMenuPanel(mainMenuOverlay));
      creditsBackBtn.addEventListener("click", () => showMenuPanel(mainMenuOverlay));

      difficultySelect.addEventListener("change", (e) => {
        this.difficulty = e.target.value;
      });
      gridToggle.addEventListener("change", (e) => {
        this.showGrid = e.target.checked;
      });
    }

    start() {
      this.reset();
      this.state = "playing";
      mainMenuOverlay.classList.add("hidden");
      instructionsOverlay.classList.add("hidden");
      settingsOverlay.classList.add("hidden");
      creditsOverlay.classList.add("hidden");
      gameOverOverlay.classList.add("hidden");
    }

    spawnParticles(x, y, color, count = 10) {
      for (let i = 0; i < count; i++) {
        this.particles.push(new Particle(x, y, color));
      }
    }

    spawnMutant() {
      const side = Math.floor(Math.random() * 4);
      let x = 0;
      let y = 0;
      if (side === 0) {
        x = randRange(0, LOGICAL_WIDTH);
        y = -20;
      } else if (side === 1) {
        x = LOGICAL_WIDTH + 20;
        y = randRange(0, LOGICAL_HEIGHT);
      } else if (side === 2) {
        x = randRange(0, LOGICAL_WIDTH);
        y = LOGICAL_HEIGHT + 20;
      } else {
        x = -20;
        y = randRange(0, LOGICAL_HEIGHT);
      }
      const diffMult = this.difficulty === "hard" ? 1.3 : this.difficulty === "easy" ? 0.78 : 1;
      const speed = (70 + this.wave * 10 + randRange(0, 20)) * diffMult;
      this.mutants.push(new Mutant(x, y, speed));
    }

    update(dt) {
      // Animate atmospheric fallout motes even in menu
      for (const m of this.atmoMotes) {
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        if (m.y < -5) m.y = LOGICAL_HEIGHT + 5;
        if (m.x < -5) m.x = LOGICAL_WIDTH + 5;
        if (m.x > LOGICAL_WIDTH + 5) m.x = -5;
      }

      if (this.state !== "playing") return;

      this.player.update(dt, this.keys, this.ruins);

      // Spawners
      this.poolTimer -= dt;
      if (this.poolTimer <= 0) {
        const px = randRange(60, LOGICAL_WIDTH - 60);
        const py = randRange(60, LOGICAL_HEIGHT - 60);
        this.pools.push(new ToxicPool(px, py, randRange(38, 65)));
        this.poolTimer = Math.max(1.4, 3.4 - this.wave * 0.2);
      }

      this.mutantTimer -= dt;
      if (this.mutantTimer <= 0) {
        this.spawnMutant();
        this.mutantTimer = Math.max(0.75, 2.5 - this.wave * 0.15);
      }

      this.coreTimer -= dt;
      if (this.coreTimer <= 0 && this.cores.length < 3) {
        this.cores.push(
          new BioCore(randRange(40, LOGICAL_WIDTH - 40), randRange(50, LOGICAL_HEIGHT - 40))
        );
        this.coreTimer = 2.2;
      }

      // Update Toxic Pools & detect player entering/leaving contaminated zones
      this.pools = this.pools.filter((pool) => pool.update(dt));
      let isInsideAnyZone = false;
      for (const pool of this.pools) {
        if (Math.random() < dt * 2.5 && pool.radius > 12) {
          this.particles.push(
            new Particle(
              pool.x + randRange(-pool.radius * 0.5, pool.radius * 0.5),
              pool.y + randRange(-pool.radius * 0.5, pool.radius * 0.5),
              "#39ff14"
            )
          );
        }
        if (dist(this.player, pool) < pool.radius + this.player.radius * 0.5) {
          isInsideAnyZone = true;
          if (this.player.filter > 0) {
            this.player.filter = Math.max(0, this.player.filter - 18 * dt);
          }
          // Environmental damage when filter protection is insufficient (<= 25%) or depleted (0%)
          if (this.player.filter <= 0) {
            if (this.player.takeDamage(14)) {
              this.spawnParticles(this.player.x, this.player.y, "#39ff14", 8);
            }
          } else if (this.player.filter <= 25) {
            if (this.player.takeDamage(6)) {
              this.spawnParticles(this.player.x, this.player.y, "#f59e0b", 6);
            }
          }
        }
      }

      if (isInsideAnyZone && !this.player.inToxicZone) {
        this.player.inToxicZone = true;
        this.spawnParticles(this.player.x, this.player.y, "#39ff14", 10);
      } else if (!isInsideAnyZone && this.player.inToxicZone) {
        this.player.inToxicZone = false;
      }

      // Update Mutants & check collision
      for (const mutant of this.mutants) {
        mutant.update(dt, this.player);
        if (dist(this.player, mutant) < this.player.radius + mutant.radius) {
          if (this.player.takeDamage(20)) {
            this.spawnParticles(this.player.x, this.player.y, "#ef4444", 12);
          }
        }
      }

      // Update BioCores & check collection
      for (let i = this.cores.length - 1; i >= 0; i--) {
        const core = this.cores[i];
        core.update(dt);
        if (dist(this.player, core) < this.player.radius + core.radius + 4) {
          this.cores.splice(i, 1);
          this.score += 10;
          this.player.heal(8);
          this.player.filter = Math.min(this.player.maxFilter, this.player.filter + 15);
          this.wave = 1 + Math.floor(this.score / 50);
          this.spawnParticles(core.x, core.y, "#f59e0b", 12);
        }
      }

      // Update Recovery Stations & restore filter capacity on interaction
      for (const station of this.stations) {
        station.active = dist(this.player, station) < station.radius + this.player.radius * 0.5;
        station.update(dt);
        if (station.active && this.player.filter < this.player.maxFilter) {
          this.player.filter = Math.min(this.player.maxFilter, this.player.filter + 35 * dt);
          if (Math.random() < dt * 8) {
            this.particles.push(
              new Particle(
                this.player.x + randRange(-10, 10),
                this.player.y + randRange(-10, 10),
                "#38bdf8"
              )
            );
          }
        }
      }

      // Update Particles
      this.particles = this.particles.filter((p) => p.update(dt));

      this.updateHUD();

      if (this.player.health <= 0) {
        this.endGame();
      }
    }

    updateHUD() {
      scoreEl.textContent = this.score;
      waveEl.textContent = this.wave;
      const pct = (this.player.health / this.player.maxHealth) * 100;
      healthBarEl.style.width = `${pct}%`;
      if (pct < 30) {
        healthBarEl.style.background = "#ef4444";
      } else if (pct < 60) {
        healthBarEl.style.background = "#f59e0b";
      } else {
        healthBarEl.style.background = "linear-gradient(90deg, #1b6b12, #39ff14)";
      }

      const filterPct = Math.ceil((this.player.filter / this.player.maxFilter) * 100);
      filterBarEl.style.width = `${filterPct}%`;
      filterValueEl.textContent = `${filterPct}%`;
      if (filterPct <= 20) {
        filterBarEl.style.background = "#ef4444";
      } else if (filterPct <= 50) {
        filterBarEl.style.background = "#f59e0b";
      } else {
        filterBarEl.style.background = "linear-gradient(90deg, #0ea5e9, #38bdf8)";
      }
    }

    endGame() {
      this.state = "gameover";
      if (this.score > this.highScore) {
        this.highScore = this.score;
        localStorage.setItem(HIGH_SCORE_KEY, String(this.highScore));
        highScoreEl.textContent = this.highScore;
      }
      finalScoreEl.textContent = this.score;
      finalWaveEl.textContent = this.wave;
      gameOverOverlay.classList.remove("hidden");
    }

    drawGrid() {
      ctx.save();
      ctx.strokeStyle = "rgba(57, 255, 20, 0.06)";
      ctx.lineWidth = 1;
      const step = 40;
      for (let x = 0; x <= LOGICAL_WIDTH; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, LOGICAL_HEIGHT);
        ctx.stroke();
      }
      for (let y = 0; y <= LOGICAL_HEIGHT; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(LOGICAL_WIDTH, y);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawEnvironment() {
      // Dark contaminated ground gradient
      const bgGrad = ctx.createRadialGradient(
        LOGICAL_WIDTH / 2,
        LOGICAL_HEIGHT / 2,
        60,
        LOGICAL_WIDTH / 2,
        LOGICAL_HEIGHT / 2,
        LOGICAL_WIDTH * 0.7
      );
      bgGrad.addColorStop(0, "#0d1710");
      bgGrad.addColorStop(1, "#040705");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

      // Floor decorations: faded hazard markings & warning signs (non-collidable, low contrast for readability)
      ctx.save();
      ctx.strokeStyle = "rgba(245, 158, 11, 0.12)";
      ctx.lineWidth = 2;
      ctx.strokeRect(24, 24, LOGICAL_WIDTH - 48, LOGICAL_HEIGHT - 48);

      // Center sector biohazard ring
      ctx.beginPath();
      ctx.arc(LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2, 58, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(57, 255, 20, 0.08)";
      ctx.stroke();

      // Warning sign stencils on the floor
      const signs = [
        { x: 120, y: 105, label: "TOXIC" },
        { x: 675, y: 110, label: "DANGER" },
        { x: 400, y: 255, label: "SECTOR 04" },
      ];
      ctx.font = "bold 10px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      for (const s of signs) {
        ctx.fillStyle = "rgba(245, 158, 11, 0.18)";
        ctx.fillText(`⚠ ${s.label}`, s.x, s.y);
      }
      ctx.restore();

      // Industrial ruins (walls, containers, abandoned machinery, pipes)
      ctx.save();
      for (const r of this.ruins) {
        if (r.type === "wall") {
          ctx.fillStyle = "#161d18";
          ctx.fillRect(r.x, r.y, r.w, r.h);
          ctx.strokeStyle = "#2b382f";
          ctx.lineWidth = 2;
          ctx.strokeRect(r.x, r.y, r.w, r.h);
          // Subtle hazard end-cap
          ctx.fillStyle = "rgba(245, 158, 11, 0.35)";
          ctx.fillRect(r.x + 2, r.y + 2, 8, r.h - 4);
        } else if (r.type === "container") {
          ctx.fillStyle = r.color;
          ctx.fillRect(r.x, r.y, r.w, r.h);
          ctx.strokeStyle = r.accent;
          ctx.lineWidth = 2;
          ctx.strokeRect(r.x, r.y, r.w, r.h);
          // Corrugated ribs
          ctx.strokeStyle = "rgba(0, 0, 0, 0.35)";
          ctx.lineWidth = 1.5;
          for (let rx = r.x + 10; rx < r.x + r.w - 6; rx += 10) {
            ctx.beginPath();
            ctx.moveTo(rx, r.y + 3);
            ctx.lineTo(rx, r.y + r.h - 3);
            ctx.stroke();
          }
        } else if (r.type === "machinery") {
          ctx.fillStyle = "#18201b";
          ctx.fillRect(r.x, r.y, r.w, r.h);
          ctx.strokeStyle = "#36453b";
          ctx.lineWidth = 2;
          ctx.strokeRect(r.x, r.y, r.w, r.h);
          // Vents & dim status LED
          ctx.fillStyle = "#0b0f0c";
          ctx.fillRect(r.x + 6, r.y + 8, r.w - 12, 10);
          ctx.fillRect(r.x + 6, r.y + 24, r.w - 18, 10);
          ctx.fillStyle = "rgba(239, 68, 68, 0.65)";
          ctx.beginPath();
          ctx.arc(r.x + r.w - 9, r.y + 29, 3, 0, Math.PI * 2);
          ctx.fill();
        } else if (r.type === "pipe") {
          ctx.fillStyle = "#1b241e";
          ctx.fillRect(r.x, r.y, r.w, r.h);
          ctx.fillStyle = "rgba(57, 255, 20, 0.16)";
          ctx.fillRect(r.x + 8, r.y + 3, r.w - 16, 5);
        }
      }
      ctx.restore();
    }

    drawAtmosphere() {
      // Drifting radioactive dust / ash motes
      ctx.save();
      for (const m of this.atmoMotes) {
        ctx.fillStyle = `rgba(57, 255, 20, ${m.alpha})`;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Subtle dark vignette
      const vig = ctx.createRadialGradient(
        LOGICAL_WIDTH / 2,
        LOGICAL_HEIGHT / 2,
        LOGICAL_HEIGHT * 0.35,
        LOGICAL_WIDTH / 2,
        LOGICAL_HEIGHT / 2,
        LOGICAL_WIDTH * 0.65
      );
      vig.addColorStop(0, "rgba(0, 0, 0, 0)");
      vig.addColorStop(1, "rgba(0, 0, 0, 0.55)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    }

    draw() {
      ctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      this.drawEnvironment();
      if (this.showGrid) this.drawGrid();

      for (const station of this.stations) station.draw(ctx);
      for (const pool of this.pools) pool.draw(ctx);
      for (const core of this.cores) core.draw(ctx);
      for (const mutant of this.mutants) mutant.draw(ctx);
      this.player.draw(ctx);
      for (const p of this.particles) p.draw(ctx);
      this.drawAtmosphere();

      if (this.state === "playing" && this.player.inToxicZone) {
        ctx.save();
        ctx.font = "bold 12px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        if (this.player.filter <= 0) {
          ctx.fillStyle = "rgba(239, 68, 68, 0.95)";
          ctx.fillText("⚠ FILTER DEPLETED — TAKING TOXIC DAMAGE", LOGICAL_WIDTH / 2, LOGICAL_HEIGHT - 18);
        } else if (this.player.filter <= 25) {
          ctx.fillStyle = "rgba(245, 158, 11, 0.95)";
          ctx.fillText("⚠ FILTER LOW — PARTIAL TOXIC EXPOSURE", LOGICAL_WIDTH / 2, LOGICAL_HEIGHT - 18);
        } else {
          ctx.fillStyle = "rgba(57, 255, 20, 0.9)";
          ctx.fillText("⚠ CONTAMINATED ZONE (FILTER ACTIVE)", LOGICAL_WIDTH / 2, LOGICAL_HEIGHT - 18);
        }
        ctx.restore();
      }

      if (this.state === "paused") {
        ctx.save();
        ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
        ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
        ctx.fillStyle = "#39ff14";
        ctx.font = "bold 32px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("PAUSED", LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2);
        ctx.restore();
      }
    }

    loop(timestamp) {
      const dt = Math.min(0.05, (timestamp - this.lastTime) / 1000 || 0);
      this.lastTime = timestamp;

      this.update(dt);
      this.draw();

      requestAnimationFrame((t) => this.loop(t));
    }
  }

  new Game();
})();
