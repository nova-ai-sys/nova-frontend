import { Wrench, Globe, Code, BookOpen, Calculator, Clock, FolderOpen, FileText, Hash } from 'lucide-react';
import type { ElementType } from 'react';

interface ToolBadgeProps {
  name: string;
  result?: string;
}

interface ToolStyle {
  color: string;
  icon: ElementType;
}

const TOOL_STYLES: Record<string, ToolStyle> = {
  // New capability tools
  web_search:               { color: 'bg-info-soft text-info-text ring-1 ring-info-line', icon: Globe },
  execute_python:           { color: 'bg-accent-soft text-accent-text ring-1 ring-accent-line', icon: Code },
  rag_search:               { color: 'bg-violet-soft text-violet-text ring-1 ring-violet-line', icon: BookOpen },
  // Original tools
  calculator:               { color: 'bg-warning-soft text-warning-text ring-1 ring-warning-line', icon: Calculator },
  get_current_datetime:     { color: 'bg-accent-soft text-accent-text', icon: Clock },
  convert_timezone:         { color: 'bg-accent-soft text-accent-text', icon: Clock },
  list_directory:           { color: 'bg-accent-soft text-accent-text', icon: FolderOpen },
  read_csv:                 { color: 'bg-accent-soft text-accent-text', icon: FileText },
  read_excel:               { color: 'bg-accent-soft text-accent-text', icon: FileText },
  read_text_file:           { color: 'bg-accent-soft text-accent-text', icon: FileText },
  count_conversation_tokens:{ color: 'bg-accent-soft text-accent-text', icon: Hash },
};

const DEFAULT_STYLE: ToolStyle = { color: 'bg-muted text-fg-muted', icon: Wrench };

export function ToolBadge({ name }: ToolBadgeProps) {
  const style = TOOL_STYLES[name] ?? DEFAULT_STYLE;
  const Icon = style.icon;
  const displayName = name.replace(/_/g, ' ');

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium ${style.color}`}
    >
      <Icon className="h-3 w-3" />
      {displayName}
    </span>
  );
}
