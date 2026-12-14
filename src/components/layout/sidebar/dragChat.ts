/** Dragging a chat onto a project (or out of one) in the sidebar. */

const DRAG_MIME = 'application/x-nova-chat-id';

export function setDraggedChat(e: React.DragEvent, chatId: string) {
  e.dataTransfer.setData(DRAG_MIME, chatId);
  e.dataTransfer.effectAllowed = 'move';
}

export function getDraggedChat(e: React.DragEvent): string | null {
  return e.dataTransfer.getData(DRAG_MIME) || null;
}

export function isChatDrag(e: React.DragEvent): boolean {
  return e.dataTransfer.types.includes(DRAG_MIME);
}
