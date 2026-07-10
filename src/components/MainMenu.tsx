/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from "react";
import { Play, Shield, Award, Users, Volume2, HelpCircle, Flame, Star } from "lucide-react";
import { UserStats } from "../types";

interface MainMenuProps {
  onJoinLobby: (code: string, name: string) => void;
  onCreateLobby: (name: string) => void;
  onStartOfflineExpedition?: (name: string) => void;
  playerStats: UserStats | null;
  fetchStats: (name: string) => void;
}

export default function MainMenu({
  onJoinLobby,
  onCreateLobby,
  onStartOfflineExpedition,
  playerStats,
  fetchStats,
}: MainMenuProps) {
  const [username, setUsername] = useState(() => localStorage.getItem("ghost_dot_username") || "");
  const [roomCode, setRoomCode] = useState("");
  const [activeTab, setActiveTab] = useState<"play" | "stats" | "leaderboard" | "controls">("play");
  const [leaderboard, setLeaderboard] = useState<UserStats[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    if (username) {
      localStorage.setItem("ghost_dot_username", username);
      fetchStats(username);
    }
  }, [username]);

  useEffect(() => {
    if (activeTab === "leaderboard") {
      fetch("/api/leaderboard")
        .then((res) => res.json())
        .then((data) => setLeaderboard(data))
        .catch((err) => console.error("Error fetching leaderboard", err));
    }
  }, [activeTab]);

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim()) {
      setError("Please set an investigator name first!");
      return;
    }
    if (!roomCode.trim() || roomCode.length < 4) {
      setError("Please enter a valid 4-character room code!");
      return;
    }
    setError("");
    onJoinLobby(roomCode.toUpperCase().trim(), username.trim());
  };

  const handleCreate = () => {
    if (!username.trim()) {
      setError("Please set an investigator name first!");
      return;
    }
    setError("");
    onCreateLobby(username.trim());
  };

  return (
    <div className="min-h-screen bg-[#07070a] text-gray-200 font-sans flex flex-col justify-between overflow-x-hidden relative selection:bg-red-900 selection:text-white">
      {/* Background visual atmosphere */}
      <div className="absolute inset-0 bg-radial-at-t from-[#110c14] via-[#07070a] to-[#030305] opacity-80 pointer-events-none" />
      
      {/* Rain Particle Overlay */}
      <div className="absolute inset-0 bg-[url('data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0IiBoZWlnaHQ9IjQwIj48cmVjdCB3aWR0aD0iMSIgaGVpZ2h0PSIxNSIgZmlsbD0icmdiYSgyNTUsMjU1LDI1NSwwLjA1KSIvPjwvc3ZnPg==')] opacity-40 pointer-events-none" />

      {/* Header Splash */}
      <header className="pt-12 pb-6 px-4 text-center z-10">
        <p className="text-xs tracking-[0.4em] text-red-500 font-semibold mb-2 animate-pulse">
          SALDOT MEDIA PRESENTS
        </p>
        <h1 className="text-5xl md:text-7xl font-extrabold tracking-tighter text-transparent bg-clip-text bg-gradient-to-b from-gray-100 via-gray-300 to-gray-600 drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]">
          GHOST DOT
        </h1>
        <p className="text-sm tracking-[0.2em] text-gray-400 mt-2">
          MULTIPLAYER CO-OP HORROR EXPERIENCE
        </p>
        <p className="text-[10px] text-gray-600 mt-1">
          Producer: Salim Okr • Copyright © 2026 Saldot Media
        </p>
      </header>

      {/* Main Panel Content */}
      <main className="flex-grow flex items-center justify-center p-4 z-10">
        <div className="w-full max-w-4xl bg-black/40 border border-red-900/30 rounded-2xl backdrop-blur-md shadow-2xl flex flex-col md:flex-row overflow-hidden">
          
          {/* Navigation Sidebar */}
          <div className="w-full md:w-60 bg-black/60 border-b md:border-b-0 md:border-r border-red-950/40 p-4 flex md:flex-col gap-1 justify-around md:justify-start">
            <button
              onClick={() => setActiveTab("play")}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-all ${
                activeTab === "play"
                  ? "bg-red-950/50 text-red-400 border-l-2 border-red-500"
                  : "text-gray-400 hover:bg-gray-900/50 hover:text-gray-200"
              }`}
            >
              <Play className="w-4 h-4" />
              <span>Investigate</span>
            </button>
            <button
              onClick={() => setActiveTab("stats")}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-all ${
                activeTab === "stats"
                  ? "bg-red-950/50 text-red-400 border-l-2 border-red-500"
                  : "text-gray-400 hover:bg-gray-900/50 hover:text-gray-200"
              }`}
            >
              <Shield className="w-4 h-4" />
              <span>My Stats</span>
            </button>
            <button
              onClick={() => setActiveTab("leaderboard")}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-all ${
                activeTab === "leaderboard"
                  ? "bg-red-950/50 text-red-400 border-l-2 border-red-500"
                  : "text-gray-400 hover:bg-gray-900/50 hover:text-gray-200"
              }`}
            >
              <Award className="w-4 h-4" />
              <span>Survivors</span>
            </button>
            <button
              onClick={() => setActiveTab("controls")}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-all ${
                activeTab === "controls"
                  ? "bg-red-950/50 text-red-400 border-l-2 border-red-500"
                  : "text-gray-400 hover:bg-gray-900/50 hover:text-gray-200"
              }`}
            >
              <HelpCircle className="w-4 h-4" />
              <span>Guidebook</span>
            </button>
          </div>

          {/* Tab Viewer Area */}
          <div className="flex-grow p-6 md:p-8 min-h-[350px] flex flex-col justify-between">
            {activeTab === "play" && (
              <div className="space-y-6">
                <div>
                  <h3 className="text-xl font-bold text-gray-200">Mansion Dispatch</h3>
                  <p className="text-xs text-gray-400 mt-1">Set your investigator credentials and select a room to enter.</p>
                </div>

                {error && (
                  <div className="p-3 bg-red-950/40 border border-red-900/50 rounded-lg text-xs text-red-400">
                    {error}
                  </div>
                )}

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-gray-400 mb-2">
                      Investigator Name
                    </label>
                    <input
                      type="text"
                      maxLength={16}
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Enter Username"
                      className="w-full bg-[#0a0a0f] border border-gray-800 focus:border-red-900 rounded-lg px-4 py-3 text-sm text-gray-200 focus:outline-none focus:ring-1 focus:ring-red-900 transition-all"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                    {/* Create Session */}
                    <div className="p-4 bg-black/30 border border-gray-900 rounded-xl space-y-3">
                      <h4 className="text-sm font-bold text-gray-300">New Exploration</h4>
                      <p className="text-xs text-gray-500">Host a session and share room code with friends.</p>
                      <button
                        onClick={handleCreate}
                        className="w-full bg-red-950 hover:bg-red-900 text-red-100 font-semibold py-2.5 px-4 rounded-lg text-xs transition-colors flex items-center justify-center gap-2 border border-red-800"
                      >
                        <Users className="w-4 h-4" />
                        Host Mansion Room
                      </button>
                    </div>

                    {/* Join Session */}
                    <form onSubmit={handleJoin} className="p-4 bg-black/30 border border-gray-900 rounded-xl space-y-3">
                      <h4 className="text-sm font-bold text-gray-300">Join Exploration</h4>
                      <input
                        type="text"
                        maxLength={4}
                        value={roomCode}
                        onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                        placeholder="ROOM CODE (e.g. SL7H)"
                        className="w-full bg-[#0a0a0f] border border-gray-800 text-center uppercase tracking-widest text-sm text-red-400 placeholder-gray-600 rounded-lg py-2 focus:outline-none focus:border-red-900 transition-all"
                      />
                      <button
                        type="submit"
                        className="w-full bg-gray-900 hover:bg-gray-800 text-gray-200 font-semibold py-2.5 px-4 rounded-lg text-xs transition-colors flex items-center justify-center gap-2 border border-gray-800"
                      >
                        <Play className="w-4 h-4" />
                        Join Room Code
                      </button>
                    </form>

                    {/* Offline Play Option */}
                    <div className="p-4 bg-red-950/10 border border-red-900/30 rounded-xl space-y-3 col-span-1 md:col-span-2 mt-2">
                      <div className="flex justify-between items-center">
                        <div>
                          <h4 className="text-sm font-bold text-red-400 flex items-center gap-2">
                            <Flame className="w-4 h-4 text-red-500 fill-red-500 animate-pulse" />
                            Offline Solo Expedition
                          </h4>
                          <p className="text-xs text-gray-400 mt-0.5">Explore the mansion solo with direct local simulation. Play completely offline.</p>
                        </div>
                        <span className="text-[9px] font-bold tracking-wider text-green-400 bg-green-950/40 border border-green-800/40 px-2 py-0.5 rounded">
                          STABLE
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (!username.trim()) {
                            setError("Please set an investigator name first!");
                            return;
                          }
                          setError("");
                          onStartOfflineExpedition?.(username.trim());
                        }}
                        className="w-full bg-red-900 hover:bg-red-800 text-white font-bold py-2.5 px-4 rounded-lg text-xs transition-colors flex items-center justify-center gap-2 border border-red-700 shadow-lg"
                      >
                        <Play className="w-4 h-4 fill-white" />
                        Enter Mansion (Offline Solo)
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === "stats" && (
              <div className="space-y-6">
                <div>
                  <h3 className="text-xl font-bold text-gray-200">Investigator Folder</h3>
                  <p className="text-xs text-gray-400 mt-1">Your career stats of mansion encounters.</p>
                </div>

                {!username ? (
                  <div className="text-center py-8 text-gray-500 text-sm">
                    Enter an Investigator Name on the main tab to compile stats.
                  </div>
                ) : playerStats ? (
                  <div className="space-y-4">
                    {/* Level Badge */}
                    <div className="flex items-center gap-4 p-4 bg-red-950/20 border border-red-950/30 rounded-xl">
                      <div className="w-12 h-12 rounded-full bg-red-900/40 border border-red-500 flex items-center justify-center text-red-400 font-bold text-lg">
                        Lvl {playerStats.level}
                      </div>
                      <div className="flex-grow">
                        <div className="flex justify-between text-xs text-gray-400 mb-1">
                          <span>XP Meter</span>
                          <span>{playerStats.xp} / {playerStats.level * 100} XP</span>
                        </div>
                        <div className="w-full bg-gray-900 h-2 rounded-full overflow-hidden">
                          <div
                            className="bg-red-600 h-full transition-all duration-500"
                            style={{ width: `${(playerStats.xp / (playerStats.level * 100)) * 100}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="bg-black/30 border border-gray-900 p-3 rounded-lg text-center">
                        <span className="block text-xl font-extrabold text-green-500">{playerStats.wins}</span>
                        <span className="text-[10px] uppercase text-gray-400">Wins</span>
                      </div>
                      <div className="bg-black/30 border border-gray-900 p-3 rounded-lg text-center">
                        <span className="block text-xl font-extrabold text-red-500">{playerStats.losses}</span>
                        <span className="text-[10px] uppercase text-gray-400">Losses</span>
                      </div>
                      <div className="bg-black/30 border border-gray-900 p-3 rounded-lg text-center">
                        <span className="block text-xl font-extrabold text-blue-400">{playerStats.escapes}</span>
                        <span className="text-[10px] uppercase text-gray-400">Escapes</span>
                      </div>
                      <div className="bg-black/30 border border-gray-900 p-3 rounded-lg text-center">
                        <span className="block text-xl font-extrabold text-gray-500">{playerStats.deaths}</span>
                        <span className="text-[10px] uppercase text-gray-400">Deaths</span>
                      </div>
                    </div>

                    <div>
                      <h4 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Unlocked Achievements</h4>
                      {playerStats.achievements.length === 0 ? (
                        <p className="text-xs text-gray-600">No achievements earned yet. Survive to unlock!</p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {playerStats.achievements.map((ach, i) => (
                            <span key={i} className="flex items-center gap-1.5 px-2.5 py-1 bg-yellow-950/40 border border-yellow-800/50 rounded-full text-[10px] font-medium text-yellow-400">
                              <Star className="w-3 h-3 fill-yellow-400" />
                              {ach}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="text-center py-8 text-gray-500 text-sm animate-pulse">
                    Loading stats from server file...
                  </div>
                )}
              </div>
            )}

            {activeTab === "leaderboard" && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-xl font-bold text-gray-200">Hall of Survivors</h3>
                  <p className="text-xs text-gray-400 mt-1">Top investigators by experience and level.</p>
                </div>

                <div className="bg-black/40 border border-gray-900 rounded-xl overflow-hidden text-xs">
                  <div className="grid grid-cols-12 bg-black/80 p-3 text-gray-400 font-bold uppercase tracking-wider border-b border-gray-900">
                    <div className="col-span-2">Rank</div>
                    <div className="col-span-6">Investigator</div>
                    <div className="col-span-2 text-center">Level</div>
                    <div className="col-span-2 text-right">Escapes</div>
                  </div>

                  <div className="divide-y divide-gray-950 max-h-[220px] overflow-y-auto">
                    {leaderboard.length === 0 ? (
                      <div className="p-4 text-center text-gray-600">No registered investigators found. Be the first!</div>
                    ) : (
                      leaderboard.map((user, idx) => (
                        <div key={user.username} className="grid grid-cols-12 p-3 items-center hover:bg-gray-900/20">
                          <div className="col-span-2 text-gray-400 font-bold">#{idx + 1}</div>
                          <div className="col-span-6 font-semibold text-gray-300">{user.username}</div>
                          <div className="col-span-2 text-center font-bold text-red-400">Lvl {user.level}</div>
                          <div className="col-span-2 text-right text-green-500 font-bold">{user.escapes}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}

            {activeTab === "controls" && (
              <div className="space-y-4 text-xs leading-relaxed text-gray-400">
                <div>
                  <h3 className="text-base font-bold text-gray-200">Survival Protocol</h3>
                  <p className="text-xs text-gray-400 mt-0.5">Learn how to make it out alive.</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2 bg-black/20 p-3 border border-gray-900 rounded-lg">
                    <h4 className="font-bold text-gray-300">Movement & Actions</h4>
                    <p>⌨️ <b className="text-gray-200">WASD / Arrow Keys</b>: Navigate Investigator Dot</p>
                    <p>🏃 <b className="text-gray-200">SHIFT (Hold)</b>: Sprint (Makes red sound waves!)</p>
                    <p>🧘 <b className="text-gray-200">C / CTRL</b>: Crouch (Quiet & fast stamina regen)</p>
                    <p>🔦 <b className="text-gray-200">F (Press)</b>: Toggle Flashlight (Recharge with Battery)</p>
                  </div>

                  <div className="space-y-2 bg-black/20 p-3 border border-gray-900 rounded-lg">
                    <h4 className="font-bold text-gray-300">Mansion Interactions</h4>
                    <p>🚪 <b className="text-gray-200">E / Click Objects</b>: Open cabinets, unlock doors, hide in beds/closets</p>
                    <p>🔧 <b className="text-gray-200">Garage Vehicle</b>: Collect 4 Wheels, Engine Part, Frame, Seat, Steering Wheel, and Fuel. Install them to escape!</p>
                    <p>📻 <b className="text-gray-200">Spirit Radio (Office)</b>: Send real-time chat messages to trigger the server-side Gemini ghost voice whisperer!</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Footer Branding */}
      <footer className="pb-8 text-center text-xs text-gray-600 z-10 space-y-1">
        <p>Ghost Dot Multiplayer is a proprietary creation of Saldot Media.</p>
        <p>All assets and graphics are procedurally synthesized. Version 1.2.0 • 2026</p>
      </footer>
    </div>
  );
}
