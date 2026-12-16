import React, { useEffect, useState } from 'react';
import { Send, X } from 'lucide-react';
import { usePlatform } from '../context/PlatformContext';
import type { ChatMessage } from '../types/domain';

export const ChatModerationModal: React.FC<{
  bookingId: string;
  senderRole: 'CUSTOMER' | 'PARTNER';
  messages: ChatMessage[];
  onSend: (bookingId: string, senderRole: 'CUSTOMER' | 'PARTNER', body: string) => void;
  onClose: () => void;
}> = ({ bookingId, senderRole, messages, onSend, onClose }) => {
  const { fetchChatMessages } = usePlatform();
  const [text, setText] = useState<string>('');
  const thread = messages.filter((m) => m.booking_id === bookingId);

  useEffect(() => {
    void fetchChatMessages(bookingId);
  }, [bookingId, fetchChatMessages]);

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-3">
      <div className="w-full max-w-md rounded-[28px] bg-[#14101B] border border-pink-200/20 p-4 space-y-3 shadow-2xl">
        <div className="flex items-center justify-between">
          <span className="text-xs font-extrabold text-[#FFB3D1]">
            Moderated Public-Venue Chat • {bookingId}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close chat"
            className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-[#F8FAFC]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="h-56 overflow-y-auto space-y-2 rounded-2xl bg-[#09070D]/80 p-3">
          {thread.length === 0 ? (
            <p className="text-xs text-[#B8AEBF]">
              Public-venue coordination active. Off-platform contacts and private venues are blocked automatically.
            </p>
          ) : (
            thread.map((m) => (
              <div
                key={m.id}
                className={`rounded-2xl px-3 py-2 text-xs ${
                  m.blocked_by_filter
                    ? 'bg-red-500/20 border border-red-400/30 text-red-200'
                    : m.sender_role === 'SYSTEM'
                    ? 'bg-white/[0.05] text-[#B8AEBF]'
                    : 'bg-pink-400/15 border border-pink-200/20 text-[#F8FAFC]'
                }`}
              >
                <p className="text-[10px] font-mono opacity-75">
                  {m.sender_role} • {m.created_at}
                </p>
                <p className="mt-0.5">{m.body}</p>
              </div>
            ))
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) return;
            onSend(bookingId, senderRole, text);
            setText('');
          }}
          className="flex gap-2"
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Coordinate public venue meetup..."
            className="flex-1 h-11 px-4 rounded-full bg-[#09070D] border border-pink-200/20 text-xs text-[#F8FAFC] focus:outline-none focus:border-[#FF7EB6]"
          />
          <button
            type="submit"
            aria-label="Send message"
            className="w-11 h-11 rounded-full bg-gradient-to-r from-[#FF7EB6] to-[#FFB3D1] text-[#09070D] flex items-center justify-center shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
