import { z } from 'zod'

/** Отчёт об ошибке на клиенте (окно Electron или браузер игрока), уходит в лог хоста. */
export const ClientErrorReportSchema = z.object({
  kind: z.enum(['error', 'unhandledrejection', 'react', 'manual']),
  message: z.string().max(4000),
  err: z
    .object({
      name: z.string().max(200),
      message: z.string().max(4000),
      stack: z.string().max(20000).optional(),
    })
    .passthrough()
    .optional(),
  source: z.string().max(2000).optional(),
  componentStack: z.string().max(20000).optional(),
  url: z.string().max(2000).optional(),
  userAgent: z.string().max(500).optional(),
})
export type ClientErrorReport = z.infer<typeof ClientErrorReportSchema>
