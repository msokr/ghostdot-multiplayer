/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useEffect, useState } from "react";
import { GameRoom, Player, GhostState } from "../types";
import { ROOMS, MANSION_WIDTH, MANSION_HEIGHT, getRoomAt } from "../mansionData";

interface GameCanvasProps {
  room: GameRoom;
  playerId: string;
  onMove: (x: number, y: number, angle: number, isSprinting: boolean, isCrouching: boolean, isLeaning: "none" | "left" | "right") => void;
  onInteract: (objectId: string) => void;
  onPickupItem: (itemId: string) => void;
  onInstallPart: (partType: string) => void;
  onRevivePlayer: (targetId: string) => void;
}

export default function GameCanvas({
  room,
  playerId,
  onMove,
  onInteract,
  onPickupItem,
  onInstallPart,
  onRevivePlayer
}: GameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [promptMessage, setPromptMessage] = useState<string | null>(null);
  const [lightningFlash, setLightningFlash] = useState(false);
  const [isMouseLocked, setIsMouseLocked] = useState(false);

  // Sync pointer lock state
  useEffect(() => {
    const handleLockChange = () => {
      setIsMouseLocked(document.pointerLockElement === canvasRef.current);
    };
    document.addEventListener("pointerlockchange", handleLockChange);
    return () => {
      document.removeEventListener("pointerlockchange", handleLockChange);
    };
  }, []);

  // Sync properties to refs to prevent rendering loops inside requestAnimationFrame
  const roomRef = useRef(room);
  const playerIdRef = useRef(playerId);
  const onMoveRef = useRef(onMove);
  const lightningFlashRef = useRef(lightningFlash);

  useEffect(() => {
    roomRef.current = room;
  }, [room]);

  useEffect(() => {
    playerIdRef.current = playerId;
  }, [playerId]);

  useEffect(() => {
    onMoveRef.current = onMove;
  }, [onMove]);

  useEffect(() => {
    lightningFlashRef.current = lightningFlash;
  }, [lightningFlash]);

  // Local movement key states
  const keysPressed = useRef<{ [key: string]: boolean }>({});
  const playerPos = useRef({ x: 800, y: 1500, angle: -Math.PI / 2 });

  // Free Fire battle-royale grade smooth camera physics refs
  const cameraPos = useRef({ x: 800, y: 1500, angle: -Math.PI / 2, bobbing: 0, fov: Math.PI / 3.2 });
  const currentVelocity = useRef(0);
  const screenShake = useRef(0);
  const prevHealth = useRef(100);

  // Handle keyboard inputs
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      keysPressed.current[key] = true;

      // Handle direct interaction keys
      if (e.key === "e" || e.key === "E") {
        triggerContextInteraction();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      keysPressed.current[key] = false;
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [room, playerId]);

  // Mouse look view rotation with pointer lock support (Free Fire shooter feel)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || room.gameState !== "PLAYING") return;

    const handleMouseMove = (e: MouseEvent) => {
      const isDragging = e.buttons === 1;
      const isPointerLocked = document.pointerLockElement === canvas;
      
      // If pointer is locked or player is dragging the left mouse button, rotate view smoothly!
      if (isPointerLocked || isDragging) {
        const sensitivity = isPointerLocked ? 0.0022 : 0.004;
        playerPos.current.angle += e.movementX * sensitivity;
      }
    };

    const handleCanvasClick = () => {
      if (room.gameState === "PLAYING") {
        canvas.requestPointerLock?.();
      }
    };

    canvas.addEventListener("mousemove", handleMouseMove);
    canvas.addEventListener("click", handleCanvasClick);

    return () => {
      canvas.removeEventListener("mousemove", handleMouseMove);
      canvas.removeEventListener("click", handleCanvasClick);
    };
  }, [room.gameState]);

  // Sync initial position of local player from server
  useEffect(() => {
    const local = room.players.find((p) => p.id === playerId);
    if (local) {
      playerPos.current.x = local.x;
      playerPos.current.y = local.y;
      playerPos.current.angle = local.angle;
    }
  }, [playerId]);

  // Context interaction resolver
  const triggerContextInteraction = () => {
    const local = room.players.find((p) => p.id === playerId);
    if (!local || local.isDead) return;

    // 1. Check nearby interactive objects
    let closestObj: any = null;
    let minDist = 70;

    room.objects.forEach((obj) => {
      const dist = Math.hypot(obj.x + obj.width / 2 - local.x, obj.y + obj.height / 2 - local.y);
      if (dist < minDist) {
        minDist = dist;
        closestObj = obj;
      }
    });

    if (closestObj) {
      if (closestObj.id === "vehicle") {
        // Vehicle repair/escape is handled via HUD button, but we prompt instructions
        return;
      }
      onInteract(closestObj.id);
      return;
    }

    // 2. Check nearby loot items on floor for pickup
    let closestItem: any = null;
    let minItemDist = 50;

    room.items.forEach((item) => {
      if (item.isCollected) return;
      const dist = Math.hypot(item.x - local.x, item.y - local.y);
      if (dist < minItemDist) {
        minItemDist = dist;
        closestItem = item;
      }
    });

    if (closestItem) {
      onPickupItem(closestItem.id);
      return;
    }

    // 3. Check nearby dead players for revive
    let closestDeadPlayer: any = null;
    let minReviveDist = 60;

    room.players.forEach((p) => {
      if (!p.isDead || p.id === playerId) return;
      const dist = Math.hypot(p.x - local.x, p.y - local.y);
      if (dist < minReviveDist) {
        minReviveDist = dist;
        closestDeadPlayer = p;
      }
    });

    if (closestDeadPlayer) {
      onRevivePlayer(closestDeadPlayer.id);
    }
  };

  // Main rendering loop (RequestAnimationFrame)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId: number;
    let rainDrops: { x: number; y: number; length: number; speed: number }[] = [];
    for (let i = 0; i < 60; i++) {
      rainDrops.push({
        x: Math.random() * 1000,
        y: Math.random() * 800,
        length: Math.random() * 10 + 5,
        speed: Math.random() * 8 + 6
      });
    }

    const render = () => {
      const room = roomRef.current;
      const playerId = playerIdRef.current;
      const onMove = onMoveRef.current;
      const lightningFlash = lightningFlashRef.current;

      if (!room || !playerId) {
        animId = requestAnimationFrame(render);
        return;
      }

      const local = room.players.find((p) => p.id === playerId);
      if (!local) {
        animId = requestAnimationFrame(render);
        return;
      }

      // Track screen damage shake triggers
      if (local.health < prevHealth.current) {
        screenShake.current = Math.min(25, screenShake.current + 18);
      }
      prevHealth.current = local.health;

      // Apply screen shake
      ctx.save();
      if (screenShake.current > 0.1) {
        const sx = (Math.random() - 0.5) * screenShake.current;
        const sy = (Math.random() - 0.5) * screenShake.current;
        ctx.translate(sx, sy);
        screenShake.current *= 0.88; // fade out screen shake
      }

      // Handle Local Player Movement Input Physics with Battle Royale Inertia
      if (!local.isDead && !local.isHiding) {
        const isSprinting = !!keysPressed.current["shift"] && local.stamina > 5;
        const isCrouching = !!keysPressed.current["c"] || !!keysPressed.current["control"];

        // Turn player angle with Arrow Keys or A/D if not pointer locked
        const isPointerLocked = document.pointerLockElement === canvasRef.current;
        const turnSpeed = 0.045;
        let angleChanged = false;
        
        if (keysPressed.current["arrowleft"]) {
          playerPos.current.angle -= turnSpeed;
          angleChanged = true;
        } else if (keysPressed.current["a"] && !isPointerLocked) {
          playerPos.current.angle -= turnSpeed;
          angleChanged = true;
        }

        if (keysPressed.current["arrowright"]) {
          playerPos.current.angle += turnSpeed;
          angleChanged = true;
        } else if (keysPressed.current["d"] && !isPointerLocked) {
          playerPos.current.angle += turnSpeed;
          angleChanged = true;
        }

        // Strafe Left/Right if pointer locked using A/D keys
        let strafeStep = 0;
        if (isPointerLocked) {
          if (keysPressed.current["a"]) strafeStep = -1;
          if (keysPressed.current["d"]) strafeStep = 1;
        }

        // Forward/Backward movement
        let moveStep = 0;
        if (keysPressed.current["w"] || keysPressed.current["arrowup"]) {
          moveStep = 1;
        }
        if (keysPressed.current["s"] || keysPressed.current["arrowdown"]) {
          moveStep = -1;
        }

        // Velocity interpolation (smooth acceleration/deceleration weight)
        let baseSpeed = 2.4;
        if (isSprinting) baseSpeed = 4.3;
        if (isCrouching) baseSpeed = 1.1;

        const hasInput = moveStep !== 0 || strafeStep !== 0;
        const targetVel = hasInput ? baseSpeed : 0;
        
        // Acceleration coefficient
        currentVelocity.current += (targetVel - currentVelocity.current) * 0.16;

        if (currentVelocity.current > 0.05 || angleChanged) {
          const angle = playerPos.current.angle;
          // Calculate movement vectors combining forward/back and side strafing
          const moveX = Math.cos(angle) * moveStep + Math.cos(angle + Math.PI / 2) * strafeStep;
          const moveY = Math.sin(angle) * moveStep + Math.sin(angle + Math.PI / 2) * strafeStep;

          // Normalize movement vector
          const len = Math.hypot(moveX, moveY);
          const normX = len > 0 ? moveX / len : 0;
          const normY = len > 0 ? moveY / len : 0;

          const nextX = Math.max(50, Math.min(1550, playerPos.current.x + normX * currentVelocity.current));
          const nextY = Math.max(20, Math.min(1580, playerPos.current.y + normY * currentVelocity.current));

          // Simple wall collisions checking
          let collides = false;
          room.objects.forEach((obj) => {
            if (obj.type === "door" && (obj.isLocked || !obj.isOpen)) {
              if (
                nextX + 12 >= obj.x &&
                nextX - 12 <= obj.x + obj.width &&
                nextY + 12 >= obj.y &&
                nextY - 12 <= obj.y + obj.height
              ) {
                collides = true;
              }
            }
          });

          if (!collides && hasInput) {
            playerPos.current.x = nextX;
            playerPos.current.y = nextY;
          }

          // Emit move update
          onMove(
            Math.round(playerPos.current.x),
            Math.round(playerPos.current.y),
            playerPos.current.angle,
            isSprinting,
            isCrouching,
            "none"
          );
        }
      } else if (local.isHiding) {
        // Force sync position to hiding spot object
        const spot = room.objects.find((o) => o.id === local.hidingPlaceId);
        if (spot) {
          playerPos.current.x = spot.x + spot.width / 2;
          playerPos.current.y = spot.y + spot.height / 2;
        }
      }

      // Check context prompt hints
      updateActionPrompts(local);

      // --- 3D OVER-THE-SHOULDER RENDERING ENGINE ---
      const width = canvas.width;
      const height = canvas.height;

      // Reset view with deep cyberpunk arena colors
      ctx.fillStyle = "#010103";
      ctx.fillRect(0, 0, width, height);

      // Floor & Ceiling 3D Depth planes
      const floorGrad = ctx.createLinearGradient(0, height / 2, 0, height);
      floorGrad.addColorStop(0, "#080c14");
      floorGrad.addColorStop(1, "#020306");
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, height / 2, width, height / 2);

      // Battle Royale Camera Physics (Slight trailing lag, FOV stretching on speed!)
      const isSprinting = !!keysPressed.current["shift"] && local.stamina > 5;
      const moveStep = (keysPressed.current["w"] || keysPressed.current["arrowup"]) ? 1 : ((keysPressed.current["s"] || keysPressed.current["arrowdown"]) ? -1 : 0);
      const isMoving = moveStep !== 0;

      // Camera bobbing calculations
      let targetBob = 0;
      if (isMoving && !local.isDead) {
        const bobSpeed = isSprinting ? 0.22 : 0.12;
        const bobAmount = isSprinting ? 6 : 3;
        cameraPos.current.bobbing += bobSpeed;
        targetBob = Math.sin(cameraPos.current.bobbing) * bobAmount;
      } else {
        cameraPos.current.bobbing += 0.03;
        targetBob = Math.sin(cameraPos.current.bobbing) * 0.8;
      }

      // Dynamic FOV adjustment (sprinting pulls view outward!)
      const targetFov = isSprinting ? Math.PI / 2.7 : Math.PI / 3.2;
      cameraPos.current.fov += (targetFov - cameraPos.current.fov) * 0.1;

      // Target camera coords: positioned 80-95 units behind the player
      const targetCamDist = isSprinting ? 95 : 80;
      const idealAngle = playerPos.current.angle;

      let angleDiff = idealAngle - cameraPos.current.angle;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      cameraPos.current.angle += angleDiff * 0.15;

      const idealCamX = playerPos.current.x - Math.cos(cameraPos.current.angle) * targetCamDist;
      const idealCamY = playerPos.current.y - Math.sin(cameraPos.current.angle) * targetCamDist;

      // Elastic camera lag follow
      cameraPos.current.x += (idealCamX - cameraPos.current.x) * 0.12;
      cameraPos.current.y += (idealCamY - cameraPos.current.y) * 0.12;

      const cameraX = cameraPos.current.x;
      const cameraY = cameraPos.current.y;
      const cameraAngle = cameraPos.current.angle;
      const fov = cameraPos.current.fov;

      const ceilingGrad = ctx.createLinearGradient(0, 0, 0, height / 2);
      ceilingGrad.addColorStop(0, "#010103");
      ceilingGrad.addColorStop(1, "#04040a");
      ctx.fillStyle = ceilingGrad;
      ctx.fillRect(0, 0, width, height / 2);

      // --- HIGH-FIDELITY SKY BOX ---
      // Distant stars scrolling with camera angle rotation
      const skyOffset = (-cameraAngle * (width / (Math.PI * 1.5))) % width;
      ctx.fillStyle = "rgba(255, 255, 255, 0.4)";
      for (let starIdx = 0; starIdx < 50; starIdx++) {
        const starX = ((starIdx * 79 + skyOffset) + width * 2) % width;
        const starY = (starIdx * 17) % (height * 0.45);
        const starSize = (starIdx % 4 === 0) ? 1.5 : 0.8;
        ctx.beginPath();
        ctx.arc(starX, starY, starSize, 0, Math.PI * 2);
        ctx.fill();
      }

      // Massive Holographic Floating Cyber Moon/Sentry eye
      const eyeX = ((width * 0.5 + skyOffset) + width * 2) % width;
      const eyeY = height * 0.16;
      ctx.save();
      const glowColor = room.laserPhase === "GREEN" ? "rgba(16, 185, 129, " : room.laserPhase === "WARNING" ? "rgba(245, 158, 11, " : "rgba(239, 68, 68, ";
      
      ctx.strokeStyle = glowColor + "0.35)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(eyeX, eyeY, 55, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = glowColor + "0.15)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(eyeX, eyeY, 70, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = "#0b0f19";
      ctx.beginPath();
      ctx.arc(eyeX, eyeY, 40, 0, Math.PI * 2);
      ctx.fill();

      const pupilRadius = 15 + Math.sin(Date.now() / 180) * 3;
      const pupilColor = room.laserPhase === "GREEN" ? "#10b981" : room.laserPhase === "WARNING" ? "#f59e0b" : "#ef4444";
      const pupilGlow = ctx.createRadialGradient(eyeX, eyeY, 2, eyeX, eyeY, pupilRadius * 1.5);
      pupilGlow.addColorStop(0, "#ffffff");
      pupilGlow.addColorStop(0.3, pupilColor);
      pupilGlow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = pupilGlow;
      ctx.beginPath();
      ctx.arc(eyeX, eyeY, pupilRadius * 1.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = pupilColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(eyeX - 35, eyeY);
      ctx.lineTo(eyeX + 35, eyeY);
      ctx.moveTo(eyeX, eyeY - 35);
      ctx.lineTo(eyeX, eyeY + 35);
      ctx.stroke();

      ctx.fillStyle = pupilColor;
      ctx.font = "bold 8px monospace";
      ctx.textAlign = "center";
      ctx.fillText(room.laserPhase === "RED" ? "[ TARGET LOCK ENGAGED ]" : room.laserPhase === "WARNING" ? "[ ACQUIRING SIGNALS ]" : "[ STANDBY SYSTEM ]", eyeX, eyeY + 52);
      ctx.restore();

      // --- PERSPECTIVE FLOOR GRID ---
      ctx.save();
      ctx.strokeStyle = "rgba(16, 185, 129, 0.08)";
      ctx.lineWidth = 1.5;
      const horizonY = height / 2;
      for (let gIdx = -10; gIdx <= 10; gIdx++) {
        const bottomX = (width / 2) + gIdx * (width / 8);
        ctx.beginPath();
        ctx.moveTo(width / 2, horizonY);
        ctx.lineTo(bottomX, height);
        ctx.stroke();
      }

      for (let dIdx = 1; dIdx < 12; dIdx++) {
        const t = dIdx / 12;
        const gridY = horizonY + (height / 2) * (t * t);
        const opacity = 0.12 * (1 - t * 0.5);
        ctx.strokeStyle = `rgba(16, 185, 129, ${opacity})`;
        ctx.beginPath();
        ctx.moveTo(0, gridY);
        ctx.lineTo(width, gridY);
        ctx.stroke();
      }

      ctx.strokeStyle = "rgba(14, 165, 233, 0.15)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(width / 2, horizonY);
      ctx.lineTo(-200, height);
      ctx.moveTo(width / 2, horizonY);
      ctx.lineTo(width + 200, height);
      ctx.stroke();
      ctx.restore();

      const numRays = Math.min(240, Math.floor(width / 3)); // scanline count
      const sliceWidth = width / numRays;
      const maxDepth = 550; // See down the long laser arena!

      const zBuffer = new Array(numRays).fill(maxDepth);

      // Cast scanning rays from the virtual camera eye!
      for (let i = 0; i < numRays; i++) {
        const rayAngle = cameraAngle - (fov / 2) + (i / numRays) * fov;
        let distance = 0;
        let hitObject: any = null;
        let hitType: "wall" | "door" | "object" | "vehicle" = "wall";
        let hitColor = "#0f172a";

        const step = 5;
        let rayX = cameraX;
        let rayY = cameraY;
        const cosAngle = Math.cos(rayAngle);
        const sinAngle = Math.sin(rayAngle);

        while (distance < maxDepth) {
          rayX += cosAngle * step;
          rayY += sinAngle * step;
          distance += step;

          // Border walls bounding the long linear stadium
          if (rayX < 50 || rayX > 1550 || rayY < 20 || rayY > 1580) {
            hitType = "wall";
            if (rayY > 1200) {
              hitColor = "#0d9488"; // Green Sector Alpha wall accents
            } else if (rayY > 800) {
              hitColor = "#d97706"; // Amber Sector Beta wall accents
            } else {
              hitColor = "#dc2626"; // Crimson Sector Finish wall accents
            }
            break;
          }

          // Check interactive objects intersections (Rocket, Gates, Pods)
          let hitFound = false;
          for (let obj of room.objects) {
            if (
              rayX >= obj.x &&
              rayX <= obj.x + obj.width &&
              rayY >= obj.y &&
              rayY <= obj.y + obj.height
            ) {
              if (obj.type === "door") {
                if (obj.isLocked || !obj.isOpen) {
                  hitObject = obj;
                  hitType = "door";
                  hitColor = obj.isLocked ? "#ef4444" : "#475569";
                  hitFound = true;
                  break;
                }
              } else if (obj.type === "vehicle") {
                hitObject = obj;
                hitType = "vehicle";
                hitColor = "#e11d48"; // Escape rocket glowing red
                hitFound = true;
                break;
              } else {
                hitObject = obj;
                hitType = "object";
                hitColor = "#1e293b"; // Hiding pods
                hitFound = true;
                break;
              }
            }
          }

          if (hitFound) break;
        }

        zBuffer[i] = distance;
        const hitX = rayX;
        const hitY = rayY;

        // Draw vertical column wall slices with realistic sci-fi textures
        const correctedDist = distance * Math.cos(rayAngle - cameraAngle);
        const sliceHeight = Math.min(height, (height * 140) / Math.max(10, correctedDist));
        const yTop = (height - sliceHeight) / 2;

        // Flashlight beam illumination
        let isLit = false;
        if (local.flashlightOn && local.flashlightCharge > 0) {
          const angleDiff = Math.abs(rayAngle - playerPos.current.angle);
          if (angleDiff < Math.PI / 8 && distance < 280) {
            isLit = true;
          }
        }

        let lightLevel = isLit ? Math.max(0.1, 1 - distance / 280) : Math.max(0.01, 0.15 - distance / maxDepth);
        if (lightningFlash) lightLevel = 1.0;

        // Texture calculations based on hit coordinates (0-63 scale)
        const texU = Math.floor(hitX + hitY) % 64;

        ctx.save();
        ctx.globalAlpha = lightLevel;

        if (hitType === "wall") {
          // --- DETAILED CREEPY WALLPAPER & WOOD WAINSCOTING ---
          // Top 72% is vintage striped wallpaper (the house have colors)
          ctx.fillStyle = hitColor;
          ctx.fillRect(i * sliceWidth, yTop, sliceWidth + 1, sliceHeight * 0.72);

          // Wallpaper stripe patterns
          if (texU % 16 < 4) {
            ctx.fillStyle = "rgba(0, 0, 0, 0.18)"; // elegant shadowed stripe
            ctx.fillRect(i * sliceWidth, yTop, sliceWidth + 1, sliceHeight * 0.72);
          } else if (texU % 16 > 12) {
            ctx.fillStyle = "rgba(255, 255, 255, 0.08)"; // subtle highlight stripe
            ctx.fillRect(i * sliceWidth, yTop, sliceWidth + 1, sliceHeight * 0.72);
          }

          // Golden-bronze divider picture rail molding separating wallpaper from wood
          ctx.fillStyle = "#ca8a04"; 
          ctx.fillRect(i * sliceWidth, yTop + sliceHeight * 0.70, sliceWidth + 1, Math.max(1, sliceHeight * 0.02));

          // Bottom 28% is antique mahogany wood-panel wainscoting
          ctx.fillStyle = "#3b1e08"; 
          ctx.fillRect(i * sliceWidth, yTop + sliceHeight * 0.72, sliceWidth + 1, sliceHeight * 0.28);

          // Vertical wood grain planks
          if (texU % 8 < 2) {
            ctx.fillStyle = "#221003"; // darker gaps
            ctx.fillRect(i * sliceWidth, yTop + sliceHeight * 0.72, sliceWidth + 1, sliceHeight * 0.28);
          }
        } else if (hitType === "door") {
          // --- ANTIQUE PANEL WOODEN DOOR ---
          ctx.fillStyle = "#4a2406"; // Dark oak wood base
          ctx.fillRect(i * sliceWidth, yTop, sliceWidth + 1, sliceHeight);

          // Left/Right recessed wooden panel grooves
          if (texU > 8 && texU < 56) {
            ctx.fillStyle = "#271201"; // recessed groove shadow
            ctx.fillRect(i * sliceWidth, yTop + sliceHeight * 0.12, sliceWidth + 1, sliceHeight * 0.76);
            ctx.fillStyle = "#5c310c"; // lighter inner panels
            ctx.fillRect(i * sliceWidth, yTop + sliceHeight * 0.16, sliceWidth + 1, sliceHeight * 0.68);
          }

          // Large vintage brass lockplate and keyhole mechanism in the center
          ctx.fillStyle = hitObject.isLocked ? "#991b1b" : "#ca8a04"; // Red lock or golden brass
          ctx.fillRect(i * sliceWidth, yTop + sliceHeight * 0.44, sliceWidth + 1, Math.max(2, sliceHeight * 0.08));
        } else if (hitType === "vehicle") {
          // --- RUSTY SPOOKY ESCAPE CAR (THE GRANNY TRUCK) ---
          ctx.fillStyle = "#5c0d0d"; // Old rusty deep maroon metal
          ctx.fillRect(i * sliceWidth, yTop, sliceWidth + 1, sliceHeight);

          // Rust patches and decay grime
          if ((Math.floor(texU / 6) + Math.floor(yTop / 10)) % 3 === 0) {
            ctx.fillStyle = "#3b2314"; // brown dirty rust spots
            ctx.fillRect(i * sliceWidth, yTop, sliceWidth + 1, sliceHeight);
          }

          // Silver vintage radiator grille panels
          if (texU > 16 && texU < 48 && (texU % 4 < 2)) {
            ctx.fillStyle = "#9ca3af"; // chrome grill slots
            ctx.fillRect(i * sliceWidth, yTop + sliceHeight * 0.35, sliceWidth + 1, sliceHeight * 0.4);
          }

          // Headlights (glowing yellow glass lamps!)
          if ((texU > 6 && texU < 16) || (texU > 48 && texU < 58)) {
            ctx.fillStyle = "#fef08a"; // bright golden yellow light bulb
            ctx.fillRect(i * sliceWidth, yTop + sliceHeight * 0.22, sliceWidth + 1, sliceHeight * 0.16);
          }

          // Bottom tire rubber fender
          ctx.fillStyle = "#111827"; 
          ctx.fillRect(i * sliceWidth, yTop + sliceHeight * 0.82, sliceWidth + 1, sliceHeight * 0.18);
        } else if (hitType === "object") {
          // Cloaking pod/Shield barrier with a glass face and cyan glowing shielding ribs
          ctx.fillStyle = "#1e293b";
          ctx.fillRect(i * sliceWidth, yTop, sliceWidth + 1, sliceHeight);

          // Glass shielding window reflection
          if (texU >= 16 && texU <= 48) {
            ctx.fillStyle = "rgba(6, 182, 212, 0.12)"; // cyan glass overlay
            ctx.fillRect(i * sliceWidth, yTop + sliceHeight * 0.2, sliceWidth + 1, sliceHeight * 0.5);
          }

          // Neon glowing defensive shield columns
          if (texU % 16 < 3) {
            ctx.fillStyle = "#06b6d4";
            ctx.globalAlpha = lightLevel * 1.5;
            ctx.fillRect(i * sliceWidth, yTop, sliceWidth + 1, sliceHeight);
          }
        }

        ctx.restore();

        // Perspective grid lines (subtle dark line to keep tiles sharp)
        ctx.strokeStyle = "rgba(0,0,0,0.3)";
        ctx.lineWidth = 0.5;
        ctx.strokeRect(i * sliceWidth, yTop, sliceWidth + 1, sliceHeight);

        // Grid scanner line overlay during warning phase
        if (room.laserPhase === "WARNING" && i % 30 === 0) {
          ctx.fillStyle = "rgba(234, 179, 8, 0.25)";
          ctx.fillRect(i * sliceWidth, yTop, sliceWidth * 2, sliceHeight);
        }

        // Draw HUD details overlay inside the 3D columns
        if (hitType === "door" && distance < 240 && i % 40 === 0) {
          ctx.fillStyle = "rgba(255,255,255,0.85)";
          ctx.font = "bold 8px monospace";
          ctx.fillText(hitObject.isLocked ? "🔒 LOCKED GATE" : "🚪 OPEN GATE", i * sliceWidth - 15, height / 2);
        }
        if (hitType === "vehicle" && distance < 300 && i % 40 === 0) {
          ctx.fillStyle = "#f43f5e";
          ctx.font = "bold 9px monospace";
          ctx.fillText("🚀 ROCKET ESCAPE", i * sliceWidth - 15, height / 2 - 10);
        }
      }

      // Draw warning alarm flashing overlay
      if (room.laserPhase === "RED") {
        const flashIntensity = Math.sin(Date.now() / 100) * 0.5 + 0.5;
        ctx.fillStyle = `rgba(239, 68, 68, ${flashIntensity * 0.12})`;
        ctx.fillRect(0, 0, width, height);

        // Sweeping overhead laser grid!
        ctx.strokeStyle = "rgba(239, 68, 68, 0.7)";
        ctx.lineWidth = 2;
        const laserOffset = (Date.now() / 8) % width;
        for (let l = -width; l < width * 2; l += 150) {
          ctx.beginPath();
          ctx.moveTo(l + laserOffset, 0);
          ctx.lineTo(width / 2, height / 2.2);
          ctx.stroke();
        }
      }

      // --- BILLBOARD RENDERING FOR SPRITES (GHOST, PLAYERS, ITEMS) ---
      interface SpriteBillboard {
        x: number;
        y: number;
        type: "ghost" | "player" | "item";
        ref: any;
        dist: number;
        angleDiff: number;
      }

      const billSprites: SpriteBillboard[] = [];

      // Add the Sentinel drone (Ghost)
      billSprites.push({
        x: room.ghost.x,
        y: room.ghost.y,
        type: "ghost",
        ref: room.ghost,
        dist: 0,
        angleDiff: 0
      });

      // Add local player character sprite in Third Person OTS view!
      billSprites.push({
        x: playerPos.current.x,
        y: playerPos.current.y,
        type: "player",
        ref: local,
        dist: 0,
        angleDiff: 0
      });

      // Add other players
      room.players.forEach(p => {
        if (p.id !== playerId && !p.isHiding) {
          billSprites.push({
            x: p.x,
            y: p.y,
            type: "player",
            ref: p,
            dist: 0,
            angleDiff: 0
          });
        }
      });

      // Add ground items
      room.items.forEach(item => {
        if (!item.isCollected) {
          billSprites.push({
            x: item.x,
            y: item.y,
            type: "item",
            ref: item,
            dist: 0,
            angleDiff: 0
          });
        }
      });

      // Pre-calculate angle values and distance relative to the follow-camera!
      const preparedSprites = billSprites.map(s => {
        const dx = s.x - cameraX;
        const dy = s.y - cameraY;
        const dist = Math.hypot(dx, dy);

        let angle = Math.atan2(dy, dx);
        let angleDiff = angle - cameraAngle;

        while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
        while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;

        return {
          ...s,
          dist,
          angleDiff
        };
      });

      // Sort furthest first so correct depth layered painting is guaranteed
      preparedSprites.sort((a, b) => b.dist - a.dist);

      preparedSprites.forEach(s => {
        // Must be in field of view
        if (Math.abs(s.angleDiff) > fov / 1.3) return;
        if (s.dist < 8 || s.dist > maxDepth) return;

        // Shift local player slightly left for over-the-shoulder offset
        let screenX = (width / 2) + (s.angleDiff / fov) * width;
        if (s.ref.id === playerId) {
          screenX -= width * 0.12; // OTS left shift!
        }

        const colIdx = Math.round((s.angleDiff + fov / 2) / fov * numRays);

        // Only block by walls if it is NOT the local player
        if (s.ref.id !== playerId && colIdx >= 0 && colIdx < numRays) {
          if (s.dist > zBuffer[colIdx] + 15) {
            return; // Occluded behind a solid wall
          }
        }

        // Draw sprite billboards
        const correctedDist = s.dist * Math.cos(s.angleDiff);
        const spriteHeight = Math.min(height, (height * 135) / Math.max(10, correctedDist));
        const spriteWidth = spriteHeight * 0.7;
        const spriteY = (height - spriteHeight) / 2;

        let spriteLight = 1.0;
        if (s.ref.id !== playerId) {
          let isLit = false;
          if (local.flashlightOn && local.flashlightCharge > 0) {
            if (Math.abs(s.angleDiff) < Math.PI / 8 && s.dist < 280) {
              isLit = true;
            }
          }
          spriteLight = isLit ? Math.max(0.1, 1 - s.dist / 280) : Math.max(0.01, 0.15 - s.dist / maxDepth);
          if (lightningFlash) spriteLight = 1.0;
        }

        ctx.save();
        ctx.globalAlpha = spriteLight;

        if (s.ref.id === playerId) {
          // --- DETAILED INVESTIGATOR VISUAL WITH ARMS, LEG AND HAND ---
          const isMoving = local.isSprinting || Math.abs(local.stamina - 100) > 2; // approximation of movement
          const isSprinting = local.isSprinting;
          const isCrouching = local.isCrouching;
          const isDead = local.isDead;

          // Bobbing motion based on speed
          const time = Date.now() / 120;
          const bounce = isMoving 
            ? (isSprinting ? Math.sin(time * 1.5) * (spriteHeight * 0.08) : Math.sin(time) * (spriteHeight * 0.04)) 
            : Math.sin(Date.now() / 300) * (spriteHeight * 0.015);

          ctx.save();
          ctx.translate(screenX, spriteY + bounce + (isCrouching ? spriteHeight * 0.15 : 0));

          // 1. LEFT & RIGHT LEGS (Realistic walking legs)
          const legSwing = isMoving ? Math.sin(time) * (spriteWidth * 0.35) : 0;
          ctx.lineWidth = Math.max(2, spriteWidth * 0.11);
          ctx.lineCap = "round";

          // Left Leg (investigator trouser + boot)
          ctx.strokeStyle = "#1c1917"; // dark trousers
          ctx.beginPath();
          ctx.moveTo(-spriteWidth * 0.15, spriteHeight * 0.72);
          ctx.lineTo(-spriteWidth * 0.15 + legSwing, spriteHeight * 0.96);
          ctx.stroke();
          // Left shoe boot cap
          ctx.fillStyle = "#0c0a09";
          ctx.beginPath();
          ctx.arc(-spriteWidth * 0.15 + legSwing - (legSwing < 0 ? 3 : -3), spriteHeight * 0.96, Math.max(2, spriteWidth * 0.06), 0, Math.PI * 2);
          ctx.fill();

          // Right Leg
          ctx.strokeStyle = "#1c1917";
          ctx.beginPath();
          ctx.moveTo(spriteWidth * 0.15, spriteHeight * 0.72);
          ctx.lineTo(spriteWidth * 0.15 - legSwing, spriteHeight * 0.96);
          ctx.stroke();
          // Right shoe boot cap
          ctx.beginPath();
          ctx.arc(spriteWidth * 0.15 - legSwing - (legSwing > 0 ? -3 : 3), spriteHeight * 0.96, Math.max(2, spriteWidth * 0.06), 0, Math.PI * 2);
          ctx.fill();

          // 2. TORSO (Classic brown detective double-breasted trenchcoat)
          ctx.fillStyle = "#5c3d2e"; // Brown vintage detective coat
          ctx.beginPath();
          ctx.ellipse(0, spriteHeight * 0.52, spriteWidth * 0.32, spriteHeight * 0.22, 0, 0, Math.PI * 2);
          ctx.fill();

          // Coat collar flaps
          ctx.fillStyle = "#442c21"; // darker brown lapels
          ctx.beginPath();
          ctx.moveTo(-spriteWidth * 0.15, spriteHeight * 0.35);
          ctx.lineTo(0, spriteHeight * 0.48);
          ctx.lineTo(-spriteWidth * 0.24, spriteHeight * 0.48);
          ctx.closePath();
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(spriteWidth * 0.15, spriteHeight * 0.35);
          ctx.lineTo(0, spriteHeight * 0.48);
          ctx.lineTo(spriteWidth * 0.24, spriteHeight * 0.48);
          ctx.closePath();
          ctx.fill();

          // White inner shirt collar peeking
          ctx.fillStyle = "#e2e8f0";
          ctx.beginPath();
          ctx.moveTo(-spriteWidth * 0.06, spriteHeight * 0.34);
          ctx.lineTo(spriteWidth * 0.06, spriteHeight * 0.34);
          ctx.lineTo(0, spriteHeight * 0.42);
          ctx.closePath();
          ctx.fill();

          // 3. ARMS AND HANDS (With walking swing animations)
          const armSwing = isMoving ? Math.sin(time) * 0.4 : 0;

          // Left Arm + Hand (holding a notepad or free)
          ctx.fillStyle = "#5c3d2e"; // coat sleeve
          ctx.save();
          ctx.translate(-spriteWidth * 0.28, spriteHeight * 0.42);
          ctx.rotate(-0.2 + armSwing);
          ctx.fillRect(-spriteWidth * 0.08, 0, spriteWidth * 0.14, spriteHeight * 0.22);
          // Left Hand
          ctx.fillStyle = "#fbcfe8"; // peach hand
          ctx.beginPath();
          ctx.arc(0, spriteHeight * 0.22, spriteWidth * 0.07, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          // Right Arm + Hand (holding flashlight pointing forward!)
          ctx.fillStyle = "#5c3d2e"; // coat sleeve
          ctx.save();
          ctx.translate(spriteWidth * 0.28, spriteHeight * 0.42);
          ctx.rotate(0.4 - armSwing);
          ctx.fillRect(-spriteWidth * 0.06, 0, spriteWidth * 0.14, spriteHeight * 0.22);
          // Right Hand
          ctx.fillStyle = "#fbcfe8"; // peach hand
          ctx.beginPath();
          ctx.arc(0, spriteHeight * 0.22, spriteWidth * 0.07, 0, Math.PI * 2);
          ctx.fill();
          // Brass Flashlight held in hand
          ctx.fillStyle = "#ca8a04"; // Brass body
          ctx.fillRect(-2, spriteHeight * 0.22, 4, 12);
          ctx.fillStyle = "#fef08a"; // glowing bezel lens
          ctx.fillRect(-4, spriteHeight * 0.22 + 10, 8, 3);
          ctx.restore();

          // 4. HEAD & HAIR
          ctx.fillStyle = "#fbcfe8"; // Skin peach
          ctx.beginPath();
          ctx.arc(0, spriteHeight * 0.24, spriteWidth * 0.20, 0, Math.PI * 2);
          ctx.fill();

          // Stylish brown detective fedora hat
          ctx.fillStyle = "#292524"; // dark grey fedora hat base
          ctx.beginPath();
          // Brim
          ctx.ellipse(0, spriteHeight * 0.15, spriteWidth * 0.32, spriteHeight * 0.03, 0, 0, Math.PI * 2);
          ctx.fill();
          // Hat Crown
          ctx.fillRect(-spriteWidth * 0.18, spriteHeight * 0.05, spriteWidth * 0.36, spriteHeight * 0.10);
          ctx.fillStyle = "#991b1b"; // red hatband ribbon
          ctx.fillRect(-spriteWidth * 0.18, spriteHeight * 0.12, spriteWidth * 0.36, spriteHeight * 0.03);

          if (isDead) {
            ctx.fillStyle = "rgba(153, 27, 27, 0.65)";
            ctx.fillRect(-spriteWidth * 0.4, spriteHeight * 0.1, spriteWidth * 0.8, spriteHeight * 0.85);
          }

          ctx.restore();

          // Nameplate above head
          ctx.fillStyle = "#f59e0b";
          ctx.font = "bold 9.5px system-ui";
          ctx.textAlign = "center";
          ctx.fillText("YOU (INVESTIGATOR)", screenX, spriteY - 8);

        } else if (s.type === "ghost") {
          // --- TERRIFYING SPOOKY GHOST (GRANNY WITHERED GOWN & WOODEN BAT) ---
          const isChase = room.ghost.state === GhostState.CHASE;
          const time = Date.now() / 150;
          const hoverOffset = Math.sin(time) * (spriteHeight * 0.08);

          ctx.save();
          ctx.translate(screenX, spriteY + hoverOffset);

          // 1. GLOWING GHOSTLY PURPLE/RED AURA
          const auraGlow = ctx.createRadialGradient(0, spriteHeight * 0.4, 10, 0, spriteHeight * 0.4, spriteWidth * 0.8);
          auraGlow.addColorStop(0, isChase ? "rgba(239, 68, 68, 0.45)" : "rgba(139, 92, 246, 0.25)");
          auraGlow.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = auraGlow;
          ctx.beginPath();
          ctx.arc(0, spriteHeight * 0.4, spriteWidth * 0.8, 0, Math.PI * 2);
          ctx.fill();

          // 2. FLOWING OLD SPOOKY GOWN (Fades out dynamically at the bottom)
          const gownGrad = ctx.createLinearGradient(0, spriteHeight * 0.3, 0, spriteHeight * 0.95);
          gownGrad.addColorStop(0, "#d6d3d1"); // Withered dirty grey dress top
          gownGrad.addColorStop(0.5, "#a8a29e"); // middle dress
          gownGrad.addColorStop(1, "rgba(68, 64, 60, 0.0)"); // transparent ghostly mist tail
          ctx.fillStyle = gownGrad;
          ctx.beginPath();
          ctx.moveTo(-spriteWidth * 0.3, spriteHeight * 0.32);
          // Flowy tattered dress gown contour
          ctx.quadraticCurveTo(-spriteWidth * 0.45, spriteHeight * 0.65, -spriteWidth * 0.4, spriteHeight * 0.95);
          ctx.lineTo(spriteWidth * 0.4, spriteHeight * 0.95);
          ctx.quadraticCurveTo(spriteWidth * 0.45, spriteHeight * 0.65, spriteWidth * 0.3, spriteHeight * 0.32);
          ctx.closePath();
          ctx.fill();

          // Blood splatters on dress
          ctx.fillStyle = "#7f1d1d"; // dry blood dark red
          for (let bIdx = 0; bIdx < 4; bIdx++) {
            ctx.beginPath();
            ctx.arc(-spriteWidth * 0.2 + (bIdx * spriteWidth * 0.12), spriteHeight * 0.48 + (bIdx % 2 * 12), 3 + bIdx % 3, 0, Math.PI * 2);
            ctx.fill();
          }

          // 3. CREEPY PALED SKIN SPINDLY ARMS (holding bat!)
          ctx.lineWidth = Math.max(1.5, spriteWidth * 0.05);
          ctx.strokeStyle = "#cbd5e1"; // withered pale light-grey arm skin

          // Left Arm hanging long and limp
          ctx.beginPath();
          ctx.moveTo(-spriteWidth * 0.28, spriteHeight * 0.35);
          ctx.lineTo(-spriteWidth * 0.38, spriteHeight * 0.65);
          ctx.stroke();
          // Left spooky hand/fingers
          ctx.fillStyle = "#cbd5e1";
          ctx.beginPath();
          ctx.arc(-spriteWidth * 0.38, spriteHeight * 0.65, 3, 0, Math.PI * 2);
          ctx.fill();

          // Right Arm raised holding the blood-stained wooden baseball bat
          ctx.beginPath();
          ctx.moveTo(spriteWidth * 0.28, spriteHeight * 0.35);
          ctx.lineTo(spriteWidth * 0.42, spriteHeight * 0.45);
          ctx.stroke();

          // Bloody Wooden Bat
          ctx.save();
          ctx.translate(spriteWidth * 0.42, spriteHeight * 0.45);
          ctx.rotate(0.6 + Math.sin(time * 1.5) * 0.2); // Swing baseball bat threat animation!
          // Bat wooden cylinder handle
          ctx.fillStyle = "#854d0e"; // dark oak wood
          ctx.fillRect(-2, -28, 4, 30);
          // Bat thick skull-basher top
          ctx.fillStyle = "#ca8a04"; // golden baseball wood
          ctx.fillRect(-4, -28, 8, 16);
          // Blood coating on top of the bat
          ctx.fillStyle = "#ef4444";
          ctx.fillRect(-4, -28, 8, 6);
          ctx.restore();

          // 4. WITHERED GHOST HEAD
          ctx.fillStyle = "#cbd5e1"; // pale grey skin face
          ctx.beginPath();
          ctx.arc(0, spriteHeight * 0.22, spriteWidth * 0.20, 0, Math.PI * 2);
          ctx.fill();

          // Hollow dark eye sockets with glowing white pupils
          ctx.fillStyle = "#1c1917"; // dark sockets
          ctx.beginPath();
          ctx.arc(-5, spriteHeight * 0.22, 4, 0, Math.PI * 2);
          ctx.arc(5, spriteHeight * 0.22, 4, 0, Math.PI * 2);
          ctx.fill();
          // Glowing white dots
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(-5, spriteHeight * 0.22, 1.5, 0, Math.PI * 2);
          ctx.arc(5, spriteHeight * 0.22, 1.5, 0, Math.PI * 2);
          ctx.fill();

          // Open screaming black mouth
          ctx.fillStyle = "#0c0a09";
          ctx.beginPath();
          ctx.ellipse(0, spriteHeight * 0.27, 3, 5, 0, 0, Math.PI * 2);
          ctx.fill();

          // Messy long grey hair covering face margins
          ctx.fillStyle = "#78716c"; // creepy stone grey tattered hair
          ctx.beginPath();
          ctx.arc(0, spriteHeight * 0.18, spriteWidth * 0.23, Math.PI, 0);
          ctx.fill();
          // Long tresses falling on sides
          ctx.fillRect(-spriteWidth * 0.22, spriteHeight * 0.18, 6, spriteHeight * 0.15);
          ctx.fillRect(spriteWidth * 0.17, spriteHeight * 0.18, 6, spriteHeight * 0.15);

          ctx.restore();

          // Text marker above Granny
          ctx.fillStyle = isChase ? "#f87171" : "#a78bfa";
          ctx.font = "bold 9.5px monospace";
          ctx.textAlign = "center";
          ctx.fillText(isChase ? "👵 CHASING GHOST (GRANNY)" : "👻 WANDERING GHOST", screenX, spriteY - 14);

        } else if (s.type === "item") {
          // --- FLOATING GROUND LOOT BILLBOARD ---
          const itemType = s.ref.type;
          const itemY = spriteY + spriteHeight - 20;

          ctx.beginPath();
          ctx.ellipse(screenX, itemY + 8, 12, 4, 0, 0, Math.PI * 2);
          ctx.fillStyle = itemType.startsWith("Key") ? "rgba(234, 179, 8, 0.4)" : itemType === "Battery" ? "rgba(34, 197, 94, 0.4)" : "rgba(239, 68, 68, 0.4)";
          ctx.fill();

          ctx.beginPath();
          ctx.arc(screenX, itemY, 6, 0, Math.PI * 2);
          ctx.fillStyle = itemType.startsWith("Key") ? "#eab308" : itemType === "Battery" ? "#22c55e" : "#f43f5e";
          ctx.fill();

          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.fillStyle = "#ffffff";
          ctx.font = "bold 8px system-ui";
          ctx.textAlign = "center";
          ctx.fillText(itemType.replace("_", " "), screenX, itemY - 14);

        } else if (s.type === "player") {
          // --- COMPANION CO-INVESTIGATOR (WITH REAL LEGS AND ARMS) ---
          const p = s.ref;
          const time = Date.now() / 150;
          const bounce = Math.sin(time) * (spriteHeight * 0.03);

          ctx.save();
          ctx.translate(screenX, spriteY + bounce);

          // 1. LEGS (Walking companion legs animation)
          const legSwing = Math.sin(time) * (spriteWidth * 0.28);
          ctx.lineWidth = Math.max(1.5, spriteWidth * 0.09);
          ctx.lineCap = "round";
          ctx.strokeStyle = "#0f172a"; // dark trousers

          // Left Leg
          ctx.beginPath();
          ctx.moveTo(-spriteWidth * 0.12, spriteHeight * 0.72);
          ctx.lineTo(-spriteWidth * 0.12 + legSwing, spriteHeight * 0.95);
          ctx.stroke();

          // Right Leg
          ctx.beginPath();
          ctx.moveTo(spriteWidth * 0.12, spriteHeight * 0.72);
          ctx.lineTo(spriteWidth * 0.12 - legSwing, spriteHeight * 0.95);
          ctx.stroke();

          // 2. TORSO (Investigator Trenchcoat)
          ctx.fillStyle = p.color || "#1e3a8a"; // Detective blue coat
          ctx.beginPath();
          ctx.ellipse(0, spriteHeight * 0.52, spriteWidth * 0.28, spriteHeight * 0.22, 0, 0, Math.PI * 2);
          ctx.fill();

          // 3. ARMS & HANDS
          ctx.fillStyle = p.color || "#1e3a8a"; // sleeves
          // Left Arm
          ctx.fillRect(-spriteWidth * 0.36, spriteHeight * 0.38, spriteWidth * 0.10, spriteHeight * 0.2);
          // Right Arm
          ctx.fillRect(spriteWidth * 0.26, spriteHeight * 0.38, spriteWidth * 0.10, spriteHeight * 0.2);

          // Peach Hands
          ctx.fillStyle = "#fbcfe8";
          ctx.beginPath();
          ctx.arc(-spriteWidth * 0.31, spriteHeight * 0.58, spriteWidth * 0.06, 0, Math.PI * 2);
          ctx.arc(spriteWidth * 0.31, spriteHeight * 0.58, spriteWidth * 0.06, 0, Math.PI * 2);
          ctx.fill();

          // Flashlight beam indicator of other players
          if (p.flashlightOn) {
            ctx.fillStyle = "rgba(254, 240, 138, 0.18)";
            ctx.beginPath();
            ctx.moveTo(spriteWidth * 0.31, spriteHeight * 0.58);
            ctx.lineTo(spriteWidth * 0.31 + 40, spriteHeight * 0.58 + 80);
            ctx.lineTo(spriteWidth * 0.31 - 40, spriteHeight * 0.58 + 80);
            ctx.closePath();
            ctx.fill();
          }

          // Head with dark hair
          ctx.fillStyle = "#fbcfe8";
          ctx.beginPath();
          ctx.arc(0, spriteHeight * 0.25, spriteWidth * 0.17, 0, Math.PI * 2);
          ctx.fill();

          // Brown fedora hat
          ctx.fillStyle = "#451a03";
          ctx.fillRect(-spriteWidth * 0.15, spriteHeight * 0.08, spriteWidth * 0.3, spriteHeight * 0.09);
          ctx.fillRect(-spriteWidth * 0.24, spriteHeight * 0.16, spriteWidth * 0.48, spriteHeight * 0.03);

          ctx.restore();

          ctx.fillStyle = p.isDead ? "#ef4444" : "#e2e8f0";
          ctx.font = "bold 9px system-ui";
          ctx.textAlign = "center";
          ctx.fillText(p.name, screenX, spriteY - 8);

          if (p.isDead) {
            ctx.fillStyle = "#ef4444";
            ctx.font = "bold 8px monospace";
            ctx.fillText("💀 ELIMINATED", screenX, spriteY - 18);
          }
        }

        ctx.restore();
      });

      // Balances the screen-shake ctx.save() at the start of render
      ctx.restore();

      // --- INVESTIGATOR HANDS & BRASS FLASHLIGHT ---
      // We render this in the bottom right corner. It sways dynamically as you move!
      if (!local.isDead) {
        const weaponSwayX = isMoving ? Math.cos(cameraPos.current.bobbing) * (isSprinting ? 12 : 5) : 0;
        const weaponSwayY = targetBob + (isSprinting ? Math.sin(Date.now() / 50) * 2 : 0);

        ctx.save();
        ctx.translate(width * 0.72 + weaponSwayX, height * 0.82 + weaponSwayY);

        // 1. Draw Left Arm/Sleeve (Slate-charcoal fabric investigator sleeve)
        ctx.fillStyle = "#292524"; // dark slate coat sleeve
        ctx.beginPath();
        ctx.moveTo(-60, 100);
        ctx.lineTo(-40, 10);
        ctx.lineTo(-15, 15);
        ctx.lineTo(-20, 100);
        ctx.closePath();
        ctx.fill();

        // Left Hand (supporting or raised in caution)
        ctx.fillStyle = "#fbcfe8"; // peach skin
        ctx.beginPath();
        ctx.arc(-24, 10, 11, 0, Math.PI * 2);
        ctx.fill();

        // 2. Draw Right Arm/Sleeve (Slate-charcoal fabric sleeve)
        ctx.fillStyle = "#292524";
        ctx.beginPath();
        ctx.moveTo(10, 100);
        ctx.lineTo(0, -5);
        ctx.lineTo(25, -15);
        ctx.lineTo(45, 100);
        ctx.closePath();
        ctx.fill();

        // Right Hand (gripping flashlight handle)
        ctx.fillStyle = "#fbcfe8"; // peach skin
        ctx.beginPath();
        ctx.arc(12, -8, 11, 0, Math.PI * 2);
        ctx.fill();

        // 3. Heavy-Duty Brass Flashlight
        ctx.save();
        ctx.translate(12, -8);
        ctx.rotate(-Math.PI / 12 + (isMoving ? Math.sin(Date.now() / 150) * 0.04 : 0));

        // Flashlight dark bronze handle tube
        ctx.fillStyle = "#451a03"; // warm mahogany / bronze core
        ctx.fillRect(-6, -40, 12, 45);

        // Flashlight head/bezel (golden antique brass)
        ctx.fillStyle = "#ca8a04";
        ctx.beginPath();
        ctx.moveTo(-14, -40);
        ctx.lineTo(14, -40);
        ctx.lineTo(18, -62);
        ctx.lineTo(-18, -62);
        ctx.closePath();
        ctx.fill();

        // Flashlight glass lens
        ctx.fillStyle = local.flashlightOn && local.flashlightCharge > 0 ? "#fef08a" : "#78716c"; // glowing yellow or glass grey
        ctx.fillRect(-16, -64, 32, 3);

        // Analog battery gauge on the flashlight body!
        ctx.fillStyle = "#1c1917"; // dark slot
        ctx.fillRect(-3, -25, 6, 12);
        ctx.fillStyle = local.flashlightCharge > 30 ? "#22c55e" : local.flashlightCharge > 10 ? "#eab308" : "#ef4444";
        // Mini power charge bar
        const barH = Math.max(1, (local.flashlightCharge / 100) * 10);
        ctx.fillRect(-2, -13 - barH, 4, barH);

        // Volumetric dynamic flashlight beam cone drawn on top!
        if (local.flashlightOn && local.flashlightCharge > 0) {
          const beamGlow = ctx.createLinearGradient(0, -64, 0, -220);
          beamGlow.addColorStop(0, "rgba(254, 240, 138, 0.75)");
          beamGlow.addColorStop(0.3, "rgba(254, 240, 138, 0.35)");
          beamGlow.addColorStop(1, "rgba(254, 240, 138, 0)");
          ctx.fillStyle = beamGlow;

          ctx.beginPath();
          ctx.moveTo(0, -64);
          ctx.lineTo(-55, -220);
          ctx.lineTo(55, -220);
          ctx.closePath();
          ctx.fill();

          // Flashlight center lens glow flare dot
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(0, -64, 6, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();

        // Text indicator for battery status in typewriter-style monospace
        ctx.fillStyle = local.flashlightCharge > 30 ? "#34d399" : local.flashlightCharge > 10 ? "#fbbf24" : "#f87171";
        ctx.font = "bold 8px monospace";
        ctx.textAlign = "center";
        ctx.fillText(`FLASHLIGHT: ${Math.ceil(local.flashlightCharge)}%`, -12, 58);

        ctx.restore();
      }

      // --- ATMOSPHERIC POST EFFECTS ---
      // Distant heart rate vignette panic overlay
      const distToGhost = Math.hypot(playerPos.current.x - room.ghost.x, playerPos.current.y - room.ghost.y);
      if (distToGhost < 260 && !local.isDead) {
        const panicRatio = Math.max(0, 1 - distToGhost / 260);
        const redVignette = ctx.createRadialGradient(width / 2, height / 2, 80, width / 2, height / 2, width / 1.5);
        redVignette.addColorStop(0, "rgba(220, 38, 38, 0)");
        redVignette.addColorStop(1, `rgba(220, 38, 38, ${panicRatio * 0.45})`);
        ctx.fillStyle = redVignette;
        ctx.fillRect(0, 0, width, height);

        // Occasional screen static distortion near the ghost
        if (distToGhost < 120 && Math.random() < 0.15) {
          ctx.fillStyle = "rgba(255, 255, 255, 0.05)";
          ctx.fillRect(0, 0, width, height);
        }
      }

      // Low health crimson blood vignette (Free Fire style low health alert)
      if (local.health < 100 && !local.isDead) {
        const damageRatio = Math.max(0, 1 - local.health / 100);
        const pulse = Math.sin(Date.now() / 150) * 0.15 + 0.5;
        const lowHealthVignette = ctx.createRadialGradient(width / 2, height / 2, width / 3, width / 2, height / 2, width / 1.1);
        lowHealthVignette.addColorStop(0, "rgba(239, 68, 68, 0)");
        lowHealthVignette.addColorStop(1, `rgba(239, 68, 68, ${damageRatio * pulse * 0.65})`);
        ctx.fillStyle = lowHealthVignette;
        ctx.fillRect(0, 0, width, height);

        if (local.health < 40 && Math.random() < 0.2) {
          ctx.fillStyle = "rgba(220, 38, 38, 0.08)";
          ctx.fillRect(0, 0, width, height);
        }
      }

      // Stormy weather falling rain lines overlay
      ctx.strokeStyle = "rgba(156, 163, 175, 0.09)";
      ctx.lineWidth = 1;
      rainDrops.forEach((drop) => {
        ctx.beginPath();
        ctx.moveTo(drop.x, drop.y);
        ctx.lineTo(drop.x - 2, drop.y + drop.length);
        ctx.stroke();

        drop.y += drop.speed;
        drop.x -= 0.5;
        if (drop.y > height) {
          drop.y = -20;
          drop.x = Math.random() * width;
        }
      });

      animId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animId);
    };
  }, []);

  // Handle canvas viewport resize observer
  useEffect(() => {
    const handleResize = () => {
      const container = containerRef.current;
      const canvas = canvasRef.current;
      if (container && canvas) {
        canvas.width = container.clientWidth;
        canvas.height = container.clientHeight;
      }
    };

    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Proximity sound actions hints updater
  const updateActionPrompts = (local: Player) => {
    if (local.isDead) {
      setPromptMessage("YOU ARE DEAD. WAITING FOR TEAMMATE RECOVERY OR VEHICLE ESCAPE.");
      return;
    }

    // Checking closest interactable
    let closestObj: any = null;
    let minDist = 70;

    room.objects.forEach((obj) => {
      const dist = Math.hypot(obj.x + obj.width / 2 - local.x, obj.y + obj.height / 2 - local.y);
      if (dist < minDist) {
        minDist = dist;
        closestObj = obj;
      }
    });

    if (closestObj) {
      if (closestObj.id === "vehicle") {
        setPromptMessage("🔧 VEHICLE WORKBENCH: USE HUD CONTROLS TO REPAIR AND ESCAPE!");
        return;
      }
      if (closestObj.type === "door") {
        if (closestObj.isLocked) {
          setPromptMessage(`🔑 PRESS [E] TO UNLOCK USING ${closestObj.keyRequired.replace("_", " ")}`);
        } else {
          setPromptMessage(`🚪 PRESS [E] TO ${closestObj.isOpen ? "CLOSE" : "OPEN"} ROOM DOOR`);
        }
        return;
      }
      if (closestObj.type === "cabinet") {
        setPromptMessage(`📦 PRESS [E] TO SEARCH CABINET CONTAINER`);
        return;
      }
      if (closestObj.type === "closet" || closestObj.type === "bed") {
        setPromptMessage(`🛌 PRESS [E] TO ${local.isHiding ? "LEAVE" : "HIDE INSIDE"} ${closestObj.type.toUpperCase()}`);
        return;
      }
      if (closestObj.type === "fusebox") {
        setPromptMessage("💡 PRESS [E] TO RESET GENERATOR CIRCUIT BREAKER");
        return;
      }
    }

    // Check items
    let closestItem: any = null;
    let minItemDist = 50;

    room.items.forEach((item) => {
      if (item.isCollected) return;
      const dist = Math.hypot(item.x - local.x, item.y - local.y);
      if (dist < minItemDist) {
        minItemDist = dist;
        closestItem = item;
      }
    });

    if (closestItem) {
      setPromptMessage(`🎒 PRESS [E] TO PICK UP ${closestItem.type.replace("_", " ")}`);
      return;
    }

    // Check revive
    let closestDeadPlayer: any = null;
    let minReviveDist = 60;

    room.players.forEach((p) => {
      if (!p.isDead || p.id === playerId) return;
      const dist = Math.hypot(p.x - local.x, p.y - local.y);
      if (dist < minReviveDist) {
        minReviveDist = dist;
        closestDeadPlayer = p;
      }
    });

    if (closestDeadPlayer) {
      setPromptMessage(`❤️ PRESS [E] TO REVIVE ${closestDeadPlayer.name.toUpperCase()} (REQUIRES MEDKIT)`);
      return;
    }

    setPromptMessage(null);
  };

  return (
    <div ref={containerRef} className="w-full h-full relative overflow-hidden bg-black rounded-2xl border border-gray-900 shadow-inner">
      <canvas ref={canvasRef} className="block w-full h-full" />

      {/* Holographic Red Light / Green Light HUD Banner */}
      {room?.laserPhase && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 z-10 select-none">
          <div className={`flex items-center gap-3 px-6 py-2 rounded-full border shadow-lg font-mono transition-all duration-300 ${
            room.laserPhase === "GREEN" 
              ? "bg-emerald-950/85 border-emerald-500/50 text-emerald-300 shadow-emerald-500/20" 
              : room.laserPhase === "WARNING"
              ? "bg-amber-950/85 border-amber-500/50 text-amber-300 shadow-amber-500/20 animate-pulse"
              : "bg-rose-950/85 border-rose-500/50 text-rose-300 shadow-rose-500/20 animate-bounce"
          }`}>
            <span className={`w-2.5 h-2.5 rounded-full ${
              room.laserPhase === "GREEN" 
                ? "bg-emerald-400 shadow-[0_0_10px_#10b981]" 
                : room.laserPhase === "WARNING"
                ? "bg-amber-400 shadow-[0_0_10px_#f59e0b]"
                : "bg-rose-500 shadow-[0_0_12px_#ef4444]"
            }`} />
            
            <span className="text-[11px] font-bold tracking-[0.2em] uppercase">
              {room.laserPhase === "GREEN" 
                ? "🟢 GREEN LIGHT: RUN!" 
                : room.laserPhase === "WARNING"
                ? "🟡 WARNING: FREEZE SOON!"
                : "🔴 RED LIGHT: FREEZE!"}
            </span>

            <span className="opacity-40 text-[9px]">|</span>

            <span className="text-[11px] font-bold min-w-[2.5rem] text-right">
              {room.laserTimer !== undefined ? room.laserTimer.toFixed(1) : "0.0"}s
            </span>
          </div>

          {/* Subtitle / Rule reminder */}
          <div className="text-[9px] font-medium tracking-wider text-gray-400 bg-black/60 px-3 py-0.5 rounded-md border border-gray-800/40 font-mono">
            {room.laserPhase === "RED" 
              ? "⚠️ DETECTION GRID ENGAGED. DO NOT MOVE." 
              : room.laserPhase === "WARNING"
              ? "⚡ PREPARING TARGET LOCK. STOP MOVING IMMEDIATELY."
              : "✅ SCANNER STANDBY. ESCAPE TOWARDS THE FINAL ROCKET."}
          </div>
        </div>
      )}

      {/* Dynamic battle-royale shooter crosshair */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none select-none flex items-center justify-center">
        <div className="relative w-7 h-7 flex items-center justify-center">
          <div className="absolute w-[2px] h-2.5 bg-teal-400/80 -top-0.5" />
          <div className="absolute w-[2px] h-2.5 bg-teal-400/80 -bottom-0.5" />
          <div className="absolute w-2.5 h-[2px] bg-teal-400/80 -left-0.5" />
          <div className="absolute w-2.5 h-[2px] bg-teal-400/80 -right-0.5" />
          <div className="w-1 h-1 bg-emerald-400 rounded-full shadow-[0_0_6px_#10b981]" />
        </div>
      </div>

      {/* Controls HUD layout indicator (Free Fire styling) */}
      <div className="absolute top-4 left-4 flex flex-col gap-1 z-10 select-none bg-black/80 border border-gray-800/60 px-3 py-2 rounded-xl font-mono text-[9px] text-gray-300 max-w-[195px] shadow-2xl backdrop-blur-sm">
        <div className="text-[10px] font-bold text-teal-400 tracking-wider mb-1 flex items-center gap-1.5 uppercase">
          <span className="w-1.5 h-1.5 rounded-full bg-teal-400 animate-ping" />
          🕹️ SYSTEM ACTIONS
        </div>
        <div className="flex items-center justify-between gap-4 border-b border-gray-900/60 pb-0.5 mb-0.5">
          <span>Run / Back:</span>
          <span className="font-bold text-white bg-gray-900 px-1 py-0.5 rounded">W / S</span>
        </div>
        <div className="flex items-center justify-between gap-4 border-b border-gray-900/60 pb-0.5 mb-0.5">
          <span>Strafe Sides:</span>
          <span className="font-bold text-white bg-gray-900 px-1 py-0.5 rounded">A / D</span>
        </div>
        <div className="flex items-center justify-between gap-4 border-b border-gray-900/60 pb-0.5 mb-0.5">
          <span>Sprint:</span>
          <span className="font-bold text-amber-400 bg-gray-900 px-1 py-0.5 rounded">SHIFT</span>
        </div>
        <div className="flex items-center justify-between gap-4 border-b border-gray-900/60 pb-0.5 mb-0.5">
          <span>Crouch:</span>
          <span className="font-bold text-teal-300 bg-gray-900 px-1 py-0.5 rounded">C</span>
        </div>
        <div className="flex items-center justify-between gap-4 pb-0.5">
          <span>Look / Aim:</span>
          <span className="font-bold text-emerald-400 bg-gray-900 px-1 py-0.5 rounded">DRAG MOUSE</span>
        </div>

        <button 
          onClick={() => {
            canvasRef.current?.requestPointerLock?.();
          }}
          className={`mt-1.5 w-full py-1 rounded text-center text-[8px] font-bold uppercase transition-all duration-300 ${
            isMouseLocked 
              ? "bg-teal-950/70 text-teal-300 border border-teal-500/30" 
              : "bg-emerald-500 hover:bg-emerald-600 text-black shadow-md hover:scale-[1.02]"
          }`}
        >
          {isMouseLocked ? "🔒 SIGHT LOCKED (ESC to free)" : "🖱️ ENABLE LOCK MOUSE"}
        </button>
      </div>
      {promptMessage && (
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 bg-black/80 border border-red-900/60 px-5 py-2.5 rounded-lg text-[11px] font-bold tracking-widest text-red-400 font-mono text-center shadow-lg animate-pulse">
          {promptMessage}
        </div>
      )}

      {/* Spooky Lightning flashes */}
      {lightningFlash && (
        <div className="absolute inset-0 bg-white opacity-80 pointer-events-none transition-opacity duration-100" />
      )}
    </div>
  );
}
