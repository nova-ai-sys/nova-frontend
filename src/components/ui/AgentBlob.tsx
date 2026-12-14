import { useEffect, useRef } from 'react';
import { resolveBlobAgent } from '@/lib/blobs/agents';
import type { BlobState } from '@/lib/blobs/engine';
import { BlobRunner } from '@/lib/blobs/runtime';
import { cn } from '@/lib/utils';

interface AgentBlobProps {
  /** An agent id (`research`, `mail`…, or `nova`); any other id gets the
   *  neutral stand-in. */
  agent: string;
  state?: BlobState;
  /** Width and height, in CSS pixels. */
  size?: number;
  /** Seconds "happy" lasts before the blob settles to idle; without it, happy
   *  lasts as long as the prop says so. */
  happyFor?: number;
  className?: string;
}

/**
 * An agent's animated body. Decorative: the canvas is hidden from assistive
 * technology, and whatever surrounds it must name the agent.
 */
export function AgentBlob({ agent, state = 'idle', size = 64, happyFor, className }: AgentBlobProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const runnerRef = useRef<BlobRunner | null>(null);
  const latest = useRef({ state, happyFor });

  // First, so a runner created below in the same commit starts from the
  // newest state.
  useEffect(() => {
    latest.current = { state, happyFor };
    runnerRef.current?.setState(state, happyFor);
  }, [state, happyFor]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const runner = new BlobRunner(canvas, resolveBlobAgent(agent), latest.current.state, latest.current.happyFor);
    runnerRef.current = runner;
    runner.start();
    return () => {
      runner.stop();
      runnerRef.current = null;
    };
  }, [agent]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-blob={agent}
      data-blob-state={state}
      width={size}
      height={size}
      className={cn('block shrink-0', className)}
      style={{ width: size, height: size }}
    />
  );
}
