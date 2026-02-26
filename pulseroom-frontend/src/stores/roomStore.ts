import { create } from 'zustand';

interface Participant {
  userId: string;
}

interface ChatMessage {
  userId: string;
  text: string;
  timestamp: string;
}

interface RoomState {
  roomId: string | null;
  videoId: string | null;
  hostId: string | null;
  isPlaying: boolean;
  currentTime: number;
  version: number;
  participants: string[];
  messages: ChatMessage[];
  isDriftCorrecting: boolean;

  setRoomState: (state: Partial<RoomState>) => void;
  addMessage: (msg: ChatMessage) => void;
  addParticipant: (userId: string) => void;
  removeParticipant: (userId: string) => void;
  setDriftCorrecting: (val: boolean) => void;
  reset: () => void;
}

const initialState = {
  roomId: null,
  videoId: null,
  hostId: null,
  isPlaying: false,
  currentTime: 0,
  version: 0,
  participants: [],
  messages: [],
  isDriftCorrecting: false,
};

export const useRoomStore = create<RoomState>((set) => ({
  ...initialState,

  setRoomState: (state) =>
    set((prev) => {
      // Strip undefined values so partial updates don't wipe existing state
      const updates = Object.fromEntries(
        Object.entries(state).filter(([, v]) => v !== undefined)
      );
      return { ...prev, ...updates };
    }),

  addMessage: (msg) =>
    set((prev) => ({
      messages: [...prev.messages.slice(-199), msg], // keep last 200
    })),

  addParticipant: (userId) =>
    set((prev) => ({
      participants: prev.participants.includes(userId)
        ? prev.participants
        : [...prev.participants, userId],
    })),

  removeParticipant: (userId) =>
    set((prev) => ({
      participants: prev.participants.filter((id) => id !== userId),
    })),

  setDriftCorrecting: (isDriftCorrecting) => set({ isDriftCorrecting }),

  reset: () => set(initialState),
}));
