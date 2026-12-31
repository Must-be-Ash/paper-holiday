// The scene kit the host injects (scene-loop). Only what we use.
interface SceneKit {
  standalone?: boolean;
  view<T = unknown>(name: string, fn: (value: T, replay: boolean) => void): void;
  family<T = unknown>(name: string, fn: (key: string, value: T | null, replay: boolean) => void): void;
  send<R = unknown>(event: string, args?: unknown, options?: { latest?: string }): Promise<R>;
  onTurn(fn: (turn: { active: boolean; queued: number }, replay: boolean) => void): void;
  onTask(fn: (tasks: { id: string; label: string; status: string; progress?: string; error?: string }[]) => void): void;
  onAnswer(fn: (text: string) => void): void;
  onCue(name: string, fn: (data: unknown) => void): void;
  handle(name: string, fn: (data: unknown) => unknown): void;
  cancelTask(id: string): void;
}
declare const kit: SceneKit;
