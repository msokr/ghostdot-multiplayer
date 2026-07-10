/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from "react";
import { GameState, GameRoom, Player, UserStats, ItemType, GhostState } from "./types";
import MainMenu from "./components/MainMenu";
import LobbyRoom from "./components/LobbyRoom";
import GameCanvas from "./components/GameCanvas";
import GameHUD from "./components/GameHUD";
import { Volume2, VolumeX, Settings, Shield, Award, Play, Skull, Trophy, RefreshCw } from "lucide-react";
import { ROOMS, INITIAL_OBJECTS, buildRandomizedItems, getRoomAt } from "./mansionData";

export default function App() {
  const [room, setRoom] = useState<GameRoom | null>(null);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [lobbyCode, setLobbyCode] = useState("");
  const [playerStats, setPlayerStats] = useState<UserStats | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  
  // Audio settings
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [settings, setSettings] = useState({
    masterVolume: 70,
    sensitivity: 50,
    shadowQuality: "HIGH",
    brightness: 60
  });

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<any>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const heartbeatNodeRef = useRef<OscillatorNode | null>(null);
  const ambientNodeRef = useRef<OscillatorNode | null>(null);

  // Initialize Audio Synth context
  const startAudioContext = () => {
    if (audioCtxRef.current) return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      setAudioEnabled(true);

      // Start a low-pitch spooky horror wind drone
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(35, ctx.currentTime);
      gain.gain.setValueAtTime(0.04 * (settings.masterVolume / 100), ctx.currentTime);

      // Filter high frequencies to make it a deep rumble
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(120, ctx.currentTime);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      ambientNodeRef.current = osc;

      console.log("Procedural Horror Audio Engine Initialized.");
    } catch (err) {
      console.error("AudioContext initialization failed", err);
    }
  };

  // Click / interact trigger SFX
  const playClickSFX = () => {
    if (!audioCtxRef.current) return;
    const ctx = audioCtxRef.current;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(800, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(100, ctx.currentTime + 0.1);
    gain.gain.setValueAtTime(0.15 * (settings.masterVolume / 100), ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.1);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.15);
  };

  // Heartbeat sound synthesizer
  const triggerHeartbeatPulse = (proximityRatio: number) => {
    if (!audioCtxRef.current || proximityRatio <= 0) return;
    const ctx = audioCtxRef.current;

    // Pulse a quick low thump double heartbeat
    const playThump = (delay: number, pitch: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.setValueAtTime(pitch, ctx.currentTime + delay);
      osc.frequency.exponentialRampToValueAtTime(10, ctx.currentTime + delay + 0.15);
      gain.gain.setValueAtTime(0.4 * proximityRatio * (settings.masterVolume / 100), ctx.currentTime + delay);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + delay + 0.15);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + delay);
      osc.stop(ctx.currentTime + delay + 0.18);
    };

    playThump(0, 55);
    playThump(0.18, 52);
  };

  // Synthesize bone-chilling jump scare screech
  const playJumpScareSFX = () => {
    if (!audioCtxRef.current) return;
    const ctx = audioCtxRef.current;
    const duration = 1.2;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();

    osc1.type = "sawtooth";
    osc1.frequency.setValueAtTime(120, ctx.currentTime);
    osc1.frequency.linearRampToValueAtTime(4000, ctx.currentTime + 0.4);

    osc2.type = "triangle";
    osc2.frequency.setValueAtTime(150, ctx.currentTime);
    osc2.frequency.linearRampToValueAtTime(2500, ctx.currentTime + 0.6);

    gain.gain.setValueAtTime(0.5 * (settings.masterVolume / 100), ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + duration);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(ctx.destination);

    osc1.start();
    osc2.start();

    osc1.stop(ctx.currentTime + duration);
    osc2.stop(ctx.currentTime + duration);
  };

  // Fetch local persistent stats
  const fetchStats = async (username: string) => {
    try {
      const res = await fetch("/api/stats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username })
      });
      const data = await res.json();
      setPlayerStats(data);
    } catch (err) {
      console.error("Failed to load player stats folder", err);
    }
  };

  // Establish standard secure connection to Express WS
  const connectToSocket = (code: string, username: string) => {
    if (wsRef.current) {
      wsRef.current.close();
    }

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${protocol}//${window.location.host}`;
    console.log(`Connecting to real-time multiplayer at ${wsUrl}`);
    
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      console.log("WebSocket connected. Joining room.");
      ws.send(JSON.stringify({
        type: "JOIN_ROOM",
        code,
        name: username
      }));
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        
        switch (msg.type) {
          case "JOIN_SUCCESS": {
            setPlayerId(msg.playerId);
            setLobbyCode(msg.lobbyCode);
            setRoom(msg.room);
            break;
          }

          case "ROOM_STATE": {
            setRoom(msg.room);
            // Handle proximity heartbeat sound tick
            const local = msg.room.players.find((p: Player) => p.id === msg.playerId);
            if (local && !local.isDead) {
              const ghost = msg.room.ghost;
              const dist = Math.hypot(local.x - ghost.x, local.y - ghost.y);
              if (dist < 260) {
                const ratio = Math.max(0, 1 - dist / 260);
                // heartbeat pulse interval adjusts based on proximity ratio
                if (Math.random() < ratio * 0.4 + 0.1) {
                  triggerHeartbeatPulse(ratio);
                }
              }
            }
            break;
          }

          case "LOBBY_UPDATE": {
            if (room) {
              setRoom({ ...room, players: msg.players });
            }
            break;
          }

          case "PLAYER_JOINED": {
            if (room) {
              setRoom({ ...room, players: msg.players });
            }
            playClickSFX();
            break;
          }

          case "PLAYER_LEFT": {
            if (room) {
              setRoom({ ...room, players: msg.players, hostId: msg.hostId });
            }
            break;
          }

          case "GAME_STARTED": {
            setRoom(msg.room);
            playClickSFX();
            break;
          }

          case "NEW_CHAT": {
            setRoom((prev) => {
              if (!prev) return null;
              return {
                ...prev,
                chatMessages: [...prev.chatMessages, msg.message]
              };
            });
            break;
          }

          case "JUMP_SCARE": {
            if (msg.playerId === playerId) {
              playJumpScareSFX();
              alert(msg.message);
            }
            break;
          }

          case "NOTIFICATION": {
            alert(msg.text);
            break;
          }

          case "ERROR": {
            alert(msg.message);
            setRoom(null);
            break;
          }
        }
      } catch (err) {
        console.error("Error parsing WS packet", err);
      }
    };

    ws.onclose = () => {
      console.log("WebSocket connection closed.");
    };

    ws.onerror = (err) => {
      console.error("WebSocket error", err);
    };
  };

  // Reconnection and cleanups
  useEffect(() => {
    return () => {
      if (wsRef.current) wsRef.current.close();
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
    };
  }, []);

  // Outbound socket emitter wrappers
  const handleJoinLobby = (code: string, username: string) => {
    setIsOffline(false);
    startAudioContext();
    connectToSocket(code, username);
  };

  const handleCreateLobby = (username: string) => {
    setIsOffline(false);
    startAudioContext();
    const code = Math.random().toString(36).substring(2, 6).toUpperCase();
    connectToSocket(code, username);
  };

  const handleStartOfflineExpedition = (username: string) => {
    startAudioContext();
    setIsOffline(true);
    setPlayerId("solo_player");
    setLobbyCode("SOLO");

    const objectsCopy = JSON.parse(JSON.stringify(INITIAL_OBJECTS));

    const initialOfflineRoom: GameRoom = {
      id: "room_solo",
      code: "SOLO",
      hostId: "solo_player",
      players: [
        {
          id: "solo_player",
          name: username,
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
          inventory: ["Flashlight"], // Start with a flashlight
          color: "#0d9488",
          isDead: false,
          isSpectator: false,
          currentRoom: "Safe Start Grid",
          ping: 0,
          ready: true,
          flashlightOn: false,
          flashlightCharge: 100,
          score: 0
        }
      ],
      gameState: GameState.PLAYING,
      items: buildRandomizedItems(),
      objects: objectsCopy,
      ghost: {
        x: 800,
        y: 600,
        targetX: 800,
        targetY: 600,
        state: GhostState.PATROL,
        speed: 1.2,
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
      timeLeft: 600,
      generatorOn: true,
      laserPhase: "GREEN",
      laserTimer: 6,
      chatMessages: [
        {
          id: "msg_init",
          senderId: "system",
          senderName: "SYSTEM",
          text: "🏚️ WELCOME TO THE HAUNTED HOUSE! The Spooky Ghost (Granny) is hunting you. Find car parts, fuel, and keys. Fix the Escape Vehicle in the attic/garage to escape!",
          timestamp: Date.now(),
          isSystem: true
        }
      ],
      achievements: []
    };
    setRoom(initialOfflineRoom);
  };

  const handleStartGame = () => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "START_GAME" }));
    }
  };

  const handleToggleReady = () => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "TOGGLE_READY" }));
    }
  };

  const handleLeaveRoom = () => {
    if (wsRef.current) {
      wsRef.current.close();
    }
    setRoom(null);
    setPlayerId(null);
    setIsOffline(false);
    if (playerStats) {
      fetchStats(playerStats.username);
    }
  };

  const handleSendChat = (text: string) => {
    const newMsg = {
      id: `msg_${Date.now()}_${Math.random()}`,
      senderId: playerId || "unknown",
      senderName: room?.players.find(p => p.id === playerId)?.name || "System",
      text,
      timestamp: Date.now(),
      isSystem: false
    };
    if (isOffline) {
      setRoom(prev => {
        if (!prev) return null;
        return {
          ...prev,
          chatMessages: [...prev.chatMessages, newMsg]
        };
      });
    } else if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "SEND_CHAT", text }));
    }
  };

  const handleMove = (x: number, y: number, angle: number, isSprinting: boolean, isCrouching: boolean, isLeaning: "none" | "left" | "right") => {
    if (isOffline) {
      setRoom(prev => {
        if (!prev) return null;
        const updatedPlayers = prev.players.map(p => {
          if (p.id === "solo_player") {
            let stamina = p.stamina;
            if (isSprinting) {
              stamina = Math.max(0, stamina - 0.4);
            } else {
              stamina = Math.min(100, stamina + 0.3);
            }
            return {
              ...p,
              x,
              y,
              angle,
              isSprinting: isSprinting && stamina > 5,
              isCrouching,
              isLeaning,
              stamina,
              currentRoom: getRoomAt(x, y)
            };
          }
          return p;
        });
        return { ...prev, players: updatedPlayers };
      });
    } else if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: "MOVE",
        x,
        y,
        angle,
        isSprinting,
        isCrouching,
        isLeaning
      }));
    }
  };

  const handleInteract = (objectId: string) => {
    playClickSFX();
    if (isOffline) {
      setRoom(prev => {
        if (!prev) return null;
        const player = { ...prev.players[0] };
        const objects = prev.objects.map(obj => {
          if (obj.id === objectId) {
            if (obj.type === "door") {
              if (obj.isLocked) {
                const keyIdx = player.inventory.findIndex(k => k === obj.keyRequired);
                if (keyIdx !== -1) {
                  player.inventory.splice(keyIdx, 1);
                  return { ...obj, isLocked: false, isOpen: true };
                } else {
                  alert(`This door requires ${obj.keyRequired?.replace("_", " ")}`);
                }
              } else {
                return { ...obj, isOpen: !obj.isOpen };
              }
            }
            if (obj.type === "cabinet") {
              if (!obj.isOpen) {
                const contents = obj.itemsInside || [];
                const newItems = [...prev.items];
                contents.forEach((itemType, idx) => {
                  newItems.push({
                    id: `item_loot_${Date.now()}_${idx}`,
                    type: itemType,
                    x: obj.x + Math.random() * 20 - 10,
                    y: obj.y + Math.random() * 20 - 10,
                    roomName: obj.roomName,
                    isCollected: false,
                    collectedBy: null,
                    isInstalled: false
                  });
                });
                return { ...obj, isOpen: true, itemsInside: [] };
              }
            }
            if (obj.type === "closet" || obj.type === "bed") {
              player.isHiding = !player.isHiding;
              player.hidingPlaceId = player.isHiding ? obj.id : null;
              if (player.isHiding) player.flashlightOn = false;
            }
            if (obj.type === "fusebox") {
              prev.generatorOn = true;
              prev.ghost.powerOutage = false;
              alert("💡 You restored the mansion electrical generator fusebox!");
            }
          }
          return obj;
        });
        return { ...prev, objects, players: [player] };
      });
    } else if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "INTERACT", objectId }));
    }
  };

  const handlePickupItem = (itemId: string) => {
    playClickSFX();
    if (isOffline) {
      setRoom(prev => {
        if (!prev) return null;
        const player = { ...prev.players[0] };
        if (player.inventory.length >= 4) {
          alert("Your inventory is full!");
          return prev;
        }
        const items = prev.items.map(item => {
          if (item.id === itemId && !item.isCollected) {
            player.inventory = [...player.inventory, item.type];
            player.score += 50;
            return { ...item, isCollected: true, collectedBy: "solo_player" };
          }
          return item;
        });
        return { ...prev, items, players: [player] };
      });
    } else if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "PICKUP_ITEM", itemId }));
    }
  };

  const handleDropItem = (itemType: ItemType) => {
    playClickSFX();
    if (isOffline) {
      setRoom(prev => {
        if (!prev) return null;
        const player = { ...prev.players[0] };
        const idx = player.inventory.indexOf(itemType);
        if (idx !== -1) {
          player.inventory.splice(idx, 1);
          const newItems = [
            ...prev.items,
            {
              id: `item_drop_${Date.now()}`,
              type: itemType,
              x: player.x + (Math.random() * 20 - 10),
              y: player.y + (Math.random() * 20 - 10),
              roomName: player.currentRoom,
              isCollected: false,
              collectedBy: null,
              isInstalled: false
            }
          ];
          return { ...prev, items: newItems, players: [player] };
        }
        return prev;
      });
    } else if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "DROP_ITEM", itemType }));
    }
  };

  const handleRechargeBattery = () => {
    playClickSFX();
    if (isOffline) {
      setRoom(prev => {
        if (!prev) return null;
        const player = { ...prev.players[0] };
        const battIdx = player.inventory.indexOf("Battery");
        if (battIdx !== -1) {
          player.inventory.splice(battIdx, 1);
          player.flashlightCharge = 100;
          alert("Flashlight battery fully charged!");
          return { ...prev, players: [player] };
        } else {
          alert("You don't have a Battery in your inventory!");
        }
        return prev;
      });
    } else if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "RECHARGE_BATTERY" }));
    }
  };

  const handleInstallPart = (partType: ItemType) => {
    playClickSFX();
    if (isOffline) {
      setRoom(prev => {
        if (!prev) return null;
        const player = { ...prev.players[0] };
        const vehicle = prev.objects.find(o => o.id === "vehicle");
        if (vehicle) {
          const partIdx = player.inventory.indexOf(partType);
          if (partIdx !== -1) {
            const vehiclePartsNeeded = [
              "Engine_Part", "Wheel", "Wheel", "Wheel", "Wheel",
              "Steering_Wheel", "Seat", "Car_Frame", "Fuel"
            ];
            const alreadyInstalled = vehicle.installedParts || [];
            const countInNeeded = vehiclePartsNeeded.filter(p => p === partType).length;
            const countInInstalled = alreadyInstalled.filter(p => p === partType).length;

            if (countInInstalled < countInNeeded) {
              player.inventory.splice(partIdx, 1);
              const updatedInstalled = [...alreadyInstalled, partType];
              vehicle.installedParts = updatedInstalled;

              const progress = Math.round((updatedInstalled.length / vehiclePartsNeeded.length) * 100);
              prev.escapeProgress = progress;
              player.score += 200;

              const objects = prev.objects.map(o => o.id === "vehicle" ? { ...o, installedParts: updatedInstalled } : o);
              alert(`🔧 Installed ${partType.replace("_", " ")}! Escape Progress: ${progress}%`);
              return { ...prev, objects, players: [player] };
            } else {
              alert(`Vehicle already has sufficient ${partType.replace("_", " ")} installed!`);
            }
          }
        }
        return prev;
      });
    } else if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "INSTALL_VEHICLE_PART", partType }));
    }
  };

  const handleEscapeVehicle = () => {
    if (isOffline) {
      setRoom(prev => {
        if (!prev) return null;
        if (prev.escapeProgress >= 100) {
          return { ...prev, gameState: GameState.VICTORY };
        } else {
          alert("Vehicle is not fully repaired yet!");
        }
        return prev;
      });
    } else if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "ESCAPE_VEHICLE" }));
    }
  };

  const handleRevivePlayer = (targetId: string) => {
    if (isOffline) {
      // Offline is solo play
    } else if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "REVIVE_PLAYER", targetPlayerId: targetId }));
    }
  };

  // Toggle local flashlight state (F key)
  useEffect(() => {
    const handleFKey = (e: KeyboardEvent) => {
      if (e.key === "f" || e.key === "F") {
        if (room && room.gameState === GameState.PLAYING) {
          playClickSFX();
          if (isOffline) {
            setRoom(prev => {
              if (!prev) return null;
              const player = { ...prev.players[0] };
              if (!player.isHiding && player.flashlightCharge > 0) {
                player.flashlightOn = !player.flashlightOn;
              }
              return { ...prev, players: [player] };
            });
          } else if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ type: "TOGGLE_FLASHLIGHT" }));
          }
        }
      }
    };
    window.addEventListener("keydown", handleFKey);
    return () => window.removeEventListener("keydown", handleFKey);
  }, [room, isOffline]);

  // Offline simulation tick (runs once per second)
  useEffect(() => {
    if (!isOffline || !room || room.gameState !== GameState.PLAYING) return;

    const interval = setInterval(() => {
      setRoom((prev) => {
        if (!prev) return null;
        if (prev.gameState !== GameState.PLAYING) return prev;

        // 1. Tick time left
        const newTimeLeft = Math.max(0, prev.timeLeft - 1);
        if (newTimeLeft === 0) {
          alert("⏱️ Time ran out! The heavy fog rolls in and traps you forever.");
          return { ...prev, timeLeft: 0, gameState: GameState.GAME_OVER };
        }

        // 2. Battery consumption
        const updatedPlayers = prev.players.map((p) => {
          if (p.id === "solo_player") {
            let charge = p.flashlightCharge;
            let flOn = p.flashlightOn;
            if (flOn) {
              charge = Math.max(0, charge - 0.4);
              if (charge <= 0) flOn = false;
            }
            return { ...p, flashlightCharge: charge, flashlightOn: flOn };
          }
          return p;
        });

        // 3. Proximity heartbeats & horror audio
        const local = updatedPlayers[0];
        if (local && !local.isDead) {
          const ghost = prev.ghost;
          const dist = Math.hypot(local.x - ghost.x, local.y - ghost.y);
          if (dist < 260) {
            const ratio = Math.max(0, 1 - dist / 260);
            if (Math.random() < ratio * 0.4 + 0.1) {
              triggerHeartbeatPulse(ratio);
            }
          }
        }

        return {
          ...prev,
          timeLeft: newTimeLeft,
          players: updatedPlayers
        };
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [isOffline, room?.gameState]);

  // No laser timer is active since the game is a classic house ghost game
  useEffect(() => {
    // Laser phase system removed
  }, [isOffline, room?.gameState]);

  // Smooth Local Ghost update tick
  useEffect(() => {
    if (!isOffline || !room || room.gameState !== GameState.PLAYING) return;

    const interval = setInterval(() => {
      setRoom((prev) => {
        if (!prev || prev.gameState !== GameState.PLAYING) return prev;
        
        // Clone ghost
        const ghost = { ...prev.ghost };
        const player = { ...prev.players[0] };
        if (player.isDead) return prev;

        const dist = Math.hypot(player.x - ghost.x, player.y - ghost.y);

        // Stamina drain/regen in fast loop
        let stamina = player.stamina;
        if (player.isSprinting) {
          stamina = Math.max(0, stamina - 1.2);
        } else {
          stamina = Math.min(100, stamina + 0.6);
        }
        player.stamina = stamina;
        if (stamina < 5) player.isSprinting = false;

        // Detection ranges
        const detectRange = player.flashlightOn ? 350 : player.isSprinting ? 280 : player.isCrouching ? 100 : 180;
        const isHiding = player.isHiding;

        if (ghost.state === GhostState.PATROL) {
          ghost.speed = 1.3 * ghost.rageLevel;
          const distToTarget = Math.hypot(ghost.targetX - ghost.x, ghost.targetY - ghost.y);
          if (distToTarget < 20) {
            const randomRoom = ROOMS[Math.floor(Math.random() * ROOMS.length)];
            ghost.targetX = randomRoom.x + randomRoom.width / 2;
            ghost.targetY = randomRoom.y + randomRoom.height / 2;
          }

          if (!isHiding && dist < detectRange) {
            ghost.state = GhostState.CHASE;
            ghost.targetPlayerId = player.id;
          }
        } else if (ghost.state === GhostState.CHASE) {
          ghost.speed = 2.4 * ghost.rageLevel;
          if (isHiding) {
            ghost.state = GhostState.INVESTIGATE;
            ghost.targetX = player.x;
            ghost.targetY = player.y;
          } else {
            ghost.targetX = player.x;
            ghost.targetY = player.y;

            if (dist < 45) {
              // BLOODY GIRL INSTANT DEATH MECHANIC!
              player.isDead = true;
              player.health = 0;
              player.flashlightOn = false;
              playJumpScareSFX();
              alert("😱 THE BLOODY GIRL GHOST SPOTTED AND CONSUMED YOUR SOUL!");
              return {
                ...prev,
                players: [player],
                gameState: GameState.GAME_OVER
              };
            }
          }
        } else if (ghost.state === GhostState.INVESTIGATE) {
          ghost.speed = 1.6 * ghost.rageLevel;
          const distToTarget = Math.hypot(ghost.targetX - ghost.x, ghost.targetY - ghost.y);
          if (distToTarget < 15) {
            ghost.state = GhostState.PATROL;
          }
          if (!isHiding && dist < detectRange) {
            ghost.state = GhostState.CHASE;
            ghost.targetPlayerId = player.id;
          }
        }

        // Move ghost coordinates
        const dx = ghost.targetX - ghost.x;
        const dy = ghost.targetY - ghost.y;
        const pathDist = Math.hypot(dx, dy);
        if (pathDist > 2) {
          ghost.x += (dx / pathDist) * ghost.speed;
          ghost.y += (dy / pathDist) * ghost.speed;
        }

        return {
          ...prev,
          ghost,
          players: [player]
        };
      });
    }, 50);

    return () => clearInterval(interval);
  }, [isOffline, room?.gameState]);

  return (
    <div className="min-h-screen bg-[#020204] text-gray-200 select-none overflow-hidden relative">
      {/* Floating control buttons */}
      <div className="absolute top-4 right-4 z-50 flex items-center gap-3">
        {/* Procedural Audio Enable prompt indicator */}
        {!audioEnabled ? (
          <button
            onClick={startAudioContext}
            className="flex items-center gap-2 bg-yellow-950/40 border border-yellow-800/40 text-yellow-500 font-bold px-3 py-1.5 rounded-lg text-xs animate-bounce"
          >
            <VolumeX className="w-4.5 h-4.5" />
            <span>Enable Horror Audio</span>
          </button>
        ) : (
          <div className="text-gray-600 bg-black/40 border border-gray-900 px-3 py-1.5 rounded-lg text-xs flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-green-500" />
            <span>Audio Active</span>
          </div>
        )}

        <button
          onClick={() => setShowSettings(!showSettings)}
          className="p-2.5 bg-black/80 border border-gray-900 rounded-lg text-gray-400 hover:text-gray-200 hover:bg-gray-900 transition-colors"
        >
          <Settings className="w-4.5 h-4.5" />
        </button>
      </div>

      {/* Settings Panel Overlay */}
      {showSettings && (
        <div className="absolute inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-black/95 border border-red-950/60 p-6 rounded-2xl shadow-2xl space-y-5">
            <h3 className="text-lg font-black text-gray-200 tracking-wider flex items-center gap-2 uppercase border-b border-gray-900 pb-2">
              <Settings className="w-5 h-5 text-red-500" /> System Settings
            </h3>

            <div className="space-y-4 text-xs">
              {/* Volume */}
              <div className="space-y-1.5">
                <div className="flex justify-between text-gray-400">
                  <span>Mansion Master Sound Volume</span>
                  <span>{settings.masterVolume}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={settings.masterVolume}
                  onChange={(e) => setSettings({ ...settings, masterVolume: Number(e.target.value) })}
                  className="w-full h-1 bg-gray-800 rounded-lg appearance-none cursor-pointer accent-red-600"
                />
              </div>

              {/* Sensitivity */}
              <div className="space-y-1.5">
                <div className="flex justify-between text-gray-400">
                  <span>Mouse / Keys Move Velocity</span>
                  <span>{settings.sensitivity}%</span>
                </div>
                <input
                  type="range"
                  min="20"
                  max="100"
                  value={settings.sensitivity}
                  onChange={(e) => setSettings({ ...settings, sensitivity: Number(e.target.value) })}
                  className="w-full h-1 bg-gray-800 rounded-lg appearance-none cursor-pointer accent-red-600"
                />
              </div>

              {/* Graphics Shadows */}
              <div className="space-y-1.5">
                <span className="block text-gray-400">Shadow Occlusion quality</span>
                <div className="grid grid-cols-3 gap-2">
                  {["LOW", "MEDIUM", "HIGH"].map((q) => (
                    <button
                      key={q}
                      onClick={() => setSettings({ ...settings, shadowQuality: q })}
                      className={`py-2 rounded font-mono font-bold tracking-wider border transition-all ${
                        settings.shadowQuality === q
                          ? "bg-red-950/30 border-red-700 text-red-400"
                          : "bg-gray-950 border-gray-900 text-gray-500 hover:text-gray-400"
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <button
              onClick={() => setShowSettings(false)}
              className="w-full bg-red-700 hover:bg-red-600 text-white font-bold py-2.5 rounded-lg text-xs tracking-wider transition-colors"
            >
              Apply Configurations
            </button>
          </div>
        </div>
      )}

      {/* VIEWPORT CONTROLLER */}
      {!room ? (
        <MainMenu
          onJoinLobby={handleJoinLobby}
          onCreateLobby={handleCreateLobby}
          onStartOfflineExpedition={handleStartOfflineExpedition}
          playerStats={playerStats}
          fetchStats={fetchStats}
        />
      ) : room.gameState === GameState.LOBBY ? (
        <LobbyRoom
          lobbyCode={room.code}
          players={room.players}
          playerId={playerId!}
          hostId={room.hostId}
          chatMessages={room.chatMessages}
          onStartGame={handleStartGame}
          onToggleReady={handleToggleReady}
          onLeaveRoom={handleLeaveRoom}
          onSendChat={handleSendChat}
        />
      ) : room.gameState === GameState.PLAYING ? (
        <div className="h-screen w-screen flex flex-col p-4 md:p-6 justify-between gap-4 z-10 relative">
          
          {/* Top Status HUD Header Bar */}
          <div className="flex justify-between items-center bg-black/60 border border-gray-900/50 rounded-xl px-5 py-3 backdrop-blur-sm shadow-lg">
            <div>
              <span className="text-[9px] tracking-[0.2em] text-red-500 uppercase font-black">Escape Survival Operation</span>
              <h3 className="text-sm font-black text-gray-200">INVESTIGATING HAUNTED MANSION</h3>
            </div>

            <div className="flex gap-6 items-center">
              <div className="text-center font-mono">
                <span className="block text-[8px] text-gray-500 uppercase">Room Code</span>
                <span className="text-xs font-black text-red-400 tracking-wider">{room.code}</span>
              </div>

              <div className="text-center font-mono">
                <span className="block text-[8px] text-gray-500 uppercase">Minutes Left</span>
                <span className="text-sm font-black text-gray-100">
                  {Math.floor(room.timeLeft / 60)}:{(room.timeLeft % 60).toString().padStart(2, "0")}
                </span>
              </div>

              <button
                onClick={handleLeaveRoom}
                className="bg-red-950/20 hover:bg-red-950 border border-red-950 hover:border-red-500/50 text-[10px] text-red-400 px-3.5 py-1.5 rounded-lg transition-colors font-semibold"
              >
                Abort
              </button>
            </div>
          </div>

          {/* Core Interactive Mansion viewport Canvas */}
          <div className="flex-grow min-h-[300px] h-[50vh]">
            <GameCanvas
              room={room}
              playerId={playerId!}
              onMove={handleMove}
              onInteract={handleInteract}
              onPickupItem={handlePickupItem}
              onInstallPart={handleInstallPart}
              onRevivePlayer={handleRevivePlayer}
            />
          </div>

          {/* Bottom Floating Vitals & Inventory HUD Drawer */}
          <div className="max-h-[35%] overflow-y-auto">
            <GameHUD
              room={room}
              playerId={playerId!}
              onDropItem={handleDropItem}
              onRechargeBattery={handleRechargeBattery}
              onInstallPart={handleInstallPart}
              onEscapeVehicle={handleEscapeVehicle}
              onSendChat={handleSendChat}
            />
          </div>
        </div>
      ) : (
        /* GAME OVER / VICTORY POST SCENARIO SCREEN */
        <div className="min-h-screen bg-black flex items-center justify-center p-4 z-10 relative">
          <div className="absolute inset-0 bg-radial-at-t from-[#111c14] via-[#020204] to-[#010101] opacity-90 pointer-events-none" />

          <div className="w-full max-w-xl bg-black/95 border border-red-950 p-8 rounded-2xl shadow-2xl text-center space-y-6 relative z-10">
            {room.gameState === GameState.VICTORY ? (
              <div className="space-y-3">
                <div className="w-16 h-16 bg-green-950/40 border border-green-500 text-green-400 rounded-full flex items-center justify-center mx-auto mb-2 shadow-[0_0_15px_rgba(34,197,94,0.3)] animate-pulse">
                  <Trophy className="w-8 h-8" />
                </div>
                <h1 className="text-3xl font-black text-green-400 tracking-wider">EXPEDITION SUCCESSFUL</h1>
                <p className="text-xs text-gray-400 max-w-md mx-auto">
                  Against all odds, your investigator team survived! The vehicle started up, broke through the heavy iron gates, and drove away from the nightmare.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="w-16 h-16 bg-red-950/40 border border-red-500 text-red-500 rounded-full flex items-center justify-center mx-auto mb-2 shadow-[0_0_15px_rgba(239,68,68,0.3)] animate-pulse">
                  <Skull className="w-8 h-8" />
                </div>
                <h1 className="text-3xl font-black text-red-500 tracking-wider">EXPEDITION ELIMINATED</h1>
                <p className="text-xs text-gray-400 max-w-md mx-auto">
                  The darkness claims another squad of fools. Nobody survived. Your names are added to the forgotten logs of the mansion.
                </p>
              </div>
            )}

            <hr className="border-gray-900" />

            <div className="space-y-4">
              <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider">Investigator Results Panel</h4>
              
              <div className="grid grid-cols-2 gap-3 max-h-[160px] overflow-y-auto">
                {room.players.map((p) => (
                  <div key={p.id} className="bg-black border border-gray-900 p-3 rounded-xl text-left flex justify-between items-center">
                    <div>
                      <span className="block text-xs font-semibold text-gray-300">{p.name}</span>
                      <span className="text-[9px] font-mono text-gray-500 uppercase mt-0.5 block">SCORE: {p.score} pts</span>
                    </div>

                    <span className={`text-[10px] font-bold uppercase font-mono ${p.isDead ? "text-red-500" : "text-green-500"}`}>
                      {p.isDead ? "💀 SLAIN" : "🏆 SURVIVED"}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <button
              onClick={handleLeaveRoom}
              className="w-full bg-gradient-to-r from-red-800 to-red-600 hover:from-red-700 hover:to-red-500 text-white font-black py-3 rounded-xl text-xs uppercase tracking-widest transition-colors shadow-lg flex items-center justify-center gap-2 border border-red-500"
            >
              <RefreshCw className="w-4 h-4" />
              Return to Control Room
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
