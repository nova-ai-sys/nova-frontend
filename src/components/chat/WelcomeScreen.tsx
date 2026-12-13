export function WelcomeScreen() {
  return (
    <div className="flex flex-col items-center gap-4 px-4">
      <h1 className="text-2xl font-bold tracking-tight text-fg">
        {'> '}
        <span className="text-accent-text">NOVA</span>
        <span className="animate-pulse text-accent-text">_</span>
      </h1>
      <p className="text-xs text-fg-subtle">
        Neural Orchestration &amp; Virtual Agent
      </p>
    </div>
  );
}
