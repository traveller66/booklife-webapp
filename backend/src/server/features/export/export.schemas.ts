import { z } from 'zod';

/**
 * The one input the export feature accepts: which export, and for one story
 * or one character, which one. Strict, so an unknown key is refused rather
 * than ignored, and a target that names nothing takes no id at all.
 */

/** What can be exported: one story, every story, one character, everyone, or the whole workshop. */
export const EXPORT_TARGETS = ['story', 'stories', 'character', 'characters', 'everything'] as const;
export type ExportTarget = (typeof EXPORT_TARGETS)[number];

/** True for a target that names one thing and so needs its id. */
export function namesOne(target: ExportTarget): boolean {
  return target === 'story' || target === 'character';
}

/** GET /api/export query string. */
export const ExportQuerySchema = z
  .strictObject({
    target: z.enum(EXPORT_TARGETS),
    id: z.uuid().optional(),
  })
  .superRefine((query, context) => {
    if (namesOne(query.target) && query.id === undefined) {
      context.addIssue({ code: 'custom', path: ['id'], message: 'Say which one to export.' });
    }
    if (!namesOne(query.target) && query.id !== undefined) {
      context.addIssue({
        code: 'custom',
        path: ['id'],
        message: 'That export is of everything, so it takes no id.',
      });
    }
  });

export type ExportQuery = z.infer<typeof ExportQuerySchema>;
