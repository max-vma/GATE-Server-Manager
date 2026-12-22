import { z } from 'zod'

const argumentText = z
  .string()
  .max(128)
  .refine(
    (s) => !s.includes('"') && !Array.from(s).some((c) => c.charCodeAt(0) < 32),
    'Quotes and control characters are not allowed',
  )

export const worldId = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[\p{L}\p{N}_ -]+$/u)
  .refine(
    (s) => !s.endsWith(' ') && !/^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(s),
    'Invalid Windows name',
  )

export const serverConfigSchema = z
  .object({
    name: argumentText.min(1).default('GATE Research Facility'),
    password: argumentText.default(''),
    maxPlayers: z.number().int().min(1).max(24).default(6),
    port: z.number().int().min(1024).max(65535).default(7777),
    queryPort: z.number().int().min(1024).max(65535).default(27015),
    world: worldId.default('Cascade'),
    lanOnly: z.boolean().default(false),
  })
  .strict()
  .refine((c) => c.port !== c.queryPort, {
    message: 'Ports must be different',
    path: ['queryPort'],
  })

export type ServerConfig = z.infer<typeof serverConfigSchema>
export const defaultServerConfig: ServerConfig = serverConfigSchema.parse({})
