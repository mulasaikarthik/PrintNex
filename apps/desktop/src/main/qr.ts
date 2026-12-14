import fs from 'node:fs';
import QRCode from 'qrcode';
import { shopUploadPath } from '@printnex/shared';
import type { ShopQr } from '../common/api';

export function shopQrUrl(webUrl: string, publicCode: string): string {
  return `${webUrl}${shopUploadPath(publicCode)}`;
}

export async function shopQr(webUrl: string, publicCode: string): Promise<ShopQr> {
  const url = shopQrUrl(webUrl, publicCode);
  const svg = await QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 2, color: { dark: '#17212D', light: '#FFFFFF' } });
  return { url, svg };
}

/** A print-ready 1200 px PNG of the QR code. */
export async function writeShopQrPng(filePath: string, url: string): Promise<void> {
  const png = await QRCode.toBuffer(url, { type: 'png', errorCorrectionLevel: 'M', margin: 4, width: 1200 });
  fs.writeFileSync(filePath, png);
}
