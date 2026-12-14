import { describe, expect, it } from 'vitest';
import { routeTransitionKey, shouldFadeRoute } from '../routeTransition';

describe('routeTransitionKey', () => {
  it('gives each chat its own key, and the empty chat one of its own', () => {
    expect(routeTransitionKey('/new-chat')).toBe('chat:new');
    expect(routeTransitionKey('/chat/abc')).toBe('chat:abc');
    expect(routeTransitionKey('/chat/abc/')).toBe('chat:abc');
    expect(routeTransitionKey('/chat')).toBe('chat:new');
  });

  it('tells the projects list from a project', () => {
    expect(routeTransitionKey('/projects')).toBe('projects');
    expect(routeTransitionKey('/projects/p1')).toBe('projects/p1');
  });

  it('treats the settings tabs as one screen', () => {
    expect(routeTransitionKey('/settings')).toBe('settings');
    expect(routeTransitionKey('/settings/models')).toBe('settings');
  });

  it('ignores query strings and hashes', () => {
    expect(routeTransitionKey('/routines?task=1')).toBe('routines');
    expect(routeTransitionKey('/new-chat?project=x#top')).toBe('chat:new');
  });
});

describe('shouldFadeRoute', () => {
  it('fades between sections and between chats', () => {
    expect(shouldFadeRoute('/brain', '/inbox', 'PUSH')).toBe(true);
    expect(shouldFadeRoute('/chat/a', '/chat/b', 'PUSH')).toBe(true);
    expect(shouldFadeRoute('/chat/a', '/new-chat', 'PUSH')).toBe(true);
    expect(shouldFadeRoute('/projects', '/projects/p1', 'PUSH')).toBe(true);
    expect(shouldFadeRoute('/inbox', '/brain', 'POP')).toBe(true);
  });

  it('does not fade a new chat getting its address after the first message', () => {
    expect(shouldFadeRoute('/new-chat', '/chat/abc', 'REPLACE')).toBe(false);
  });

  it('does not fade redirects or moves within one screen', () => {
    expect(shouldFadeRoute('/', '/new-chat', 'REPLACE')).toBe(false);
    expect(shouldFadeRoute('/routines', '/routines', 'PUSH')).toBe(false);
    expect(shouldFadeRoute('/settings', '/settings/models', 'PUSH')).toBe(false);
    expect(shouldFadeRoute('/new-chat', '/new-chat', 'PUSH')).toBe(false);
  });

  it('does not fade into or out of the docs, which sit outside the shell', () => {
    expect(shouldFadeRoute('/brain', '/docs/setup', 'PUSH')).toBe(false);
    expect(shouldFadeRoute('/docs/setup', '/new-chat', 'PUSH')).toBe(false);
  });
});

describe('the root is the new chat', () => {
  it('shares the new chat key with the old address', () => {
    expect(routeTransitionKey('/')).toBe('chat:new');
    expect(routeTransitionKey('/?project=x')).toBe('chat:new');
    expect(shouldFadeRoute('/', '/chat/abc', 'REPLACE')).toBe(false);
    expect(shouldFadeRoute('/chat/a', '/', 'PUSH')).toBe(true);
  });
});
