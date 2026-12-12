import { useEffect, useState } from 'react'

/** Текущее время, обновляется каждые `ms` (для таймеров). */
export function useNow(ms = 250): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const h = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(h)
  }, [ms])
  return now
}
