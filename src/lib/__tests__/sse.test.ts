import { describe, expect, it, vi } from 'vitest';
import { readSse, sendMessageStream } from '../api';

/** A Response whose body arrives in exactly these chunks. */
function streamOf(chunks: string[], init?: ResponseInit): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Response(body, init);
}

async function collect(chunks: string[]): Promise<unknown[]> {
  const seen: unknown[] = [];
  await readSse(streamOf(chunks), (d) => seen.push(d));
  return seen;
}

describe('readSse', () => {
  it('joins an event split across chunks', async () => {
    expect(await collect(['data: {"a":', '1}\n\n'])).toEqual([{ a: 1 }]);
  });

  it('splits several events in one chunk', async () => {
    expect(await collect(['data: {"a":1}\n\ndata: {"a":2}\n\n'])).toEqual([{ a: 1 }, { a: 2 }]);
  });

  it('ignores lines that are not data', async () => {
    expect(await collect([': keep-alive\nevent: x\ndata: {"a":1}\n'])).toEqual([{ a: 1 }]);
  });

  it('skips malformed JSON and keeps reading', async () => {
    expect(await collect(['data: {oops\ndata: {"a":2}\n'])).toEqual([{ a: 2 }]);
  });

  it('delivers a last event without a trailing newline', async () => {
    expect(await collect(['data: {"a":1}\ndata: {"a":2}'])).toEqual([{ a: 1 }, { a: 2 }]);
  });

  it('decodes multi-byte characters split across chunks', async () => {
    const bytes = new TextEncoder().encode('data: {"t":"canción"}\n');
    const cut = bytes.indexOf(0xc3) + 1; // inside the two-byte "ó"
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(bytes.slice(0, cut));
        c.enqueue(bytes.slice(cut));
        c.close();
      },
    });
    const seen: unknown[] = [];
    await readSse(new Response(body), (d) => seen.push(d));
    expect(seen).toEqual([{ t: 'canción' }]);
  });
});

describe('sendMessageStream', () => {
  const callbacks = () => ({
    onToken: vi.fn(),
    onToolStart: vi.fn(),
    onToolEnd: vi.fn(),
    onDone: vi.fn(),
    onError: vi.fn(),
    onStatus: vi.fn(),
  });

  it('routes each event type to its callback', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => streamOf([
      'data: {"type":"status","message":"Processing"}\n',
      'data: {"type":"tool_start","name":"calculator","task_id":"T1"}\n',
      'data: {"type":"tool_end","name":"calculator","result":"4","task_id":"T1"}\n',
      'data: {"type":"token","content":"Hi"}\n',
      'data: {"type":"done","response":"Hi","tools_used":[],"token_usage":null,"total_tokens":3,"iteration_count":1,"elapsed_seconds":0.5}\n',
    ])));
    const cb = callbacks();
    await sendMessageStream('s1', 'hello', cb);

    expect(cb.onStatus).toHaveBeenCalledWith('Processing');
    expect(cb.onToolStart).toHaveBeenCalledWith('calculator', 'T1');
    expect(cb.onToolEnd).toHaveBeenCalledWith({ name: 'calculator', result: '4' }, 'T1');
    expect(cb.onToken).toHaveBeenCalledWith('Hi');
    expect(cb.onDone).toHaveBeenCalledOnce();
    expect(cb.onError).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('reports a failed request with its status and body', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('busy', { status: 503 })));
    const cb = callbacks();
    await sendMessageStream('s1', 'hello', cb);
    expect(cb.onError).toHaveBeenCalledWith('API error 503: busy');
    vi.unstubAllGlobals();
  });

  it('reports the sentence of a JSON error, not its envelope', async () => {
    const body = JSON.stringify({ detail: 'NOVA is still answering in this chat.' });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status: 409 })));
    const cb = callbacks();
    await sendMessageStream('s1', 'hello', cb);
    expect(cb.onError).toHaveBeenCalledWith('NOVA is still answering in this chat.');
    vi.unstubAllGlobals();
  });

  it('says which message an edit replaces', async () => {
    const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response('', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await sendMessageStream('s1', 'again', callbacks(), undefined, { editFrom: 0 });
    await sendMessageStream('s1', 'more', callbacks());
    const bodies = fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init.body)));
    expect(bodies[0].edit_from).toBe(0);
    expect('edit_from' in bodies[1]).toBe(false);
    vi.unstubAllGlobals();
  });
});
