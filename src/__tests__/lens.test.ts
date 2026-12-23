import { lensAt } from '@/lib/lens';

it('rests exactly on a stop', () => {
  expect(lensAt(0, 80)).toEqual({ left: 0, width: 80 });
  expect(lensAt(3, 80)).toEqual({ left: 240, width: 80 });
});

it('stretches between two stops, around the point it has reached', () => {
  const mid = lensAt(1.5, 80);
  expect(mid.width).toBeGreaterThan(80);
  expect(mid.left + mid.width / 2).toBeCloseTo(1.5 * 80 + 40);
});

it('is still a lens when a spring overshoots the first stop', () => {
  expect(lensAt(-0.05, 80).width).toBeGreaterThanOrEqual(80);
});
