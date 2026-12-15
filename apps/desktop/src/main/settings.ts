import { z } from 'zod';
import { readJsonFile, writeJsonFile } from './jsonFile';

export const appSettingsSchema = z
  .object({
    theme: z.enum(['system', 'light', 'dark']),
    /** Closing the window keeps PrintNex running in the notification area. */
    closeToTray: z.boolean(),
    /** Start with Windows (minimised to the tray). */
    launchAtStartup: z.boolean()
  })
  .strict();
export type AppSettings = z.infer<typeof appSettingsSchema>;

export const DEFAULT_SETTINGS: AppSettings = { theme: 'system', closeToTray: true, launchAtStartup: false };

export class SettingsStore {
  private value: AppSettings;

  constructor(private readonly filePath: string) {
    const parsed = appSettingsSchema.safeParse(readJsonFile(filePath, DEFAULT_SETTINGS));
    this.value = parsed.success ? parsed.data : DEFAULT_SETTINGS;
  }

  get(): AppSettings {
    return { ...this.value };
  }

  update(patch: Partial<AppSettings>): AppSettings {
    this.value = appSettingsSchema.parse({ ...this.value, ...patch });
    writeJsonFile(this.filePath, this.value);
    return this.get();
  }
}
