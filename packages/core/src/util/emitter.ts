/** Minimal typed event emitter. */
export class Emitter<Events extends { [K in keyof Events]: unknown }> {
  private handlers: { [K in keyof Events]?: Array<(payload: Events[K]) => void> } = {};

  on<K extends keyof Events>(event: K, handler: (payload: Events[K]) => void): () => void {
    const list = (this.handlers[event] ??= []);
    list.push(handler);
    return () => this.off(event, handler);
  }

  off<K extends keyof Events>(event: K, handler: (payload: Events[K]) => void): void {
    const list = this.handlers[event];
    if (!list) return;
    const i = list.indexOf(handler);
    if (i >= 0) list.splice(i, 1);
  }

  emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    const list = this.handlers[event];
    if (!list || list.length === 0) return;
    for (const h of list.slice()) h(payload);
  }

  hasListeners<K extends keyof Events>(event: K): boolean {
    return (this.handlers[event]?.length ?? 0) > 0;
  }

  clear(): void {
    this.handlers = {};
  }
}
