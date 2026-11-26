import qrcode from "qrcode-generator";
import { useMemo } from "react";
import Svg, { Path, Rect } from "react-native-svg";

/** The dark modules of a QR code as rows of booleans (qrcode-generator, MIT, pure JS). */
export function qrMatrix(text: string): boolean[][] {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
}

/** A QR code drawn with react-native-svg, with the 4-module quiet zone scanners need. */
export function QrCode({ value, size = 220 }: { value: string; size?: number }) {
  const { path, total } = useMemo(() => {
    const matrix = qrMatrix(value);
    const quiet = 4;
    let d = "";
    matrix.forEach((row, r) =>
      row.forEach((dark, c) => {
        if (dark) d += `M${c + quiet} ${r + quiet}h1v1h-1z`;
      }),
    );
    return { path: d, total: matrix.length + quiet * 2 };
  }, [value]);
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${total} ${total}`} accessibilityLabel={`QR code for ${value}`}>
      <Rect x={0} y={0} width={total} height={total} fill="#FFFFFF" />
      <Path d={path} fill="#1B1B1F" />
    </Svg>
  );
}
