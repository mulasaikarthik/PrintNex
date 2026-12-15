import { z } from 'zod';

export const INDIAN_STATES = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir',
  'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya',
  'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura',
  'Uttar Pradesh', 'Uttarakhand', 'West Bengal'
] as const;

// Same limits as the CHECK constraints on public.shops.
export const shopDetailsSchema = z
  .object({
    name: z.string().trim().min(2, 'Enter the shop name.').max(80),
    phone: z.string().trim().regex(/^[0-9+ -]{8,16}$/, 'Enter a phone number, e.g. +91 98765 43210.'),
    addressLine: z.string().trim().max(200),
    city: z.string().trim().min(2, 'Enter the city.').max(60),
    state: z.enum(INDIAN_STATES, { message: 'Choose a state.' }),
    pincode: z.string().trim().regex(/^[1-9][0-9]{5}$/, 'Enter a 6-digit PIN code.')
  })
  .strict();
export type ShopDetails = z.infer<typeof shopDetailsSchema>;

/** Price per printed page in paise (₹0 to ₹1000). */
export const pagePricePaiseSchema = z.number().int().min(0).max(100000);

export const onboardingSchema = z
  .object({
    shop: shopDetailsSchema,
    bwPricePaise: pagePricePaiseSchema,
    colorPricePaise: pagePricePaiseSchema
  })
  .strict();
export type OnboardingInput = z.infer<typeof onboardingSchema>;

export const DEFAULT_BW_PRICE_PAISE = 200;
export const DEFAULT_COLOR_PRICE_PAISE = 1000;

/** Path of a shop's public QR page on the website. */
export function shopUploadPath(publicCode: string): string {
  return `/s/${encodeURIComponent(publicCode)}`;
}
export const publicCodeSchema = z.string().regex(/^[a-z0-9]{8,32}$/);
