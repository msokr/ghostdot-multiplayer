/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
import { Battery, Heart, Shield, Radio, Key, PlusCircle, Wrench, FileText, Send, Trash2 } from "lucide-react";
import { GameRoom, Player, ItemType } from "../types";

interface GameHUDProps {
  room: GameRoom;
  playerId: string;
  onDropItem: (itemType: ItemType) => void;
  onRechargeBattery: () => void;
  onInstallPart: (partType: ItemType) => void;
  onEscapeVehicle: () => void;
  onSendChat: (text: string) => void;
}

export default function GameHUD({
  room,
  playerId,
  onDropItem,
  onRechargeBattery,
  onInstallPart,
  onEscapeVehicle,
  onSendChat
}: GameHUDProps) {
  const localPlayer = room.players.find((p) => p.id === playerId);
  const [spiritQuery, setSpiritQuery] = useState("");
  const [spiritReply, setSpiritReply] = useState<string | null>(null);
  const [spiritLoading, setSpiritLoading] = useState(false);
  const [showSpiritBox, setShowSpiritBox] = useState(false);

  if (!localPlayer) return null;

  const otherPlayers = room.players.filter((p) => p.id !== playerId);

  // Vehicle parts installed checking
  const vehicle = room.objects.find((o) => o.id === "vehicle");
  const installedParts = vehicle?.installedParts || [];

  const requiredParts: { type: ItemType; label: string }[] = [
    { type: "Engine_Part", label: "V8 Engine Cylinders" },
    { type: "Wheel", label: "Front Left Wheel" },
    { type: "Wheel", label: "Front Right Wheel" },
    { type: "Wheel", label: "Rear Left Wheel" },
    { type: "Wheel", label: "Rear Right Wheel" },
    { type: "Steering_Wheel", label: "Wood Steering Wheel" },
    { type: "Seat", label: "Leather Cabin Seat" },
    { type: "Car_Frame", label: "Chassis Frame Support" },
    { type: "Fuel", label: "Biofuel Canister" }
  ];

  // Spirit box transceiver submit (calls server-side Gemini API!)
  const handleSpiritQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!spiritQuery.trim() || spiritLoading) return;

    setSpiritLoading(true);
    setSpiritReply(null);

    try {
      const response = await fetch("/api/spirit-radio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: spiritQuery,
          username: localPlayer.name
        })
      });
      const data = await response.json();
      setSpiritReply(data.reply);

      // Create a local game sound event when player shouts into the radio
      onSendChat(`[Speaking into Spirit Radio] "${spiritQuery}"`);
    } catch (err) {
      console.error(err);
      setSpiritReply("... GHOST STATIC RECEPTOR FAILURE ...");
    } finally {
      setSpiritLoading(false);
      setSpiritQuery("");
    }
  };

  return (
    <div className="flex flex-col lg:flex-row gap-6 w-full text-xs font-sans select-none pointer-events-auto">
      
      {/* 1. Left Side Control panel: Investigator vitals & Backpack */}
      <div className="w-full lg:w-80 space-y-4">
        
        {/* Vitals */}
        <div className="bg-black/80 border border-gray-900 rounded-xl p-4 space-y-3 shadow-md">
          <div className="flex justify-between items-center">
            <span className="font-bold text-gray-300 uppercase tracking-widest text-[10px]">Vitals Inspector</span>
            <span className="text-[9px] text-gray-500 font-mono">ID: {playerId.substring(0, 5)}</span>
          </div>

          {/* Health Bar */}
          <div className="space-y-1">
            <div className="flex justify-between text-[10px]">
              <span className="flex items-center gap-1.5 text-gray-400 font-semibold">
                <Heart className="w-3.5 h-3.5 text-red-500 fill-red-500" /> VIGOR HEALTH
              </span>
              <span className="font-mono text-red-400">{localPlayer.health}%</span>
            </div>
            <div className="w-full bg-gray-950 h-2.5 rounded-full overflow-hidden border border-gray-900">
              <div
                className="bg-gradient-to-r from-red-700 to-red-500 h-full transition-all duration-300"
                style={{ width: `${localPlayer.health}%` }}
              />
            </div>
          </div>

          {/* Stamina Bar */}
          <div className="space-y-1">
            <div className="flex justify-between text-[10px]">
              <span className="flex items-center gap-1.5 text-gray-400 font-semibold">
                <Shield className="w-3.5 h-3.5 text-blue-400 fill-blue-400" /> STAMINA METER
              </span>
              <span className="font-mono text-blue-400">{Math.round(localPlayer.stamina)}%</span>
            </div>
            <div className="w-full bg-gray-950 h-2.5 rounded-full overflow-hidden border border-gray-900">
              <div
                className="bg-gradient-to-r from-blue-600 to-blue-400 h-full transition-all duration-150"
                style={{ width: `${localPlayer.stamina}%` }}
              />
            </div>
          </div>

          {/* Flashlight Charge */}
          <div className="space-y-1">
            <div className="flex justify-between text-[10px]">
              <span className="flex items-center gap-1.5 text-gray-400 font-semibold">
                <Battery className={`w-3.5 h-3.5 ${localPlayer.flashlightOn ? "text-yellow-400 animate-pulse" : "text-gray-500"}`} /> TORCH BATTERY
              </span>
              <span className="font-mono text-yellow-400">{Math.round(localPlayer.flashlightCharge)}%</span>
            </div>
            <div className="w-full bg-gray-950 h-2.5 rounded-full overflow-hidden border border-gray-900">
              <div
                className="bg-gradient-to-r from-yellow-500 to-yellow-300 h-full transition-all duration-300"
                style={{ width: `${localPlayer.flashlightCharge}%` }}
              />
            </div>
          </div>
        </div>

        {/* Backpack Inventory Slot list */}
        <div className="bg-black/80 border border-gray-900 rounded-xl p-4 space-y-3 shadow-md">
          <div className="flex justify-between items-center border-b border-gray-900 pb-2">
            <span className="font-bold text-gray-300 uppercase tracking-widest text-[10px]">Backpack Inventory</span>
            <span className="text-[9px] text-gray-500">{localPlayer.inventory.length} / 4 Slots Used</span>
          </div>

          {localPlayer.inventory.length === 0 ? (
            <p className="text-center py-6 text-gray-600 italic">Backpack is empty. Search chests or closets!</p>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {localPlayer.inventory.map((inv, idx) => {
                const isBattery = inv === "Battery";
                const isVehiclePart = [
                  "Wheel",
                  "Engine_Part",
                  "Steering_Wheel",
                  "Seat",
                  "Car_Frame",
                  "Fuel"
                ].includes(inv);

                return (
                  <div
                    key={idx}
                    className="bg-gray-950 border border-gray-900 hover:border-red-950/50 p-2.5 rounded-lg flex flex-col justify-between h-20 transition-all"
                  >
                    <div className="flex items-start justify-between">
                      <span className="text-[10px] font-bold text-red-300 leading-tight">
                        {inv.replace("_", " ")}
                      </span>
                      <button
                        onClick={() => onDropItem(inv)}
                        className="p-1 hover:bg-gray-900 rounded text-gray-500 hover:text-red-400 transition-colors"
                        title="Discard Item"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>

                    <div className="flex gap-1.5 mt-2">
                      {isBattery && (
                        <button
                          onClick={onRechargeBattery}
                          className="w-full bg-yellow-950 hover:bg-yellow-900 text-yellow-300 text-[8px] font-black uppercase tracking-wider py-1 rounded transition-colors"
                        >
                          Use Battery
                        </button>
                      )}
                      {isVehiclePart && (
                        <button
                          onClick={() => onInstallPart(inv)}
                          className="w-full bg-red-950 hover:bg-red-900 text-red-300 text-[8px] font-black uppercase tracking-wider py-1 rounded transition-colors"
                        >
                          Install
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 2. Middle Control panel: Car Repair workbench & escape progress */}
      <div className="flex-grow bg-black/80 border border-gray-900 rounded-xl p-5 space-y-4 shadow-md">
        <div className="flex justify-between items-center border-b border-gray-900 pb-2">
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 text-red-500" />
            <span className="font-bold text-gray-200 uppercase tracking-widest text-xs">Mansion Garage Vehicle Repair Deck</span>
          </div>
          <span className="text-[10px] bg-red-950/40 border border-red-900/30 text-red-400 px-2 py-0.5 rounded font-mono font-bold">
            PROGRESS: {room.escapeProgress}%
          </span>
        </div>

        <p className="text-[10px] text-gray-500 leading-relaxed">
          The heavy vehicle in the Garage requires 9 parts to start. Search the Mansion rooms, collect parts in your Backpack, and install them. Start engine once fully built to escape!
        </p>

        <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5">
          {requiredParts.map((part, idx) => {
            // Count installed copies vs required
            const reqCount = requiredParts.filter((p) => p.type === part.type).length;
            const installedCount = installedParts.filter((p) => p === part.type).length;
            // Map index-based match to color-code individual parts list
            const isInstalled = idx < installedCount || (part.type !== "Wheel" && installedParts.includes(part.type));

            return (
              <div
                key={idx}
                className={`p-2.5 rounded-lg border text-left flex items-center justify-between transition-all ${
                  isInstalled
                    ? "bg-green-950/10 border-green-900/40 text-green-400"
                    : "bg-black/50 border-gray-900 text-gray-500"
                }`}
              >
                <div>
                  <span className="block text-[9px] font-bold tracking-wide leading-tight">
                    {part.label}
                  </span>
                  <span className="text-[8px] uppercase font-mono mt-0.5 block">
                    {isInstalled ? "✅ INSTALLED" : "❌ OUTSTANDING"}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Start Vehicle Trigger */}
        <button
          onClick={onEscapeVehicle}
          disabled={room.escapeProgress < 100}
          className={`w-full font-black py-3 rounded-xl text-xs uppercase tracking-widest border transition-all ${
            room.escapeProgress >= 100
              ? "bg-green-700 hover:bg-green-600 text-white border-green-500 shadow-[0_0_20px_rgba(34,197,94,0.3)] animate-pulse"
              : "bg-gray-950 text-gray-600 border-gray-900 cursor-not-allowed"
          }`}
        >
          {room.escapeProgress >= 100 ? "🔑 START VEHICLE ENGINE & ESCAPE NOW!" : "CAR UNFIT FOR RECONSTRUCTION (PROGRESS BELOW 100%)"}
        </button>
      </div>

      {/* 3. Right Control panel: Spirit Box Transceiver & Teammates */}
      <div className="w-full lg:w-80 space-y-4">
        
        {/* Gemini Spirit Box Radio Panel */}
        <div className="bg-black/80 border border-gray-900 rounded-xl p-4 space-y-3 shadow-md">
          <button
            onClick={() => setShowSpiritBox(!showSpiritBox)}
            className="w-full flex justify-between items-center font-bold text-gray-300 uppercase tracking-widest text-[10px] pb-1 border-b border-gray-900 text-left"
          >
            <span className="flex items-center gap-1.5 text-blue-400">
              <Radio className="w-3.5 h-3.5" /> Spirits Transceiver Box
            </span>
            <span>{showSpiritBox ? "COLLAPSE" : "OPEN"}</span>
          </button>

          {showSpiritBox && (
            <div className="space-y-3 animate-fadeIn">
              <p className="text-[10px] text-gray-500 leading-relaxed">
                Tune the high-frequency Spirit box receiver (requires GEMINI_API_KEY). Ask the haunting mansion ghost questions in real-time. Wait for static responses!
              </p>

              {/* Response Log */}
              <div className="bg-[#050508] border border-gray-900 p-3 rounded-lg min-h-[60px] max-h-[110px] overflow-y-auto flex items-center justify-center text-center font-mono text-[10px]">
                {spiritLoading ? (
                  <span className="text-gray-500 animate-pulse">... TUNING HIGH FREQUENCIES ...</span>
                ) : spiritReply ? (
                  <span className="text-red-400 tracking-wide font-black uppercase">{spiritReply}</span>
                ) : (
                  <span className="text-gray-600 italic">TRANSCEIVER SILENT. SEND SPIRIT PROMPT BELOW.</span>
                )}
              </div>

              {/* Form Input */}
              <form onSubmit={handleSpiritQuery} className="flex gap-2">
                <input
                  type="text"
                  maxLength={60}
                  value={spiritQuery}
                  onChange={(e) => setSpiritQuery(e.target.value)}
                  placeholder="Ask ghost something..."
                  className="flex-grow bg-[#050508] border border-gray-900 text-[10px] px-2 py-1.5 rounded focus:outline-none focus:border-blue-500 text-gray-300 transition-colors"
                />
                <button
                  type="submit"
                  disabled={spiritLoading}
                  className="p-1.5 hover:bg-gray-900 rounded text-blue-400 transition-colors"
                >
                  <Send className="w-4.5 h-4.5" />
                </button>
              </form>
            </div>
          )}
        </div>

        {/* Teammates Dashboard status */}
        <div className="bg-black/80 border border-gray-900 rounded-xl p-4 space-y-3 shadow-md">
          <span className="font-bold text-gray-300 uppercase tracking-widest text-[10px] block border-b border-gray-900 pb-2">
            Mansion Team Status
          </span>

          {otherPlayers.length === 0 ? (
            <p className="text-center py-3 text-gray-600 italic">No other investigators connected.</p>
          ) : (
            <div className="space-y-2.5 max-h-[120px] overflow-y-auto">
              {otherPlayers.map((p) => (
                <div key={p.id} className="flex items-center justify-between text-[10px] bg-black/50 p-2 rounded border border-gray-950">
                  <div className="flex items-center gap-2">
                    <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: p.color }} />
                    <span className="font-semibold text-gray-300">{p.name}</span>
                  </div>

                  <div className="text-right">
                    {p.isDead ? (
                      <span className="text-red-500 font-extrabold uppercase font-mono">💀 DEAD</span>
                    ) : (
                      <span className="text-green-500 font-bold uppercase font-mono">HP: {p.health}%</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
