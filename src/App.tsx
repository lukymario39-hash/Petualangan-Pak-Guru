import React, { useState, useEffect } from 'react';
import { GameMode, PlayMode, StudentProfile, LocationLevel, Question, DatabaseConfig, StudentSubmission, MultiplayerRoom } from './types';
import {
  INITIAL_LOCATIONS,
  INITIAL_QUESTIONS,
  DEFAULT_STUDENT_PROFILE
} from './data/defaultGameData';
import { getStoredDbConfig, submitScoreToDatabase } from './utils/gasClient';
import { soundFx } from './utils/soundEffects';

import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { DatabaseModal } from './components/DatabaseModal';
import { TeacherAuthModal } from './components/TeacherAuthModal';

import { GameCanvas } from './components/SiswaView/GameCanvas';
import { QuizModal } from './components/SiswaView/QuizModal';
import { StudentSetupModal } from './components/SiswaView/StudentSetupModal';
import { InventoryModal } from './components/SiswaView/InventoryModal';
import { LeaderboardModal } from './components/SiswaView/LeaderboardModal';
import { StudentProgressModal } from './components/SiswaView/StudentProgressModal';
import { NewUserTourModal } from './components/SiswaView/NewUserTourModal';
import { JoinMultiplayerModal } from './components/SiswaView/JoinMultiplayerModal';

import { GuruDashboard } from './components/GuruView/GuruDashboard';

export default function App() {
  // Game Mode
  const [gameMode, setGameMode] = useState<GameMode>('siswa');

  // Sound FX
  const [soundEnabled, setSoundEnabled] = useState(true);

  // Database Config
  const [dbConfig, setDbConfig] = useState<DatabaseConfig>(() => getStoredDbConfig());

  // Student Profile
  const [student, setStudent] = useState<StudentProfile>(() => {
    const saved = localStorage.getItem('pakguruai_student_profile');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.error(e);
      }
    }
    return DEFAULT_STUDENT_PROFILE;
  });

  // RPG Level Locations
  const [locations, setLocations] = useState<LocationLevel[]>(() => {
    const saved = localStorage.getItem('pakguruai_locations');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.error(e);
      }
    }
    return INITIAL_LOCATIONS;
  });

  // Question Bank
  const [questions, setQuestions] = useState<Question[]>(() => {
    const saved = localStorage.getItem('pakguruai_questions');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.error(e);
      }
    }
    return INITIAL_QUESTIONS;
  });

  // Play Mode & Multiplayer state
  const [playMode, setPlayMode] = useState<PlayMode>('solo');
  const [isMultiplayerAdmin, setIsMultiplayerAdmin] = useState(true);
  const [isJoinMultiplayerModalOpen, setIsJoinMultiplayerModalOpen] = useState(false);
  
  const [multiplayerRoom, setMultiplayerRoom] = useState<MultiplayerRoom>(() => {
    const saved = localStorage.getItem('petualangan_room_KELAS-8A');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.error(e);
      }
    }
    return {
      roomCode: 'KELAS-8A',
      roomName: 'Ruang Kelas 8A',
      hostName: 'Pak Guru (Admin)',
      isGameStarted: false,
      createdAt: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
      players: [],
    };
  });

  // Helper to broadcast event across browser tabs and localStorage
  const broadcastMultiplayerEvent = (data: any) => {
    try {
      if ('BroadcastChannel' in window) {
        const bc = new BroadcastChannel('petualangan_kelas_mp_channel');
        bc.postMessage(data);
        bc.close();
      }
    } catch (e) {
      console.error(e);
    }
    try {
      localStorage.setItem(
        'petualangan_mp_sync_event',
        JSON.stringify({ ...data, _ts: Date.now() })
      );
    } catch (e) {
      console.error(e);
    }
  };

  // Listen to cross-tab multiplayer sync events
  useEffect(() => {
    const handleIncomingEvent = (data: any) => {
      if (!data || !data.roomCode) return;
      if (data.roomCode !== multiplayerRoom.roomCode) return;

      if (data.type === 'START_GAME') {
        setMultiplayerRoom((prev) => {
          const updated = {
            ...prev,
            isGameStarted: true,
            players: prev.players.map((p) => ({
              ...p,
              status: 'Sedang Berpetualang 🎮' as const,
            })),
          };
          localStorage.setItem(`petualangan_room_${prev.roomCode}`, JSON.stringify(updated));
          return updated;
        });
      } else if (data.type === 'SYNC_ROOM' && data.room) {
        setMultiplayerRoom(data.room);
        localStorage.setItem(`petualangan_room_${data.room.roomCode}`, JSON.stringify(data.room));
      } else if (data.type === 'SYNC_PLAYER' && data.player) {
        setMultiplayerRoom((prev) => {
          const exists = prev.players.some((p) => p.name === data.player.name);
          const newPlayers = exists
            ? prev.players.map((p) => (p.name === data.player.name ? { ...p, ...data.player } : p))
            : [...prev.players, data.player];
          const updated = { ...prev, players: newPlayers };
          localStorage.setItem(`petualangan_room_${prev.roomCode}`, JSON.stringify(updated));
          return updated;
        });
      } else if (data.type === 'CHAT_MESSAGE' && data.chatMsg) {
        setMultiplayerRoom((prev) => {
          const existingMsgs = prev.chatMessages || [];
          const updatedMsgs = [...existingMsgs, data.chatMsg].slice(-50);
          const updated = { ...prev, chatMessages: updatedMsgs };
          localStorage.setItem(`petualangan_room_${prev.roomCode}`, JSON.stringify(updated));
          return updated;
        });
      } else if (data.type === 'JOIN_ROOM' && data.player) {
        setMultiplayerRoom((prev) => {
          const exists = prev.players.some((p) => p.name === data.player.name);
          const newPlayers = exists
            ? prev.players.map((p) => (p.name === data.player.name ? { ...p, ...data.player } : p))
            : [...prev.players, data.player];

          const updated = { ...prev, players: newPlayers };
          localStorage.setItem(`petualangan_room_${prev.roomCode}`, JSON.stringify(updated));

          // Reply with sync so newcomer gets complete room state
          if (isMultiplayerAdmin) {
            setTimeout(() => {
              broadcastMultiplayerEvent({
                type: 'SYNC_ROOM',
                roomCode: prev.roomCode,
                room: updated,
              });
            }, 100);
          }
          return updated;
        });
      } else if (data.type === 'REQUEST_SYNC') {
        broadcastMultiplayerEvent({
          type: 'SYNC_ROOM',
          roomCode: multiplayerRoom.roomCode,
          room: multiplayerRoom,
        });
      }
    };

    // BroadcastChannel listener
    let bc: BroadcastChannel | null = null;
    if ('BroadcastChannel' in window) {
      bc = new BroadcastChannel('petualangan_kelas_mp_channel');
      bc.onmessage = (evt) => handleIncomingEvent(evt.data);
    }

    // Storage event listener fallback
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'petualangan_mp_sync_event' && e.newValue) {
        try {
          const data = JSON.parse(e.newValue);
          handleIncomingEvent(data);
        } catch (err) {
          console.error(err);
        }
      }
    };
    window.addEventListener('storage', handleStorage);

    return () => {
      if (bc) bc.close();
      window.removeEventListener('storage', handleStorage);
    };
  }, [multiplayerRoom.roomCode, isMultiplayerAdmin]);

  // Sync current student into room player list whenever student details change
  useEffect(() => {
    const myPlayerObj = {
      id: `p_std_${student.id || student.name}`,
      name: student.name,
      classGrade: student.classGrade || 'Kelas 8A',
      avatar: student.avatar,
      level: student.level,
      score: student.currentExp,
      gold: student.gold,
      locationId: student.currentLocationId,
      status: multiplayerRoom.isGameStarted ? ('Sedang Berpetualang 🎮' as const) : ('Siap Bermain 🟢' as const),
      isHost: isMultiplayerAdmin,
      joinedAt: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
    };

    setMultiplayerRoom((prev) => {
      const hasMe = prev.players.some((p) => p.name === student.name);

      let newPlayers;
      if (!hasMe) {
        newPlayers = [...prev.players, myPlayerObj];
      } else {
        newPlayers = prev.players.map((p) =>
          p.name === student.name
            ? {
                ...p,
                classGrade: student.classGrade || p.classGrade,
                avatar: student.avatar,
                level: student.level,
                score: student.currentExp,
                gold: student.gold,
                locationId: student.currentLocationId,
                isHost: isMultiplayerAdmin,
              }
            : p
        );
      }

      const updatedRoom = { ...prev, players: newPlayers };
      localStorage.setItem(`petualangan_room_${prev.roomCode}`, JSON.stringify(updatedRoom));
      return updatedRoom;
    });

    // Broadcast updated student stats to all connected room members
    broadcastMultiplayerEvent({
      type: 'SYNC_PLAYER',
      roomCode: multiplayerRoom.roomCode,
      player: myPlayerObj,
    });
  }, [student.name, student.avatar, student.level, student.currentExp, student.gold, student.classGrade, student.currentLocationId, isMultiplayerAdmin]);

  const handleSendChatMessage = (text: string) => {
    if (!text.trim()) return;
    const newMsg = {
      id: `chat_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
      sender: student.name,
      avatar: student.avatar,
      text,
      time: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
    };

    setMultiplayerRoom((prev) => {
      const existing = prev.chatMessages || [];
      const updated = { ...prev, chatMessages: [...existing, newMsg].slice(-50) };
      localStorage.setItem(`petualangan_room_${prev.roomCode}`, JSON.stringify(updated));
      return updated;
    });

    broadcastMultiplayerEvent({
      type: 'CHAT_MESSAGE',
      roomCode: multiplayerRoom.roomCode,
      chatMsg: newMsg,
    });
  };

  const handleCreateMultiplayerRoom = (code: string, name: string) => {
    const myPlayer = {
      id: `p_host_${Date.now()}`,
      name: student.name,
      classGrade: student.classGrade || 'Kelas 8A',
      avatar: student.avatar,
      level: student.level,
      score: student.currentExp,
      gold: student.gold,
      status: 'Siap Bermain 🟢' as const,
      isHost: true,
      joinedAt: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
    };

    const newRoom: MultiplayerRoom = {
      roomCode: code,
      roomName: name,
      hostName: `${student.name} (Admin)`,
      isGameStarted: false,
      createdAt: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
      players: [myPlayer],
    };

    setMultiplayerRoom(newRoom);
    setIsMultiplayerAdmin(true);
    setPlayMode('multiplayer');

    localStorage.setItem(`petualangan_room_${code}`, JSON.stringify(newRoom));
    broadcastMultiplayerEvent({
      type: 'SYNC_ROOM',
      roomCode: code,
      room: newRoom,
    });
  };

  const handleJoinMultiplayerRoom = (code: string) => {
    let existingRoomData: MultiplayerRoom | null = null;
    const saved = localStorage.getItem(`petualangan_room_${code}`);
    if (saved) {
      try {
        existingRoomData = JSON.parse(saved);
      } catch (e) {
        console.error(e);
      }
    }

    const joiningPlayer = {
      id: `p_join_${Date.now()}`,
      name: student.name,
      classGrade: student.classGrade || 'Kelas 8A',
      avatar: student.avatar,
      level: student.level,
      score: student.currentExp,
      gold: student.gold,
      status: (existingRoomData?.isGameStarted ? 'Sedang Berpetualang 🎮' : 'Siap Bermain 🟢') as any,
      isHost: false,
      joinedAt: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
    };

    const targetRoomName = existingRoomData ? existingRoomData.roomName : `Ruang Kelas ${code}`;
    const targetHostName = existingRoomData ? existingRoomData.hostName : 'Admin Kelas';
    const isStarted = existingRoomData ? existingRoomData.isGameStarted : false;
    const basePlayers = existingRoomData ? existingRoomData.players : [];

    const hasMe = basePlayers.some((p) => p.name === student.name);
    const updatedPlayers = hasMe
      ? basePlayers.map((p) => (p.name === student.name ? { ...p, ...joiningPlayer } : p))
      : [...basePlayers, joiningPlayer];

    const joinedRoom: MultiplayerRoom = {
      roomCode: code,
      roomName: targetRoomName,
      hostName: targetHostName,
      isGameStarted: isStarted,
      createdAt: existingRoomData?.createdAt || new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
      players: updatedPlayers,
    };

    setMultiplayerRoom(joinedRoom);
    setIsMultiplayerAdmin(false);
    setPlayMode('multiplayer');

    localStorage.setItem(`petualangan_room_${code}`, JSON.stringify(joinedRoom));

    broadcastMultiplayerEvent({
      type: 'JOIN_ROOM',
      roomCode: code,
      player: joiningPlayer,
    });

    broadcastMultiplayerEvent({
      type: 'REQUEST_SYNC',
      roomCode: code,
    });
  };

  const handleUpdateMultiplayerRoom = (updatedRoom: MultiplayerRoom) => {
    setMultiplayerRoom(updatedRoom);
    localStorage.setItem(`petualangan_room_${updatedRoom.roomCode}`, JSON.stringify(updatedRoom));
    broadcastMultiplayerEvent({
      type: 'SYNC_ROOM',
      roomCode: updatedRoom.roomCode,
      room: updatedRoom,
    });
  };

  const handleStartMultiplayerGame = () => {
    const updatedRoom: MultiplayerRoom = {
      ...multiplayerRoom,
      isGameStarted: true,
      players: multiplayerRoom.players.map((p) => ({
        ...p,
        status: 'Sedang Berpetualang 🎮' as const,
      })),
    };

    setMultiplayerRoom(updatedRoom);
    localStorage.setItem(`petualangan_room_${updatedRoom.roomCode}`, JSON.stringify(updatedRoom));

    broadcastMultiplayerEvent({
      type: 'START_GAME',
      roomCode: updatedRoom.roomCode,
    });

    broadcastMultiplayerEvent({
      type: 'SYNC_ROOM',
      roomCode: updatedRoom.roomCode,
      room: updatedRoom,
    });
  };

  // Modals state
  const [isDbModalOpen, setIsDbModalOpen] = useState(false);
  const [isTeacherAuthOpen, setIsTeacherAuthOpen] = useState(false);
  const [isStudentSetupOpen, setIsStudentSetupOpen] = useState(false);
  const [isInventoryOpen, setIsInventoryOpen] = useState(false);
  const [isLeaderboardOpen, setIsLeaderboardOpen] = useState(false);
  const [isProgressOpen, setIsProgressOpen] = useState(false);
  const [isTourOpen, setIsTourOpen] = useState(() => {
    const hasSeen = localStorage.getItem('pakguruai_tour_completed');
    return !hasSeen;
  });
  const [selectedQuizLocation, setSelectedQuizLocation] = useState<LocationLevel | null>(null);

  // Save to localStorage upon state changes
  useEffect(() => {
    localStorage.setItem('pakguruai_student_profile', JSON.stringify(student));
  }, [student]);

  useEffect(() => {
    localStorage.setItem('pakguruai_locations', JSON.stringify(locations));
  }, [locations]);

  useEffect(() => {
    localStorage.setItem('pakguruai_questions', JSON.stringify(questions));
  }, [questions]);

  // Handle Location Selection (Triggers Quiz / Level Challenge)
  const handleSelectLocation = (loc: LocationLevel) => {
    if (!loc.isUnlocked) {
      soundFx.playWrong();
      alert(`Lokasi ${loc.name} masih terkunci! Selesaikan level sebelumnya terlebih dahulu untuk naik level.`);
      return;
    }

    soundFx.playTravel();
    // Set student current location
    setStudent((prev) => ({
      ...prev,
      currentLocationId: loc.id,
    }));

    // Open Quiz Modal
    setSelectedQuizLocation(loc);
  };

  // Handle Quiz Completion
  const handleCompleteQuiz = async (
    locationId: string,
    correctCount: number,
    totalQuestions: number,
    expEarned: number,
    goldEarned: number
  ) => {
    const loc = locations.find((l) => l.id === locationId);
    const scorePct = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 100;

    // Unlock Next Location
    const currentIndex = locations.findIndex((l) => l.id === locationId);
    const nextLoc = locations[currentIndex + 1];

    setLocations((prev) =>
      prev.map((l) => {
        if (l.id === locationId) {
          return { ...l, isCompleted: true };
        }
        if (nextLoc && l.id === nextLoc.id) {
          return { ...l, isUnlocked: true };
        }
        return l;
      })
    );

    // Update Student Character Stats (Level Up!)
    setStudent((prev) => {
      const newExp = prev.currentExp + expEarned;
      let newLevel = prev.level;
      let maxExp = prev.maxExp;
      let currentExp = newExp;

      if (currentExp >= maxExp) {
        newLevel += 1;
        currentExp -= maxExp;
        maxExp = Math.round(maxExp * 1.3);
      }

      const completedLocs = prev.completedLocations.includes(locationId)
        ? prev.completedLocations
        : [...prev.completedLocations, locationId];

      return {
        ...prev,
        level: newLevel,
        currentExp,
        maxExp,
        hp: prev.maxHp,
        mp: prev.maxMp,
        energy: Math.min(prev.maxEnergy, prev.energy + 20),
        gold: prev.gold + goldEarned,
        completedLocations: completedLocs,
      };
    });

    // Record Submission to Google Sheets Database & Local Storage History
    const submissionPayload: StudentSubmission = {
      studentName: student.name,
      classGrade: student.classGrade,
      level: student.level + 1,
      locationName: loc?.name || 'Desa Ilmu',
      score: scorePct,
      correctCount,
      totalQuestions,
      timestamp: new Date().toLocaleString('id-ID'),
    };

    // Local History Save for Recharts Charts
    const localHistory = localStorage.getItem('pakguruai_progress_history');
    let historyArr: StudentSubmission[] = [];
    if (localHistory) {
      try {
        historyArr = JSON.parse(localHistory);
      } catch (e) {
        console.error(e);
      }
    }
    historyArr.unshift(submissionPayload);
    localStorage.setItem('pakguruai_progress_history', JSON.stringify(historyArr.slice(0, 50)));

    if (playMode === 'multiplayer') {
      handleSendChatMessage(`🎉 ${student.name} menyelesaikan Kuis ${loc?.name || 'Level'}! Skor: ${scorePct}% (+${expEarned} EXP, +${goldEarned} Gold)`);
    }

    await submitScoreToDatabase(dbConfig, submissionPayload);
  };

  // Add Question in Mode Guru
  const handleAddQuestion = (newQ: Question) => {
    setQuestions((prev) => [...prev, newQ]);
  };

  // Update Question
  const handleUpdateQuestion = (updatedQ: Question) => {
    setQuestions((prev) => prev.map((q) => (q.id === updatedQ.id ? updatedQ : q)));
  };

  // Delete Question
  const handleDeleteQuestion = (id: string) => {
    setQuestions((prev) => prev.filter((q) => q.id !== id));
  };

  // Add AI Generated Questions
  const handleAddGeneratedQuestions = (locationId: string, newQs: Question[]) => {
    setQuestions((prev) => [...prev, ...newQs]);
  };

  // Use Potion Action
  const handleUsePotion = () => {
    setStudent((prev) => ({
      ...prev,
      energy: Math.min(prev.maxEnergy, prev.energy + 50),
      currentExp: prev.currentExp + 50,
    }));
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-amber-500 selection:text-slate-950">
      
      {/* Header Bar */}
      <Header
        gameMode={gameMode}
        dbConfig={dbConfig}
        student={student}
        soundEnabled={soundEnabled}
        onToggleSound={() => {
          const next = !soundEnabled;
          setSoundEnabled(next);
          soundFx.enabled = next;
        }}
        onOpenDbModal={() => setIsDbModalOpen(true)}
        onOpenTeacherAuth={() => setIsTeacherAuthOpen(true)}
        onSwitchToSiswa={() => setGameMode('siswa')}
        onOpenStudentSetup={() => setIsStudentSetupOpen(true)}
        onOpenLeaderboard={() => setIsLeaderboardOpen(true)}
      />

      {/* Main View Area */}
      <main className="flex-1 p-2 sm:p-4 flex items-center justify-center">
        {gameMode === 'siswa' ? (
          <GameCanvas
            student={student}
            locations={locations}
            questions={questions}
            playMode={playMode}
            multiplayerRoom={multiplayerRoom}
            isMultiplayerAdmin={isMultiplayerAdmin}
            onChangePlayMode={(mode) => {
              setPlayMode(mode);
              if (mode === 'multiplayer') {
                setIsJoinMultiplayerModalOpen(true);
              }
            }}
            onUpdateMultiplayerRoom={(updatedRoom) => setMultiplayerRoom(updatedRoom)}
            onStartMultiplayerGame={handleStartMultiplayerGame}
            onSendChatMessage={handleSendChatMessage}
            onOpenJoinMultiplayerModal={() => setIsJoinMultiplayerModalOpen(true)}
            onToggleMultiplayerAdmin={() => setIsMultiplayerAdmin((prev) => !prev)}
            onSelectLocation={handleSelectLocation}
            onOpenInventory={() => setIsInventoryOpen(true)}
            onOpenLeaderboard={() => setIsLeaderboardOpen(true)}
            onOpenProgressModal={() => setIsProgressOpen(true)}
            onOpenStudentSetup={() => setIsStudentSetupOpen(true)}
            onOpenDbModal={() => setIsDbModalOpen(true)}
            onOpenTeacherAuth={() => setIsTeacherAuthOpen(true)}
            onOpenTour={() => setIsTourOpen(true)}
          />
        ) : (
          <GuruDashboard
            locations={locations}
            questions={questions}
            dbConfig={dbConfig}
            onAddQuestion={handleAddQuestion}
            onUpdateQuestion={handleUpdateQuestion}
            onDeleteQuestion={handleDeleteQuestion}
            onAddGeneratedQuestions={handleAddGeneratedQuestions}
            onSwitchToSiswa={() => setGameMode('siswa')}
            onOpenDbModal={() => setIsDbModalOpen(true)}
          />
        )}
      </main>

      {/* Footer with Mandatory Copyright @Copyright by. Pak GuruAI */}
      <Footer
        dbConfig={dbConfig}
        gameMode={gameMode}
        onOpenDbModal={() => setIsDbModalOpen(true)}
        onOpenTeacherAuth={() => setIsTeacherAuthOpen(true)}
      />

      {/* Modals */}
      <DatabaseModal
        isOpen={isDbModalOpen}
        onClose={() => setIsDbModalOpen(false)}
        dbConfig={dbConfig}
        onUpdateDbConfig={(cfg) => setDbConfig(cfg)}
      />

      <TeacherAuthModal
        isOpen={isTeacherAuthOpen}
        onClose={() => setIsTeacherAuthOpen(false)}
        onAuthenticated={() => {
          setIsTeacherAuthOpen(false);
          setGameMode('guru');
        }}
      />

      <StudentSetupModal
        isOpen={isStudentSetupOpen}
        student={student}
        onClose={() => setIsStudentSetupOpen(false)}
        onSaveStudent={(updated) => setStudent((prev) => ({ ...prev, ...updated }))}
      />

      <InventoryModal
        isOpen={isInventoryOpen}
        student={student}
        onClose={() => setIsInventoryOpen(false)}
        onUsePotion={handleUsePotion}
      />

      <LeaderboardModal
        isOpen={isLeaderboardOpen}
        dbConfig={dbConfig}
        onClose={() => setIsLeaderboardOpen(false)}
      />

      <StudentProgressModal
        isOpen={isProgressOpen}
        onClose={() => setIsProgressOpen(false)}
        student={student}
        dbConfig={dbConfig}
      />

      <NewUserTourModal
        isOpen={isTourOpen}
        onClose={() => setIsTourOpen(false)}
        onOpenInventory={() => setIsInventoryOpen(true)}
        onOpenProgressModal={() => setIsProgressOpen(true)}
        onOpenStudentSetup={() => setIsStudentSetupOpen(true)}
      />

      <JoinMultiplayerModal
        isOpen={isJoinMultiplayerModalOpen}
        onClose={() => setIsJoinMultiplayerModalOpen(false)}
        student={student}
        onCreateRoom={handleCreateMultiplayerRoom}
        onJoinRoom={handleJoinMultiplayerRoom}
      />

      {selectedQuizLocation && (
        <QuizModal
          isOpen={!!selectedQuizLocation}
          location={selectedQuizLocation}
          questions={questions.filter((q) => q.locationId === selectedQuizLocation.id)}
          student={student}
          onClose={() => setSelectedQuizLocation(null)}
          onCompleteQuiz={handleCompleteQuiz}
        />
      )}

    </div>
  );
}
