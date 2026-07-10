/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import express from "express";
import path from "path";
import { createServer as createHttpServer } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import * as fs from "fs";

import {
  GameState,
  GhostState,
  ItemType,
  GameItem,
  Player,
  InteractiveObject,
  GhostAIState,
  NoiseRipple,
  GameRoom,
  ChatMessage,
  UserStats
} from "./src/types";

import {
  ROOMS,
  INITIAL_OBJECTS,
  MANSION_WIDTH,
  MANSION_HEIGHT,
  buildRandomizedItems,
  getRoomAt
} from "./src/mansionData";

const PORT = 3000;
const app = express();
app.use(express.json());

// Set up Google GenAI for Spirit Radio Box
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || "dummy-key-if-missing",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// JSON file database for user stats / accounts (durable persistence)
const STATS_FILE_PATH = path.join(process.cwd(), "user_stats.json");
let userStatsDB: Record<string, UserStats> = {};

function loadUserStats() {
  try {
    if (fs.existsSync(STATS_FILE_PATH)) {
      const data = fs.readFileSync(STATS_FILE_PATH, "utf-8");
      userStatsDB = JSON.parse(data);
    } else {
      userStatsDB = {};
      saveUserStats();
    }
  } catch (err) {
    console.error("Failed to load user stats", err);
  }
}

function saveUserStats() {
  try {
    fs.writeFileSync(STATS_FILE_PATH, JSON.stringify(userStatsDB, null, 2), "utf-8");
  } catch (err) {
    console.error("Failed to save user stats", err);
  }
}

loadUserStats();

// Retrieve or create stats for a username
function getOrCreateStats(username: string): UserStats {
  const norm = username.trim().toLowerCase();
  if (!userStatsDB[norm]) {
    userStatsDB[norm] = {
      username: username.trim(),
      wins: 0,
      losses: 0,
      escapes: 0,
      deaths: 0,
      xp: 0,
      level: 1,
      achievements: []
    };
    saveUserStats();
  }
  return userStatsDB[norm];
}

function addXP(username: string, amount: number): { stats: UserStats; leveledUp: boolean } {
  const stats = getOrCreateStats(username);
  stats.xp += amount;
  const oldLevel = stats.level;
  // level-up formula: level * 100 XP required per level
  const xpNeeded = stats.level * 100;
  let leveledUp = false;
  if (stats.xp >= xpNeeded) {
    stats.xp -= xpNeeded;
    stats.level += 1;
    leveledUp = true;
    if (!stats.achievements.includes("Level Explorer")) {
      stats.achievements.push("Level Explorer");
    }
  }
  saveUserStats();
  return { stats, leveledUp };
}

// In-Memory Lobbies State
const lobbies: Map<string, GameRoom> = new Map();

// Helper to generate a room code (e.g. SL7H)
function generateRoomCode(): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let code = "";
  for (let i = 0; i < 4; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

// REST API for profiles / stats
app.post("/api/stats", (req, res) => {
  const { username } = req.body;
  if (!username) {
    return res.status(400).json({ error: "Username is required" });
  }
  res.json(getOrCreateStats(username));
});

app.get("/api/leaderboard", (req, res) => {
  const list = Object.values(userStatsDB)
    .sort((a, b) => b.level * 1000 + b.xp - (a.level * 1000 + a.xp))
    .slice(0, 10);
  res.json(list);
});

// Spirit Transceiver Gemini API route
app.post("/api/spirit-radio", async (req, res) => {
  const { prompt, username } = req.body;
  if (!prompt) {
    return res.status(400).json({ error: "Message is required" });
  }

  // Handle missing or invalid Gemini key gracefully
  if (!process.env.GEMINI_API_KEY) {
    return res.json({
      reply: "... static hiss ... THE DARKNESS... CANNOT BE... UNLOCKED YET ... (Set your GEMINI_API_KEY in Secrets)",
      success: true
    });
  }

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: `Player (${username}) asks the spirit radio: "${prompt}"`,
      config: {
        systemInstruction:
          "You are a terrifying, blood-curdling spirit haunting an abandoned, dark mansion in the co-op horror game 'Ghost Dot Multiplayer' by Saldot Media. Respond to the player's spirit transceiver query with a bone-chilling, creepy, cryptic message. Use short sentences with CAPS and ellipses (...) to indicate static and interference (max 15 words). Give vague hints about keys in rooms like the Kitchen, Basement, or Attic, or threaten them directly. Do not reveal yourself fully. Be pure psychological horror.",
        temperature: 1.0,
      }
    });

    res.json({
      reply: response.text?.trim() || "... endless static ...",
      success: true
    });
  } catch (error: any) {
    console.error("Gemini spirit radio call failed", error);
    res.json({
      reply: "... STATIC WHISPER ... I HEAR YOU IN THE WALLS ... (Gemini error occurred)",
      success: false
    });
  }
});

// Create Http Server to run express + ws on port 3000
const httpServer = createHttpServer(app);
const wss = new WebSocketServer({ noServer: true });

// Handle upgrade from HTTP to WS
httpServer.on("upgrade", (request, socket, head) => {
  wss.handleUpgrade(request, socket, head, (ws) => {
    wss.emit("connection", ws, request);
  });
});

// Store socket mappings to lobby
interface ClientConnection {
  ws: WebSocket;
  lobbyCode: string;
  playerId: string;
}
const clients: Map<string, ClientConnection> = new Map(); // wsId -> ClientConnection

// Broadcast to a lobby code
function broadcastToLobby(code: string, message: any) {
  const payload = JSON.stringify(message);
  clients.forEach((client) => {
    if (client.lobbyCode === code && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(payload);
    }
  });
}

// Reset / Initialize a game room state
function initializeGameRoom(room: GameRoom) {
  room.gameState = GameState.PLAYING;
  room.items = buildRandomizedItems();
  room.objects = JSON.parse(JSON.stringify(INITIAL_OBJECTS)); // Deep clone
  room.noises = [];
  room.escapeProgress = 0;
  room.timeLeft = 600; // 10 minutes limit
  room.generatorOn = true;
  room.laserPhase = "GREEN";
  room.laserTimer = 6; // Green light safe for 6 seconds initially

  // Initialize Host-Controlled / Server-Authoritative Ghost AI as a Security drone
  room.ghost = {
    x: 800,
    y: 600,
    targetX: 800,
    targetY: 600,
    state: GhostState.PATROL,
    speed: 1.6,
    targetPlayerId: null,
    lastSeenX: null,
    lastSeenY: null,
    scareCooldown: 0,
    activeWhisper: null,
    rageLevel: 1,
    powerOutage: false
  };

  // Reset players
  room.players.forEach((p) => {
    p.x = 800; // Safe Start Grid
    p.y = 1500;
    p.angle = -Math.PI / 2; // Face upwards
    p.health = 100;
    p.stamina = 100;
    p.isDead = false;
    p.isSpectator = false;
    p.inventory = [];
    p.flashlightOn = true;
    p.flashlightCharge = 100;
  });

  room.chatMessages.push({
    id: `sys_${Date.now()}`,
    senderId: "system",
    senderName: "SYSTEM",
    text: "🏚️ WELCOME TO THE HAUNTED HOUSE! Search for keys and car parts, and repair the Escape Car in the attic/garage. Watch out for the Ghost (Granny) wandering around!",
    timestamp: Date.now(),
    isSystem: true
  });
}

// Server game tick loop running 20 times per second
setInterval(() => {
  lobbies.forEach((room, lobbyCode) => {
    if (room.gameState !== GameState.PLAYING) return;

    // 1. Countdown timer
    room.timeLeft = Math.max(0, room.timeLeft - 0.05);
    if (room.timeLeft <= 0) {
      // Timeout - everyone dies!
      endGame(room, false, "Time Ran Out! The mansion collapsed in darkness.");
      return;
    }

    // 2. Flashlight drain & Stamina tick
    room.players.forEach((p) => {
      if (p.isDead) return;
      if (p.flashlightOn) {
        p.flashlightCharge = Math.max(0, p.flashlightCharge - 0.03); // Drains fully in ~5 mins
        if (p.flashlightCharge <= 0) {
          p.flashlightOn = false;
        }
      }

      // Restore stamina
      if (p.isSprinting) {
        p.stamina = Math.max(0, p.stamina - 0.8);
      } else {
        p.stamina = Math.min(100, p.stamina + 0.4);
      }

      const pAny = p as any;
      pAny.lastX = p.x;
      pAny.lastY = p.y;
    });

    // 3. Noise Ripples Decay
    room.noises.forEach((n) => {
      n.radius += 4;
      n.intensity *= 0.92;
    });
    room.noises = room.noises.filter((n) => n.radius < n.maxRadius && n.intensity > 0.05);

    // 4. Ghost AI Tick
    tickGhostAI(room);

    // 5. Random thunder lightning / flickering lights
    if (Math.random() < 0.003 && !room.ghost.powerOutage) {
      // Lightning flash!
      broadcastToLobby(lobbyCode, {
        type: "LIGHTNING",
        intensity: Math.random() > 0.5 ? "STRONG" : "WEAK"
      });
    }

    // Occasional spooky whisper
    if (Math.random() < 0.005) {
      const whispers = [
        "I SEE YOU...",
        "LEAVE THIS PLACE...",
        "WHO IS THERE?",
        "DON'T LOOK BACK...",
        "IT HURTS...",
        "RUN..."
      ];
      room.ghost.activeWhisper = whispers[Math.floor(Math.random() * whispers.length)];
      broadcastToLobby(lobbyCode, {
        type: "GHOST_WHISPER",
        whisper: room.ghost.activeWhisper,
        x: room.ghost.x,
        y: room.ghost.y
      });
    }

    // 6. Broadcast updated room state
    broadcastToLobby(lobbyCode, {
      type: "ROOM_STATE",
      room: {
        id: room.id,
        code: room.code,
        hostId: room.hostId,
        players: room.players,
        gameState: room.gameState,
        items: room.items,
        objects: room.objects,
        ghost: room.ghost,
        noises: room.noises,
        escapeProgress: room.escapeProgress,
        timeLeft: Math.round(room.timeLeft),
        generatorOn: room.generatorOn
      }
    });
  });
}, 50);

// Ghost AI State Machine Update
function tickGhostAI(room: GameRoom) {
  const ghost = room.ghost;
  ghost.scareCooldown = Math.max(0, ghost.scareCooldown - 0.05);

  // Rage increases speed slightly over time
  ghost.rageLevel = Math.min(3, ghost.rageLevel + 0.0001);

  // Find active players (living and not hiding)
  const activePlayers = room.players.filter((p) => !p.isDead && !p.isHiding);

  if (activePlayers.length === 0) {
    // If no players are visible, just wander/patrol
    ghost.state = GhostState.PATROL;
    ghost.targetPlayerId = null;
  }

  // State Machine logic
  switch (ghost.state) {
    case GhostState.PATROL: {
      ghost.speed = 1.3 * ghost.rageLevel;

      // Patrol destination checking
      const distToTarget = Math.hypot(ghost.targetX - ghost.x, ghost.targetY - ghost.y);
      if (distToTarget < 20 || (Math.random() < 0.01)) {
        // Pick a random room to patrol towards
        const randomRoom = ROOMS[Math.floor(Math.random() * ROOMS.length)];
        ghost.targetX = randomRoom.x + randomRoom.width / 2;
        ghost.targetY = room.generatorOn ? (randomRoom.y + randomRoom.height / 2) : 1350; // Draw toward generator in power outage
      }

      // Check for any noise event in the house
      if (room.noises.length > 0) {
        // Investigate the highest intensity noise
        const bestNoise = [...room.noises].sort((a, b) => b.intensity - a.intensity)[0];
        if (bestNoise.intensity > 0.3) {
          ghost.state = GhostState.INVESTIGATE;
          ghost.targetX = bestNoise.x;
          ghost.targetY = bestNoise.y;
        }
      }

      // Detect any close visible player (line of sight approximation based on proximity and flashlight)
      activePlayers.forEach((p) => {
        const dist = Math.hypot(p.x - ghost.x, p.y - ghost.y);
        // Easier to spot if flashlight is on or player is sprinting
        const detectRange = p.flashlightOn ? 350 : p.isSprinting ? 280 : p.isCrouching ? 100 : 180;
        if (dist < detectRange) {
          ghost.state = GhostState.CHASE;
          ghost.targetPlayerId = p.id;
        }
      });
      break;
    }

    case GhostState.INVESTIGATE: {
      ghost.speed = 1.8 * ghost.rageLevel;
      const distToTarget = Math.hypot(ghost.targetX - ghost.x, ghost.targetY - ghost.y);
      if (distToTarget < 15) {
        // Arrived, idle/search for a moment
        ghost.state = GhostState.SEARCH;
        ghost.scareCooldown = 3; // search timer
      }

      // Check if noise source reveals a real player
      activePlayers.forEach((p) => {
        const dist = Math.hypot(p.x - ghost.x, p.y - ghost.y);
        const detectRange = p.flashlightOn ? 350 : 180;
        if (dist < detectRange) {
          ghost.state = GhostState.CHASE;
          ghost.targetPlayerId = p.id;
        }
      });
      break;
    }

    case GhostState.SEARCH: {
      ghost.speed = 0.5;
      if (ghost.scareCooldown <= 0) {
        ghost.state = GhostState.PATROL;
      }

      // Check if player spots
      activePlayers.forEach((p) => {
        const dist = Math.hypot(p.x - ghost.x, p.y - ghost.y);
        if (dist < 200) {
          ghost.state = GhostState.CHASE;
          ghost.targetPlayerId = p.id;
        }
      });
      break;
    }

    case GhostState.CHASE: {
      ghost.speed = 2.6 * ghost.rageLevel;

      if (!ghost.targetPlayerId) {
        ghost.state = GhostState.PATROL;
        break;
      }

      const player = activePlayers.find((p) => p.id === ghost.targetPlayerId);
      if (!player || player.isDead || player.isHiding) {
        // Lost target, investigate where they last were
        ghost.state = GhostState.INVESTIGATE;
        break;
      }

      // Chase player directly
      ghost.targetX = player.x;
      ghost.targetY = player.y;

      // Heartbeat sound indicator for chased player
      const dist = Math.hypot(player.x - ghost.x, player.y - ghost.y);
      if (dist < 50) {
        // KILL Attack!
        killPlayer(room, player);
      }
      break;
    }
  }

  // Smoothly move ghost coordinates towards targets
  const dx = ghost.targetX - ghost.x;
  const dy = ghost.targetY - ghost.y;
  const dist = Math.hypot(dx, dy);
  if (dist > 2) {
    ghost.x += (dx / dist) * ghost.speed;
    ghost.y += (dy / dist) * ghost.speed;
  }
}

// Kill a player
function killPlayer(room: GameRoom, player: Player) {
  player.isDead = true;
  player.health = 0;
  player.flashlightOn = false;

  // Add loss / death stats
  const stats = getOrCreateStats(player.name);
  stats.deaths += 1;
  stats.losses += 1;
  addXP(player.name, 10); // Spooky consolation experience

  room.chatMessages.push({
    id: `sys_${Date.now()}`,
    senderId: "system",
    senderName: "SYSTEM",
    text: `😱 ${player.name.toUpperCase()} WAS CAUGHT AND BRUTALLY SLAIN BY THE GHOST!`,
    timestamp: Date.now(),
    isSystem: true
  });

  // Jump scare event sent to the specific killed player
  broadcastToLobby(room.code, {
    type: "JUMP_SCARE",
    playerId: player.id,
    message: "THE GHOST CONSUMED YOUR SOUL!"
  });

  // Check if everyone is dead
  const anyAlive = room.players.some((p) => !p.isDead);
  if (!anyAlive) {
    endGame(room, false, "Everyone was eliminated. The mansion claims another team.");
  }
}



// End a game
function endGame(room: GameRoom, isVictory: boolean, reason: string) {
  room.gameState = isVictory ? GameState.VICTORY : GameState.GAME_OVER;

  room.chatMessages.push({
    id: `sys_${Date.now()}`,
    senderId: "system",
    senderName: "SYSTEM",
    text: `🏆 GAME OVER. ${reason}`,
    timestamp: Date.now(),
    isSystem: true
  });

  // Process endgame stats
  room.players.forEach((p) => {
    const stats = getOrCreateStats(p.name);
    if (isVictory) {
      if (!p.isDead) {
        stats.escapes += 1;
        stats.wins += 1;
        addXP(p.name, 100); // 100 XP for escape win!
      } else {
        stats.wins += 1;
        addXP(p.name, 50); // Dead but won co-op
      }
    } else {
      stats.losses += 1;
      addXP(p.name, 20); // Consultation XP
    }
  });

  broadcastToLobby(room.code, {
    type: "GAME_ENDED",
    victory: isVictory,
    reason
  });
}

// WebSocket Event Handler
wss.on("connection", (ws) => {
  const wsId = Math.random().toString(36).substring(2, 9);

  ws.on("message", (msgStr) => {
    try {
      const msg = JSON.parse(msgStr.toString());

      switch (msg.type) {
        case "JOIN_ROOM": {
          const { code, name } = msg;
          const normalizedCode = code.trim().toUpperCase();

          let room = lobbies.get(normalizedCode);
          if (!room) {
            // Create a new room
            room = {
              id: `room_${normalizedCode}`,
              code: normalizedCode,
              hostId: wsId,
              players: [],
              gameState: GameState.LOBBY,
              items: [],
              objects: [],
              ghost: {
                x: 0,
                y: 0,
                targetX: 0,
                targetY: 0,
                state: GhostState.IDLE,
                speed: 0,
                targetPlayerId: null,
                lastSeenX: null,
                lastSeenY: null,
                scareCooldown: 0,
                activeWhisper: null,
                rageLevel: 1,
                powerOutage: false
              },
              noises: [],
              escapeProgress: 0,
              timeLeft: 0,
              generatorOn: true,
              chatMessages: [],
              achievements: []
            };
            lobbies.set(normalizedCode, room);
          }

          // Check if game is already in progress
          if (room.gameState === GameState.PLAYING) {
            ws.send(JSON.stringify({ type: "ERROR", message: "Game already in progress in this room!" }));
            return;
          }

          // Add player
          const newPlayer: Player = {
            id: wsId,
            name: name || `Guest_${wsId}`,
            x: 800,
            y: 1500,
            angle: -Math.PI / 2,
            isSprinting: false,
            isCrouching: false,
            isLeaning: "none",
            isHiding: false,
            hidingPlaceId: null,
            health: 100,
            stamina: 100,
            inventory: [],
            color: `#${Math.floor(Math.random() * 16777215).toString(16)}`,
            isDead: false,
            isSpectator: false,
            currentRoom: "Safe Start Grid",
            ping: 15,
            ready: room.hostId === wsId, // Host auto ready
            flashlightOn: true,
            flashlightCharge: 100,
            score: 0
          };

          room.players.push(newPlayer);
          clients.set(wsId, { ws, lobbyCode: normalizedCode, playerId: wsId });

          // Notify Lobby
          broadcastToLobby(normalizedCode, {
            type: "PLAYER_JOINED",
            players: room.players,
            playerId: wsId
          });

          // Send initial state to the joining player
          ws.send(JSON.stringify({
            type: "JOIN_SUCCESS",
            playerId: wsId,
            lobbyCode: normalizedCode,
            room
          }));
          break;
        }

        case "LEAVE_ROOM": {
          handleDisconnect(wsId);
          break;
        }

        case "START_GAME": {
          const client = clients.get(wsId);
          if (!client) return;

          const room = lobbies.get(client.lobbyCode);
          if (room && room.hostId === wsId) {
            initializeGameRoom(room);
            broadcastToLobby(client.lobbyCode, {
              type: "GAME_STARTED",
              room
            });
          }
          break;
        }

        case "TOGGLE_READY": {
          const client = clients.get(wsId);
          if (!client) return;
          const room = lobbies.get(client.lobbyCode);
          if (room) {
            const player = room.players.find((p) => p.id === wsId);
            if (player) {
              player.ready = !player.ready;
              broadcastToLobby(client.lobbyCode, {
                type: "LOBBY_UPDATE",
                players: room.players
              });
            }
          }
          break;
        }

        case "MOVE": {
          const { x, y, angle, isSprinting, isCrouching, isLeaning } = msg;
          const client = clients.get(wsId);
          if (!client) return;

          const room = lobbies.get(client.lobbyCode);
          if (room && room.gameState === GameState.PLAYING) {
            const player = room.players.find((p) => p.id === wsId);
            if (player && !player.isDead && !player.isHiding) {
              player.x = x;
              player.y = y;
              player.angle = angle;
              player.isSprinting = isSprinting;
              player.isCrouching = isCrouching;
              player.isLeaning = isLeaning;

              // Determine current room
              player.currentRoom = getRoomAt(x, y);

              // Generate Noise Ripples if running or moving fast
              if (isSprinting && (Math.random() < 0.2)) {
                const newNoise: NoiseRipple = {
                  id: `noise_${Date.now()}_${Math.random()}`,
                  x,
                  y,
                  radius: 10,
                  maxRadius: 150,
                  intensity: 0.8,
                  color: "rgba(239, 68, 68, 0.4)"
                };
                room.noises.push(newNoise);
              }
            }
          }
          break;
        }

        case "TOGGLE_FLASHLIGHT": {
          const client = clients.get(wsId);
          if (!client) return;
          const room = lobbies.get(client.lobbyCode);
          if (room && room.gameState === GameState.PLAYING) {
            const player = room.players.find((p) => p.id === wsId);
            if (player && !player.isDead) {
              player.flashlightOn = !player.flashlightOn;
              if (player.flashlightCharge <= 0) {
                player.flashlightOn = false;
              }
            }
          }
          break;
        }

        case "INTERACT": {
          const { objectId } = msg;
          const client = clients.get(wsId);
          if (!client) return;

          const room = lobbies.get(client.lobbyCode);
          if (room && room.gameState === GameState.PLAYING) {
            const player = room.players.find((p) => p.id === wsId);
            if (player && !player.isDead) {
              const obj = room.objects.find((o) => o.id === objectId);
              if (!obj) return;

              // 1. Cabinets / Containers
              if (obj.type === "cabinet") {
                obj.isOpen = !obj.isOpen;

                // Slam cabinet noise
                room.noises.push({
                  id: `noise_${Date.now()}`,
                  x: obj.x,
                  y: obj.y,
                  radius: 5,
                  maxRadius: 120,
                  intensity: 0.5,
                  color: "rgba(251, 191, 36, 0.5)"
                });

                // Spawn any items inside onto the floor for pickup
                if (obj.itemsInside && obj.itemsInside.length > 0) {
                  obj.itemsInside.forEach((itType, idx) => {
                    room.items.push({
                      id: `item_cabinet_${obj.id}_${idx}_${Date.now()}`,
                      type: itType,
                      x: obj.x + (idx * 20) - 20,
                      y: obj.y + 40,
                      roomName: obj.roomName,
                      isCollected: false,
                      collectedBy: null,
                      isInstalled: false
                    });
                  });
                  obj.itemsInside = [];
                }
              }

              // 2. Door interaction (open, closed, or unlock)
              if (obj.type === "door") {
                if (obj.isLocked) {
                  // Check player inventory for the key required
                  const keyIdx = player.inventory.findIndex((invType) => invType === obj.keyRequired);
                  if (keyIdx !== -1) {
                    // Unlock the door!
                    obj.isLocked = false;
                    obj.isOpen = true;
                    // Remove key from player inventory (consumed key for co-op)
                    player.inventory.splice(keyIdx, 1);

                    room.chatMessages.push({
                      id: `sys_${Date.now()}`,
                      senderId: "system",
                      senderName: "SYSTEM",
                      text: `🔑 ${player.name} UNLOCKED the door to ${obj.roomName}!`,
                      timestamp: Date.now(),
                      isSystem: true
                    });
                  } else {
                    // Send error chat reminder
                    ws.send(JSON.stringify({
                      type: "NOTIFICATION",
                      text: `This door requires ${obj.keyRequired?.replace("_", " ")}`
                    }));
                  }
                } else {
                  obj.isOpen = !obj.isOpen;
                  // Slam noise
                  room.noises.push({
                    id: `noise_${Date.now()}`,
                    x: obj.x,
                    y: obj.y,
                    radius: 5,
                    maxRadius: 140,
                    intensity: 0.6,
                    color: "rgba(239, 68, 68, 0.4)"
                  });
                }
              }

              // 3. Hide inside closet / bed
              if (obj.type === "closet" || obj.type === "bed") {
                if (player.isHiding) {
                  // Exit hiding spot
                  player.isHiding = false;
                  player.hidingPlaceId = null;
                } else {
                  // Enter hiding spot
                  player.isHiding = true;
                  player.hidingPlaceId = obj.id;
                  player.flashlightOn = false; // Auto turn off flashlight
                }
              }

              // 4. Fusebox Generator reset
              if (obj.type === "fusebox") {
                room.generatorOn = true;
                room.ghost.powerOutage = false;
                room.chatMessages.push({
                  id: `sys_${Date.now()}`,
                  senderId: "system",
                  senderName: "SYSTEM",
                  text: `💡 ${player.name} restored the mansion electrical generator fusebox!`,
                  timestamp: Date.now(),
                  isSystem: true
                });
              }
            }
          }
          break;
        }

        case "PICKUP_ITEM": {
          const { itemId } = msg;
          const client = clients.get(wsId);
          if (!client) return;

          const room = lobbies.get(client.lobbyCode);
          if (room && room.gameState === GameState.PLAYING) {
            const player = room.players.find((p) => p.id === wsId);
            if (player && !player.isDead) {
              const item = room.items.find((i) => i.id === itemId && !i.isCollected);
              if (item) {
                // Max inventory size 4
                if (player.inventory.length >= 4) {
                  ws.send(JSON.stringify({ type: "NOTIFICATION", text: "Your inventory is full!" }));
                  return;
                }

                item.isCollected = true;
                item.collectedBy = player.id;
                player.inventory.push(item.type);

                // Add score
                player.score += 50;

                room.chatMessages.push({
                  id: `sys_${Date.now()}`,
                  senderId: "system",
                  senderName: "SYSTEM",
                  text: `🎒 ${player.name} picked up ${item.type.replace("_", " ")}`,
                  timestamp: Date.now(),
                  isSystem: true
                });
              }
            }
          }
          break;
        }

        case "DROP_ITEM": {
          const { itemType } = msg;
          const client = clients.get(wsId);
          if (!client) return;

          const room = lobbies.get(client.lobbyCode);
          if (room && room.gameState === GameState.PLAYING) {
            const player = room.players.find((p) => p.id === wsId);
            if (player && !player.isDead) {
              const idx = player.inventory.indexOf(itemType);
              if (idx !== -1) {
                player.inventory.splice(idx, 1);

                // Add back to room item list on player's coordinate
                room.items.push({
                  id: `item_drop_${Date.now()}_${Math.random()}`,
                  type: itemType,
                  x: player.x + (Math.random() * 20 - 10),
                  y: player.y + (Math.random() * 20 - 10),
                  roomName: player.currentRoom,
                  isCollected: false,
                  collectedBy: null,
                  isInstalled: false
                });

                // Soft dropping noise to alerts Ghost AI
                room.noises.push({
                  id: `noise_${Date.now()}`,
                  x: player.x,
                  y: player.y,
                  radius: 5,
                  maxRadius: 80,
                  intensity: 0.3,
                  color: "rgba(100, 116, 139, 0.4)"
                });
              }
            }
          }
          break;
        }

        case "RECHARGE_BATTERY": {
          const client = clients.get(wsId);
          if (!client) return;

          const room = lobbies.get(client.lobbyCode);
          if (room && room.gameState === GameState.PLAYING) {
            const player = room.players.find((p) => p.id === wsId);
            if (player && !player.isDead) {
              const battIdx = player.inventory.indexOf("Battery");
              if (battIdx !== -1) {
                player.inventory.splice(battIdx, 1);
                player.flashlightCharge = 100;
                ws.send(JSON.stringify({ type: "NOTIFICATION", text: "Flashlight battery fully charged!" }));
              } else {
                ws.send(JSON.stringify({ type: "NOTIFICATION", text: "You don't have a Battery in your inventory!" }));
              }
            }
          }
          break;
        }

        case "INSTALL_VEHICLE_PART": {
          const { partType } = msg;
          const client = clients.get(wsId);
          if (!client) return;

          const room = lobbies.get(client.lobbyCode);
          if (room && room.gameState === GameState.PLAYING) {
            const player = room.players.find((p) => p.id === wsId);
            if (player && !player.isDead) {
              const vehicle = room.objects.find((o) => o.id === "vehicle");
              if (vehicle) {
                const partIdx = player.inventory.indexOf(partType);
                if (partIdx !== -1) {
                  // Verify if the part is required for the vehicle
                  const vehiclePartsNeeded: ItemType[] = [
                    "Engine_Part",
                    "Wheel",
                    "Wheel",
                    "Wheel",
                    "Wheel",
                    "Steering_Wheel",
                    "Seat",
                    "Car_Frame",
                    "Fuel"
                  ];

                  // Count how many parts are already installed
                  const alreadyInstalled = vehicle.installedParts || [];
                  const countInNeeded = vehiclePartsNeeded.filter(p => p === partType).length;
                  const countInInstalled = alreadyInstalled.filter(p => p === partType).length;

                  if (countInInstalled < countInNeeded) {
                    player.inventory.splice(partIdx, 1);
                    alreadyInstalled.push(partType);
                    vehicle.installedParts = alreadyInstalled;

                    // Progress update
                    const totalNeeded = vehiclePartsNeeded.length;
                    const progress = Math.round((alreadyInstalled.length / totalNeeded) * 100);
                    room.escapeProgress = progress;

                    player.score += 200; // Large repair reward

                    room.chatMessages.push({
                      id: `sys_${Date.now()}`,
                      senderId: "system",
                      senderName: "SYSTEM",
                      text: `🔧 ${player.name} installed ${partType.replace("_", " ")} on the vehicle! Escape Progress: ${progress}%`,
                      timestamp: Date.now(),
                      isSystem: true
                    });
                  } else {
                    ws.send(JSON.stringify({ type: "NOTIFICATION", text: `Vehicle already has sufficient ${partType.replace("_", " ")} installed!` }));
                  }
                }
              }
            }
          }
          break;
        }

        case "REVIVE_PLAYER": {
          const { targetPlayerId } = msg;
          const client = clients.get(wsId);
          if (!client) return;

          const room = lobbies.get(client.lobbyCode);
          if (room && room.gameState === GameState.PLAYING) {
            const player = room.players.find((p) => p.id === wsId);
            const target = room.players.find((p) => p.id === targetPlayerId);

            if (player && !player.isDead && target && target.isDead) {
              // Revive requires a Medical Kit in inventory
              const medIdx = player.inventory.indexOf("Medkit");
              if (medIdx !== -1) {
                player.inventory.splice(medIdx, 1);
                target.isDead = false;
                target.health = 50; // revive with 50 hp
                target.flashlightCharge = 50;

                // Stats adjustment
                player.score += 150;

                room.chatMessages.push({
                  id: `sys_${Date.now()}`,
                  senderId: "system",
                  senderName: "SYSTEM",
                  text: `❤️ ${player.name} revived ${target.name} with a Medical Kit!`,
                  timestamp: Date.now(),
                  isSystem: true
                });
              } else {
                ws.send(JSON.stringify({ type: "NOTIFICATION", text: "You need a Medical Kit to revive teammate!" }));
              }
            }
          }
          break;
        }

        case "ESCAPE_VEHICLE": {
          const client = clients.get(wsId);
          if (!client) return;

          const room = lobbies.get(client.lobbyCode);
          if (room && room.gameState === GameState.PLAYING) {
            const player = room.players.find((p) => p.id === wsId);
            if (player && !player.isDead) {
              // Check if vehicle progress is 100%
              if (room.escapeProgress >= 100) {
                // VICTORY Escape escape!
                endGame(room, true, `${player.name} started the vehicle and drove everyone to safety!`);
              } else {
                ws.send(JSON.stringify({ type: "NOTIFICATION", text: "Vehicle is not fully repaired yet!" }));
              }
            }
          }
          break;
        }

        case "SEND_CHAT": {
          const { text } = msg;
          const client = clients.get(wsId);
          if (!client) return;

          const room = lobbies.get(client.lobbyCode);
          if (room) {
            const player = room.players.find((p) => p.id === wsId);
            if (player) {
              const newMsg: ChatMessage = {
                id: `msg_${Date.now()}_${Math.random()}`,
                senderId: wsId,
                senderName: player.name,
                text,
                timestamp: Date.now(),
                isSystem: false
              };
              room.chatMessages.push(newMsg);

              // Broadcast chat message
              broadcastToLobby(client.lobbyCode, {
                type: "NEW_CHAT",
                message: newMsg
              });

              // Speaking / loud radio creates a sound event that triggers Ghost Investigate
              room.noises.push({
                id: `noise_voice_${Date.now()}`,
                x: player.x,
                y: player.y,
                radius: 10,
                maxRadius: 100,
                intensity: 0.4,
                color: "rgba(59, 130, 246, 0.4)"
              });
            }
          }
          break;
        }
      }
    } catch (err) {
      console.error("Failed to parse socket message", err);
    }
  });

  ws.on("close", () => {
    handleDisconnect(wsId);
  });
});

// Handle player disconnection
function handleDisconnect(playerId: string) {
  const client = clients.get(playerId);
  if (!client) return;

  const code = client.lobbyCode;
  const room = lobbies.get(code);
  if (room) {
    // Remove player
    room.players = room.players.filter((p) => p.id !== playerId);
    clients.delete(playerId);

    if (room.players.length === 0) {
      // Remove empty room
      lobbies.delete(code);
      console.log(`Lobby ${code} deleted as all players disconnected.`);
    } else {
      // Choose new host if host disconnected
      if (room.hostId === playerId) {
        room.hostId = room.players[0].id;
        room.players[0].ready = true; // host is auto ready
      }

      broadcastToLobby(code, {
        type: "PLAYER_LEFT",
        players: room.players,
        hostId: room.hostId
      });
    }
  }
}

// Vite static middleware for production
if (process.env.NODE_ENV !== "production") {
  createViteServer({
    server: { middlewareMode: true },
    appType: "spa"
  }).then((vite) => {
    app.use(vite.middlewares);
    httpServer.listen(PORT, "0.0.0.0", () => {
      console.log(`Development Server running on http://localhost:${PORT}`);
    });
  });
} else {
  const distPath = path.join(process.cwd(), "dist");
  app.use(express.static(distPath));
  app.get("*", (req, res) => {
    res.sendFile(path.join(distPath, "index.html"));
  });
  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Production Server running on port ${PORT}`);
  });
}
