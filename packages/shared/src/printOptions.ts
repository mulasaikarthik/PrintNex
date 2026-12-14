import { z } from 'zod';
import { MAX_COPIES } from './constants';

export const orientationSchema = z.enum(['auto', 'portrait', 'landscape']);
export const colorModeSchema = z.enum(['color', 'grayscale']);
export const duplexSchema = z.enum(['simplex', 'longEdge', 'shortEdge']);
export const scalingSchema = z.enum(['fit', 'actual']);

export const printOptionsSchema = z
  .object({
    copies: z.number().int().min(1).max(MAX_COPIES),
    /** '' means all pages. Validated against the page count separately. */
    pageRange: z.string().max(200),
    paperSize: z.literal('A4'),
    orientation: orientationSchema,
    colorMode: colorModeSchema,
    duplex: duplexSchema,
    /** fit: scale to the printer's printable area. actual: 100% on A4 with no margins. */
    scaling: scalingSchema
  })
  .strict();

export type PrintOptions = z.infer<typeof printOptionsSchema>;
export type Orientation = z.infer<typeof orientationSchema>;
export type ColorMode = z.infer<typeof colorModeSchema>;
export type DuplexMode = z.infer<typeof duplexSchema>;

export const DEFAULT_PRINT_OPTIONS: PrintOptions = {
  copies: 1,
  pageRange: '',
  paperSize: 'A4',
  orientation: 'auto',
  colorMode: 'color',
  duplex: 'simplex',
  scaling: 'fit'
};

/** Windows printer names are at most 220 characters; reject control characters. */
export const printerNameSchema = z
  .string()
  .min(1)
  .max(256)
  .refine((s) => !/[\u0000-\u001f]/.test(s), 'Printer name has invalid characters.');

export const fileIdSchema = z.string().regex(/^[a-f0-9]{32}$/, 'Invalid file id.');
export const attemptIdSchema = z.string().regex(/^[a-f0-9]{32}$/, 'Invalid attempt id.');

export const printDocumentRequestSchema = z
  .object({
    fileId: fileIdSchema,
    printerName: printerNameSchema,
    options: printOptionsSchema,
    /** Set only after the operator explicitly agreed to print a file again. */
    confirmReprint: z.boolean().optional()
  })
  .strict();
export type PrintDocumentRequest = z.infer<typeof printDocumentRequestSchema>;

export const testPrintRequestSchema = z
  .object({
    printerName: printerNameSchema,
    colorMode: colorModeSchema
  })
  .strict();
export type TestPrintRequest = z.infer<typeof testPrintRequestSchema>;

export const markAttemptRequestSchema = z
  .object({
    attemptId: attemptIdSchema,
    outcome: z.enum(['confirmed_printed', 'confirmed_not_printed'])
  })
  .strict();
export type MarkAttemptRequest = z.infer<typeof markAttemptRequestSchema>;

/** A local file path handed over from drag and drop. */
export const localPathSchema = z.string().min(1).max(32767);
