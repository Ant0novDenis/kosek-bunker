/** Хранилище с проверкой значения: битое или чужое значение → значение по умолчанию, без исключений. */
export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface Setting<T> {
  get(): T
  set(value: T): void
}

export function createSetting<T>(
  storage: StorageLike,
  key: string,
  fallback: T,
  validate: (v: unknown) => v is T,
): Setting<T> {
  let memory: { value: T } | undefined
  return {
    get() {
      if (memory) return memory.value
      try {
        const raw = storage.getItem(key)
        if (raw === null) return fallback
        const parsed: unknown = JSON.parse(raw)
        return validate(parsed) ? parsed : fallback
      } catch {
        return fallback
      }
    },
    set(value) {
      memory = { value }
      try {
        storage.setItem(key, JSON.stringify(value))
        memory = undefined
      } catch {
        // Хранилище недоступно — держим значение в памяти до перезапуска.
      }
    },
  }
}
