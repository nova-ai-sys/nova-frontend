import { useRef, useState } from 'react';
import { getDraggedChat, isChatDrag } from './dragChat';

/** Makes an element a drop target for a dragged chat. */
export function useChatDrop(onDropChat: (chatId: string) => void) {
  const [over, setOver] = useState(false);
  // Enter and leave fire for every child the pointer crosses; counting them is
  // what tells "left the target" from "moved onto one of its children".
  const depth = useRef(0);

  return {
    over,
    handlers: {
      onDragEnter: (e: React.DragEvent) => {
        if (!isChatDrag(e)) return;
        e.preventDefault();
        depth.current++;
        setOver(true);
      },
      onDragLeave: (e: React.DragEvent) => {
        if (!isChatDrag(e)) return;
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setOver(false);
      },
      onDragOver: (e: React.DragEvent) => {
        if (!isChatDrag(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
      },
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        depth.current = 0;
        setOver(false);
        const chatId = getDraggedChat(e);
        if (chatId) onDropChat(chatId);
      },
    },
  };
}
