/** Business constants shared by the web app and the desktop app. */
export const TRIAL_DAYS = 14;
export const MONTHLY_PRICE_INR = 250;

/** Largest file the desktop app will accept for printing (bytes). */
export const MAX_FILE_BYTES = 100 * 1024 * 1024;
/** Largest number of pages one print job may render. */
export const MAX_PAGES_PER_JOB = 300;
export const MAX_COPIES = 99;

/** A4 in millimetres and in CSS pixels (96 per inch). */
export const A4_MM = { width: 210, height: 297 } as const;

/** Target raster resolution for printed pages. */
export const PRINT_RENDER_DPI = 300;
