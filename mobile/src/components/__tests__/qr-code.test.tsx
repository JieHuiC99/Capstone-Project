// FR-LIVE-01: the room's QR code is a valid QR symbol for "LOTL-LIVE:<code>".
import { qrMatrix } from "../qr-code";

test("FR_LIVE_01 QR matrix is a square QR symbol with the three finder patterns", () => {
  const m = qrMatrix("LOTL-LIVE:AB2CD3");
  const n = m.length;
  expect(m.every((row) => row.length === n)).toBe(true);
  expect((n - 21) % 4).toBe(0); // version 1 is 21x21, each version adds 4
  // A finder pattern: a dark 7x7 ring with a dark 3x3 centre, at three corners.
  const finder = (r0: number, c0: number) => {
    for (let i = 0; i < 7; i++) {
      for (let j = 0; j < 7; j++) {
        const ring = i === 0 || i === 6 || j === 0 || j === 6;
        const centre = i >= 2 && i <= 4 && j >= 2 && j <= 4;
        if (m[r0 + i][c0 + j] !== (ring || centre)) return false;
      }
    }
    return true;
  };
  expect(finder(0, 0)).toBe(true);
  expect(finder(0, n - 7)).toBe(true);
  expect(finder(n - 7, 0)).toBe(true);
});

test("FR_LIVE_01 the same text always gives the same code; different text a different one", () => {
  expect(qrMatrix("LOTL-LIVE:AB2CD3")).toEqual(qrMatrix("LOTL-LIVE:AB2CD3"));
  expect(qrMatrix("LOTL-LIVE:AB2CD3")).not.toEqual(qrMatrix("LOTL-LIVE:ZZ9YY8"));
});
