/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { RoomLayout, InteractiveObject, ItemType, GameItem } from "./types";

// The total mansion dimensions: 1600 x 1600 pixels in coordinate space
export const MANSION_WIDTH = 1600;
export const MANSION_HEIGHT = 1600;

export const ROOMS: RoomLayout[] = [
  { name: "Safe Entrance Hall", x: 0, y: 1400, width: 1600, height: 200, color: "#1c1917", locked: false, keyRequired: null },
  { name: "Spooky Kitchen & Dining", x: 0, y: 1100, width: 1600, height: 300, color: "#292524", locked: false, keyRequired: null },
  { name: "Old Library & Lounge", x: 0, y: 800, width: 1600, height: 300, color: "#44403c", locked: false, keyRequired: null },
  { name: "Creepy Bedroom Hall", x: 0, y: 400, width: 1600, height: 400, color: "#0c0a09", locked: false, keyRequired: null },
  { name: "Haunted Attic & Garage", x: 0, y: 0, width: 1600, height: 400, color: "#1c1917", locked: false, keyRequired: null }
];

export const INITIAL_OBJECTS: InteractiveObject[] = [
  // The Escape Car players need to repair at the garage
  { id: "vehicle", type: "vehicle", x: 750, y: 100, width: 120, height: 140, roomName: "Haunted Attic & Garage", repairProgress: 0, installedParts: [] },

  // Electrical Generator Fusebox
  { id: "fusebox", type: "fusebox", x: 100, y: 850, width: 60, height: 60, roomName: "Old Library & Lounge" },

  // Central Spirit Radio Transceiver (The radio box)
  { id: "radio", type: "radio", x: 800, y: 1300, width: 50, height: 50, roomName: "Safe Entrance Hall" },

  // Creepy beds and wardrobes for hiding (Granny style!)
  { id: "bed_start", type: "bed", x: 300, y: 1450, width: 80, height: 80, roomName: "Safe Entrance Hall" },
  { id: "closet_alpha_1", type: "closet", x: 400, y: 1200, width: 60, height: 60, roomName: "Spooky Kitchen & Dining" },
  { id: "closet_alpha_2", type: "closet", x: 1200, y: 1200, width: 60, height: 60, roomName: "Spooky Kitchen & Dining" },
  { id: "bed_alpha_center", type: "bed", x: 800, y: 1150, width: 100, height: 100, roomName: "Spooky Kitchen & Dining" },

  { id: "closet_beta_1", type: "closet", x: 300, y: 900, width: 60, height: 60, roomName: "Old Library & Lounge" },
  { id: "closet_beta_2", type: "closet", x: 1300, y: 900, width: 60, height: 60, roomName: "Old Library & Lounge" },

  { id: "bed_gamma_1", type: "bed", x: 500, y: 600, width: 90, height: 90, roomName: "Creepy Bedroom Hall" },
  { id: "closet_gamma_2", type: "closet", x: 1100, y: 600, width: 60, height: 60, roomName: "Creepy Bedroom Hall" },

  // Antique Oak Doors (Locked Doors) separating the rooms
  { id: "door_alpha", type: "door", x: 750, y: 1100, width: 120, height: 30, roomName: "Spooky Kitchen & Dining", isOpen: false, isLocked: true, keyRequired: "Key_Kitchen" },
  { id: "door_beta", type: "door", x: 750, y: 800, width: 120, height: 30, roomName: "Old Library & Lounge", isOpen: false, isLocked: true, keyRequired: "Key_Library" },
  { id: "door_gamma", type: "door", x: 750, y: 400, width: 120, height: 30, roomName: "Creepy Bedroom Hall", isOpen: false, isLocked: true, keyRequired: "Key_Laboratory" },

  // Dust-covered Chests (Cabinets) containing keys and car repair parts
  { id: "chest_alpha", type: "cabinet", x: 200, y: 1250, width: 65, height: 50, roomName: "Spooky Kitchen & Dining", isOpen: false, itemsInside: ["Key_Kitchen", "Battery"] },
  { id: "chest_beta_left", type: "cabinet", x: 200, y: 950, width: 65, height: 50, roomName: "Old Library & Lounge", isOpen: false, itemsInside: ["Key_Library", "Fuel"] },
  { id: "chest_beta_right", type: "cabinet", x: 1400, y: 950, width: 65, height: 50, roomName: "Old Library & Lounge", isOpen: false, itemsInside: ["Key_Laboratory", "Metal"] },
  { id: "chest_gamma_left", type: "cabinet", x: 200, y: 550, width: 65, height: 50, roomName: "Creepy Bedroom Hall", isOpen: false, itemsInside: ["Engine_Part", "Battery"] },
  { id: "chest_gamma_right", type: "cabinet", x: 1400, y: 550, width: 65, height: 50, roomName: "Creepy Bedroom Hall", isOpen: false, itemsInside: ["Steering_Wheel", "Seat"] },
  { id: "chest_finish_left", type: "cabinet", x: 400, y: 250, width: 65, height: 50, roomName: "Haunted Attic & Garage", isOpen: false, itemsInside: ["Wheel", "Wheel"] },
  { id: "chest_finish_right", type: "cabinet", x: 1200, y: 250, width: 65, height: 50, roomName: "Haunted Attic & Garage", isOpen: false, itemsInside: ["Wheel", "Wheel", "Car_Frame"] }
];

export const ALL_ITEM_TYPES: ItemType[] = [
  "Flashlight",
  "Battery",
  "Key_Kitchen",
  "Key_Library",
  "Key_Laboratory",
  "Key_BoilerRoom",
  "Key_Attic",
  "Key_Basement",
  "Hammer",
  "Wrench",
  "Screwdriver",
  "Fuel",
  "Wire_Cutter",
  "Wood",
  "Metal",
  "Engine_Part",
  "Wheel",
  "Steering_Wheel",
  "Seat",
  "Car_Frame",
  "Medkit",
  "Mansion_Map",
  "Document",
  "Spooky_Note"
];

// Determine which room a coordinate is currently in
export function getRoomAt(x: number, y: number): string {
  for (const r of ROOMS) {
    if (x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height) {
      return r.name;
    }
  }
  return "Outside";
}

// Generate the randomized loot layout for a room
export function buildRandomizedItems(): GameItem[] {
  const items: GameItem[] = [];
  let itemCounter = 0;

  // Let's place essential items into their spawns
  const spawns: { type: ItemType; room: string; x: number; y: number }[] = [
    { type: "Flashlight", room: "Safe Entrance Hall", x: 450, y: 1450 },
    { type: "Flashlight", room: "Safe Entrance Hall", x: 1150, y: 1450 },
    { type: "Battery", room: "Safe Entrance Hall", x: 800, y: 1480 },
    { type: "Medkit", room: "Spooky Kitchen & Dining", x: 800, y: 1200 },
    { type: "Key_Kitchen", room: "Spooky Kitchen & Dining", x: 250, y: 1150 },
    { type: "Document", room: "Safe Entrance Hall", x: 600, y: 1420 },
    { type: "Spooky_Note", room: "Old Library & Lounge", x: 600, y: 920 }
  ];

  // Spawn these fixed positions
  spawns.forEach((s) => {
    items.push({
      id: `item_${itemCounter++}`,
      type: s.type,
      x: s.x,
      y: s.y,
      roomName: s.room,
      isCollected: false,
      collectedBy: null,
      isInstalled: false
    });
  });

  // Now, place everything else in cabinets / containers (as initialized in INITIAL_OBJECTS)
  // But we also spread a few extra free item batteries and medkits on the ground in other rooms
  const extraGroundSpawns: { type: ItemType; room: string }[] = [
    { type: "Battery", room: "Spooky Kitchen & Dining" },
    { type: "Battery", room: "Old Library & Lounge" },
    { type: "Battery", room: "Creepy Bedroom Hall" },
    { type: "Medkit", room: "Haunted Attic & Garage" },
    { type: "Hammer", room: "Spooky Kitchen & Dining" },
    { type: "Wrench", room: "Old Library & Lounge" },
    { type: "Fuel", room: "Old Library & Lounge" },
    { type: "Fuel", room: "Creepy Bedroom Hall" },
    { type: "Wood", room: "Spooky Kitchen & Dining" },
    { type: "Metal", room: "Old Library & Lounge" }
  ];

  extraGroundSpawns.forEach((egs) => {
    const room = ROOMS.find((r) => r.name === egs.room);
    if (room) {
      // Pick random relative position inside the room box
      const rx = room.x + 30 + Math.random() * (room.width - 60);
      const ry = room.y + 30 + Math.random() * (room.height - 60);
      items.push({
        id: `item_${itemCounter++}`,
        type: egs.type,
        x: Math.round(rx),
        y: Math.round(ry),
        roomName: room.name,
        isCollected: false,
        collectedBy: null,
        isInstalled: false
      });
    }
  });

  return items;
}
