import { describe, expect, it } from 'vitest';
import { FIT_MARGIN_MM, chooseOrientation, placePage, pointsToMm, renderPixels, sheetSize, toGrayscale } from './layout';

const A4_PT = pointsToMm(595.276, 841.89);

describe('layout', () => {
  it('converts A4 points to millimetres', () => {
    expect(A4_PT.widthMm).toBeCloseTo(210, 1);
    expect(A4_PT.heightMm).toBeCloseTo(297, 1);
  });

  it('chooses orientation from the first page when auto', () => {
    expect(chooseOrientation('auto', { widthMm: 297, heightMm: 210 })).toBe('landscape');
    expect(chooseOrientation('auto', A4_PT)).toBe('portrait');
    expect(chooseOrientation('portrait', { widthMm: 297, heightMm: 210 })).toBe('portrait');
  });

  it('prints an A4 page at exactly 100% in actual size', () => {
    const placed = placePage(A4_PT, sheetSize('portrait'), 'actual');
    expect(placed.scale).toBe(1);
    expect(placed.marginMm).toBe(0);
  });

  it('fits inside the safety margin while keeping aspect ratio', () => {
    const page = { widthMm: 297, heightMm: 210 };
    const placed = placePage(page, sheetSize('portrait'), 'fit');
    expect(placed.widthMm).toBeCloseTo(210 - 2 * FIT_MARGIN_MM, 5);
    expect(placed.widthMm / placed.heightMm).toBeCloseTo(297 / 210, 5);
  });

  it('shrinks oversized pages in actual size but never enlarges small ones', () => {
    expect(placePage({ widthMm: 420, heightMm: 594 }, sheetSize('portrait'), 'actual').scale).toBeCloseTo(0.5, 2);
    expect(placePage({ widthMm: 100, heightMm: 100 }, sheetSize('portrait'), 'actual').scale).toBe(1);
  });

  it('renders A4 at 300 DPI and caps huge pages', () => {
    expect(renderPixels({ widthMm: 210, heightMm: 297 }, 300)).toEqual({ width: 2480, height: 3508 });
    const capped = renderPixels({ widthMm: 1000, heightMm: 1000 }, 300, 1_000_000);
    expect(capped.width * capped.height).toBeLessThanOrEqual(1_000_000);
  });

  it('converts pixels to grayscale', () => {
    const px = new Uint8ClampedArray([255, 0, 0, 255, 10, 200, 30, 128]);
    toGrayscale(px);
    expect(px[0]).toBe(px[1]);
    expect(px[1]).toBe(px[2]);
    expect(px[3]).toBe(255);
    expect(px[4]).toBe(px[6]);
    expect(px[7]).toBe(128);
  });
});
