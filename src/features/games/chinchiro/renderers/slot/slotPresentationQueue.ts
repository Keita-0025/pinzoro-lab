export function dismissCutinById<T extends { readonly id: number }>(
  queue: readonly T[],
  cutinId: number,
): readonly T[] {
  if (queue[0]?.id !== cutinId) {
    return queue;
  }
  return queue.slice(1);
}
