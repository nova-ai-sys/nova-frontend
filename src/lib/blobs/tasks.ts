import type { AgentTaskState } from '@/lib/types';
import { blobAgentForSkill, isBlobAgentId, type BlobAgentId } from './agents';
import type { BlobState } from './engine';

/** How long a finished agent stays happy before it settles, in seconds. */
export const DONE_HAPPY_SECONDS = 2.5;

/**
 * What an agent's blob shows for the state of its task in a run. A finished
 * task is happy for a moment (the blob settles to idle on its own, see
 * `DONE_HAPPY_SECONDS`); a failed one is left thinking it over. Waiting,
 * cancelled and skipped tasks simply rest.
 */
export function blobStateForTask(state: AgentTaskState): BlobState {
  switch (state) {
    case 'working':
      return 'working';
    case 'completed':
      return 'happy';
    case 'failed':
      return 'thinking';
    default:
      return 'idle';
  }
}

/** The coordinator, above the agents: at work while any of them is, turning
 *  things over between waves, and happy for a moment when they are all done. */
export function blobStateForRun(working: boolean, done: boolean): BlobState {
  if (working) return 'working';
  return done ? 'happy' : 'thinking';
}

/** The blob for a task: the agent the run names, when it is one NOVA has a
 *  picture of, else whoever owns the skill's namespace. */
export function blobAgentForTask(skill: string, agent?: string | null): BlobAgentId | 'agent' {
  if (agent && isBlobAgentId(agent)) return agent;
  return blobAgentForSkill(skill);
}

/** NOVA while a reply is on its way, before its first word: at work while a
 *  tool it called is running, otherwise thinking. */
export function blobStateForReply(tools: { name: string; result?: string; done?: boolean }[]): BlobState {
  return tools.some((tool) => !tool.done && !tool.result) ? 'working' : 'thinking';
}
