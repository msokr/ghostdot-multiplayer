/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export enum GameState {
  LOBBY = "LOBBY",
  PLAYING = "PLAYING",
  GAME_OVER = "GAME_OVER",
  VICTORY = "VICTORY"
}

export enum GhostState {
  IDLE = "IDLE",
  PATROL = "PATROL",
  SEARCH = "SEARCH",
  INVESTIGATE = "INVESTIGATE",
  CHASE = "CHASE",
  ATTACK = "ATTACK",
  TELEPORT = "TELEPORT",
  HAUNT = "HAUNT"
}

export type ItemType =
  | "Flashlight"
  | "Battery"
  | "Key_Kitchen"
  | "Key_Library"
  | "Key_Laboratory"
  | "Key_BoilerRoom"
  | "Key_Attic"
  | "Key_Basement"
  | "Hammer"
  | "Wrench"
  | "Screwdriver"
  | "Fuel"
  | "Wire_Cutter"
  | "Wood"
  | "Metal"
  | "Engine_Part"
  | "Wheel"
  | "Steering_Wheel"
  | "Seat"
  | "Car_Frame"
  | "Medkit"
  | "Mansion_Map"
  | "Document"
  | "Spooky_Note";

export interface GameItem {
  id: string;
  type: ItemType;
  x: number;
  y: number;
  roomName: string;
  isCollected: boolean;
  collectedBy: string | null; // Player ID
  isInstalled: boolean; // For vehicle repair
}

export interface Player {
  id: string;
  name: string;
  x: number;
  y: number;
  angle: number;
  isSprinting: boolean;
  isCrouching: boolean;
  isLeaning: "none" | "left" | "right";
  isHiding: boolean;
  hidingPlaceId: string | null; // "bed" | "closet" or box
  health: number; // 0 to 100
  stamina: number; // 0 to 100
  inventory: ItemType[];
  color: string;
  isDead: boolean;
  isSpectator: boolean;
  currentRoom: string;
  ping: number;
  ready: boolean;
  flashlightOn: boolean;
  flashlightCharge: number; // 0 to 100
  score: number;
}

export interface RoomLayout {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  locked: boolean;
  keyRequired: ItemType | null;
}

export interface InteractiveObject {
  id: string;
  type: "cabinet" | "bed" | "closet" | "door" | "vehicle" | "fusebox" | "radio";
  x: number;
  y: number;
  width: number;
  height: number;
  roomName: string;
  isOpen?: boolean;
  isLocked?: boolean;
  keyRequired?: ItemType | null;
  itemsInside?: ItemType[];
  repairProgress?: number; // For vehicle (0 to 100)
  installedParts?: ItemType[];
}

export interface GhostAIState {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  state: GhostState;
  speed: number;
  targetPlayerId: string | null;
  lastSeenX: number | null;
  lastSeenY: number | null;
  scareCooldown: number;
  activeWhisper: string | null;
  rageLevel: number; // Increases over time
  powerOutage: boolean; // Lights cut off
}

export interface NoiseRipple {
  id: string;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  intensity: number; // 0 to 1
  color: string;
}

export interface GameRoom {
  id: string;
  code: string;
  hostId: string;
  players: Player[];
  gameState: GameState;
  items: GameItem[];
  objects: InteractiveObject[];
  ghost: GhostAIState;
  noises: NoiseRipple[];
  escapeProgress: number; // 0 to 100
  timeLeft: number; // in seconds
  generatorOn: boolean;
  chatMessages: ChatMessage[];
  achievements: string[];
  laserPhase?: "GREEN" | "RED" | "WARNING";
  laserTimer?: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
  isSystem: boolean;
}

export interface UserStats {
  username: string;
  wins: number;
  losses: number;
  escapes: number;
  deaths: number;
  xp: number;
  level: number;
  achievements: string[];
}
