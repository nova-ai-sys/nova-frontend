/**
 * A stand-in for React's hooks, so a component's logic can be driven in plain
 * Node: the project has no DOM test environment. A test calls the component
 * as a function through `render`, reads the element tree it returns, calls a
 * handler found in it and renders again — state, refs and effects persist
 * between renders the way they would on screen.
 *
 * Only the component under test may use hooks: anything it renders is left as
 * an element and never called.
 */

import type { ReactElement, ReactNode } from 'react';

interface Slot {
  value?: unknown;
  deps?: readonly unknown[];
  cleanup?: void | (() => void);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyElement = ReactElement<Record<string, any>>;

const store = { slots: [] as Slot[], cursor: 0, pending: [] as (() => void)[] };

function slot(): { slot: Slot; fresh: boolean } {
  const index = store.cursor++;
  const fresh = !(index in store.slots);
  if (fresh) store.slots[index] = {};
  return { slot: store.slots[index], fresh };
}

const changed = (a?: readonly unknown[], b?: readonly unknown[]) =>
  !a || !b || a.length !== b.length || a.some((v, i) => !Object.is(v, b[i]));

const hooks = {
  useState<T>(initial: T | (() => T)) {
    const { slot: s, fresh } = slot();
    if (fresh) s.value = typeof initial === 'function' ? (initial as () => T)() : initial;
    const set = (next: T | ((prev: T) => T)) => {
      s.value = typeof next === 'function' ? (next as (prev: T) => T)(s.value as T) : next;
    };
    return [s.value as T, set] as const;
  },
  useRef<T>(initial: T) {
    const { slot: s, fresh } = slot();
    if (fresh) s.value = { current: initial };
    return s.value as { current: T };
  },
  useCallback<T>(fn: T) {
    slot();
    return fn;
  },
  useEffect(effect: () => void | (() => void), deps?: readonly unknown[]) {
    const { slot: s, fresh } = slot();
    if (!fresh && !changed(s.deps, deps)) return;
    s.deps = deps;
    store.pending.push(() => {
      s.cleanup?.();
      s.cleanup = effect();
    });
  },
};

/** For `vi.mock('react', …)`: the real module with the hooks above swapped in. */
export function mockReact<T extends object>(actual: T): T {
  return { ...actual, ...hooks };
}

/** Forget everything: call before each test. */
export function resetHooks(): void {
  store.slots = [];
  store.cursor = 0;
  store.pending = [];
}

/** Call the component, then run the effects it scheduled. */
export function render(component: () => ReactNode): AnyElement {
  store.cursor = 0;
  const tree = component();
  for (const run of store.pending.splice(0)) run();
  return tree as AnyElement;
}

/** Let promises started by a handler or an effect settle. */
export async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

const isElement = (node: unknown): node is AnyElement =>
  typeof node === 'object' && node !== null && 'props' in node && 'type' in node;

/** Every element in a tree (children and element-valued props) that matches. */
export function findAll(node: unknown, match: (element: AnyElement) => boolean): AnyElement[] {
  if (Array.isArray(node)) return node.flatMap((child) => findAll(child, match));
  if (!isElement(node)) return [];
  const nested = Object.values(node.props ?? {}).flatMap((value) => findAll(value, match));
  return match(node) ? [node, ...nested] : nested;
}

export function find(node: unknown, match: (element: AnyElement) => boolean): AnyElement {
  const [first] = findAll(node, match);
  if (!first) throw new Error('No element matched');
  return first;
}

/** The name of the component (or tag) an element is made from. */
export function typeName(element: AnyElement): string {
  const type = element.type as unknown;
  if (typeof type === 'string') return type;
  const named = type as { displayName?: string; name?: string };
  return named.displayName ?? named.name ?? '';
}

/** Match by component or tag name. */
export const named = (name: string) => (element: AnyElement) => typeName(element) === name;

/** All the plain text in a tree. */
export function textOf(node: unknown): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join(' ');
  if (!isElement(node)) return '';
  return textOf(node.props.children);
}
