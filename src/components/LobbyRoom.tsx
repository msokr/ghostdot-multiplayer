/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from "react";
import { Send, Check, AlertCircle, Copy, LogOut } from "lucide-react";
import { Player, ChatMessage } from "../types";

interface LobbyRoomProps {
  lobbyCode: string;
  players: Player[];
  playerId: string;
  hostId: string;
  chatMessages: ChatMessage[];
  onStartGame: () => void;
  onToggleReady: () => void;
  onLeaveRoom: () => void;
  onSendChat: (text: string) => void;
}

export default function LobbyRoom({
  lobbyCode,
  players,
  playerId,
  hostId,
  chatMessages,
  onStartGame,
  onToggleReady,
  onLeaveRoom,
  onSendChat,
}: LobbyRoomProps) {
  const [chatInput, setChatInput] = useState("");
  const chatEndRef = useRef<HTMLDivElement>(null);
  const isHost = playerId === hostId;
  const localPlayer = players.find((p) => p.id === playerId);
  const allReady = players.filter((p) => p.id !== hostId).every((p) => p.ready);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    onSendChat(chatInput.trim());
    setChatInput("");
  };

  const handleCopyCode = () => {
    navigator.clipboard.writeText(lobbyCode);
    alert(`Lobby Code ${lobbyCode} copied to clipboard!`);
  };

  return (
    <div className="min-h-screen bg-[#07070a] text-gray-200 p-4 flex items-center justify-center relative">
      <div className="absolute inset-0 bg-radial-at-t from-[#140c11] via-[#07070a] to-[#030305] opacity-85 pointer-events-none" />

      <div className="w-full max-w-5xl bg-black/60 border border-red-950/40 rounded-2xl p-6 md:p-8 backdrop-blur-md shadow-2xl flex flex-col lg:flex-row gap-6 z-10">
        
        {/* Left Side: Players & Connection Status */}
        <div className="flex-grow flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <div>
                <span className="text-[10px] tracking-[0.2em] text-red-500 font-semibold uppercase">ACTIVE INVESTIGATION LOBBY</span>
                <h2 className="text-2xl font-black text-gray-100 flex items-center gap-3">
                  Mansion Room Code: <span className="text-red-500 font-mono tracking-wider">{lobbyCode}</span>
                  <button
                    onClick={handleCopyCode}
                    className="p-1 hover:bg-gray-900 rounded text-gray-400 hover:text-gray-200 transition-colors"
                    title="Copy Room Code"
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                </h2>
              </div>
              <button
                onClick={onLeaveRoom}
                className="flex items-center gap-2 bg-gray-950 hover:bg-red-950 hover:text-red-400 text-gray-400 text-xs py-2 px-3.5 rounded-lg border border-gray-900 hover:border-red-900/40 transition-all"
              >
                <LogOut className="w-4 h-4" />
                Leave Lobby
              </button>
            </div>

            <hr className="border-gray-900" />

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-3">
                Investigators Present ({players.length} / 8)
              </h3>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {players.map((p) => {
                  const isPlayerHost = p.id === hostId;
                  const isMe = p.id === playerId;
                  return (
                    <div
                      key={p.id}
                      className={`flex items-center justify-between p-3 rounded-xl border transition-all ${
                        isMe
                          ? "bg-red-950/10 border-red-900/30 shadow-[0_0_15px_rgba(239,68,68,0.05)]"
                          : "bg-black/40 border-gray-900"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        {/* Dot visual representation */}
                        <div
                          className="w-4.5 h-4.5 rounded-full border-2 border-white/20 shadow-md animate-pulse"
                          style={{ backgroundColor: p.color }}
                        />
                        <div>
                          <span className="text-sm font-semibold text-gray-200">
                            {p.name} {isMe && <span className="text-[10px] text-red-400">(You)</span>}
                          </span>
                          <span className="block text-[9px] text-gray-500 uppercase font-semibold">
                            {isPlayerHost ? "⚡ Team Leader" : "Investigator"} • ping: {p.ping}ms
                          </span>
                        </div>
                      </div>

                      <div>
                        {isPlayerHost ? (
                          <span className="text-[9px] font-bold uppercase tracking-wider text-red-400 bg-red-950/40 border border-red-900/40 px-2 py-1 rounded">
                            Host
                          </span>
                        ) : p.ready ? (
                          <span className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-green-400 bg-green-950/30 border border-green-900/40 px-2 py-1 rounded">
                            <Check className="w-3 h-3" /> Ready
                          </span>
                        ) : (
                          <span className="text-[9px] font-bold uppercase tracking-wider text-yellow-500 bg-yellow-950/20 border border-yellow-900/30 px-2 py-1 rounded">
                            Waiting
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Start Action Controls */}
          <div className="bg-black/30 border border-gray-950 p-5 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="text-xs text-gray-400 max-w-md flex gap-2.5">
              <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0" />
              <span>
                {isHost
                  ? "As Host, you can start the expedition once everyone readies up. Team members must repair the car in the Garage using tools spread across the mansion to escape!"
                  : "Toggle your ready check below. Once the leader triggers start, you'll wake up in the dark mansion."}
              </span>
            </div>

            <div className="flex gap-3">
              {!isHost && (
                <button
                  onClick={onToggleReady}
                  className={`w-full md:w-auto font-bold py-3 px-6 rounded-xl text-xs uppercase tracking-wider border transition-all ${
                    localPlayer?.ready
                      ? "bg-green-950 hover:bg-green-900 border-green-800 text-green-100"
                      : "bg-yellow-950 hover:bg-yellow-900 border-yellow-800 text-yellow-100"
                  }`}
                >
                  {localPlayer?.ready ? "Ready!" : "Click to Ready Up"}
                </button>
              )}

              {isHost && (
                <button
                  onClick={onStartGame}
                  disabled={!allReady && players.length > 1}
                  className={`w-full md:w-auto font-black py-3 px-8 rounded-xl text-xs uppercase tracking-widest transition-all ${
                    allReady || players.length === 1
                      ? "bg-red-700 hover:bg-red-600 text-white shadow-[0_0_20px_rgba(239,68,68,0.2)] border border-red-500 cursor-pointer"
                      : "bg-gray-900 text-gray-500 border border-gray-800 cursor-not-allowed"
                  }`}
                >
                  Start Exploration
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right Side: Radio / Chat logs */}
        <div className="w-full lg:w-96 flex flex-col h-[400px] lg:h-[500px] bg-black/50 border border-gray-900 rounded-xl overflow-hidden">
          <div className="p-3 bg-black/80 border-b border-gray-900 text-xs font-bold uppercase tracking-wider text-gray-400 flex items-center justify-between">
            <span>Investigator Comms Chat</span>
            <span className="w-2 h-2 rounded-full bg-blue-500 animate-ping" />
          </div>

          {/* Comms stream */}
          <div className="flex-grow p-4 overflow-y-auto space-y-3 font-mono text-[11px] leading-relaxed">
            {chatMessages.map((msg) => {
              if (msg.isSystem) {
                return (
                  <div key={msg.id} className="p-2.5 bg-red-950/10 border border-red-950/20 text-red-400 rounded-lg text-center">
                    {msg.text}
                  </div>
                );
              }
              const isMe = msg.senderId === playerId;
              return (
                <div key={msg.id} className={`flex flex-col ${isMe ? "items-end" : "items-start"}`}>
                  <span className="text-[9px] text-gray-500 mb-0.5">{msg.senderName}</span>
                  <div
                    className={`max-w-[85%] px-3 py-1.5 rounded-lg ${
                      isMe
                        ? "bg-red-900/20 border border-red-900/30 text-red-200 rounded-tr-none"
                        : "bg-gray-900/60 border border-gray-800/80 text-gray-300 rounded-tl-none"
                    }`}
                  >
                    {msg.text}
                  </div>
                </div>
              );
            })}
            <div ref={chatEndRef} />
          </div>

          {/* Typing input */}
          <form onSubmit={handleSend} className="p-2 bg-black/80 border-t border-gray-900 flex gap-2">
            <input
              type="text"
              maxLength={120}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Type message..."
              className="flex-grow bg-[#050508] border border-gray-800 text-xs px-3 py-2 rounded focus:outline-none focus:border-red-900 text-gray-200 transition-colors"
            />
            <button
              type="submit"
              className="p-2 hover:bg-gray-900 rounded text-red-500 transition-colors"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
