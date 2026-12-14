import {
  BlendMode,
  ClipOp,
  createPicture,
  type SkCanvas,
  Skia,
  type SkPath,
  type SkPicture,
} from "@shopify/react-native-skia";
import {
  createLinearShader,
  createRadialShader,
  makeFillPaint,
  parseSvgPathSafe,
} from "@/components/casino/skiaPrimitives";
import {
  KISS_ALL_WEDGES,
  KISS_CENTER_X,
  KISS_CENTER_Y,
  KISS_NORMAL_STOPS,
  KISS_VIEWBOX_HEIGHT,
  KISS_VIEWBOX_WIDTH,
  KISS_VITA_STOPS,
  type KissPlacementSpec,
  type KissWedgeSpec,
  LOWER_LIP_SVG_PATH,
  UPPER_LIP_SVG_PATH,
} from "@/features/games/chinchiro/renderers/slot/slotKissMark.data";

let cachedNormalKissPicture: SkPicture | null = null;
let cachedVitaKissPicture: SkPicture | null = null;

function buildWedgePath(spec: KissWedgeSpec): SkPath {
  const dx = spec.x1 - spec.x0;
  const dy = spec.y1 - spec.y0;
  const len = Math.max(0.001, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;
  const mx = (spec.x0 + spec.x1) * 0.5 + nx * spec.bend;
  const my = (spec.y0 + spec.y1) * 0.5 + ny * spec.bend;

  const builder = Skia.PathBuilder.Make();
  builder.moveTo(spec.x0 + nx * spec.w0, spec.y0 + ny * spec.w0);
  builder.quadTo(
    mx + nx * spec.wMid,
    my + ny * spec.wMid,
    spec.x1 + nx * spec.w1,
    spec.y1 + ny * spec.w1,
  );
  builder.lineTo(spec.x1 - nx * spec.w1, spec.y1 - ny * spec.w1);
  builder.quadTo(
    mx - nx * spec.wMid,
    my - ny * spec.wMid,
    spec.x0 - nx * spec.w0,
    spec.y0 - ny * spec.w0,
  );
  builder.close();
  return builder.detach();
}

function buildKissMarkPicture(isVita: boolean): SkPicture {
  const upperPath = parseSvgPathSafe(UPPER_LIP_SVG_PATH);
  const lowerPath = parseSvgPathSafe(LOWER_LIP_SVG_PATH);
  const stops = isVita ? KISS_VITA_STOPS : KISS_NORMAL_STOPS;
  const bounds = Skia.XYWHRect(0, 0, KISS_VIEWBOX_WIDTH, KISS_VIEWBOX_HEIGHT);

  return createPicture(
    (canvas) => {
      canvas.saveLayer(undefined, bounds);

      const upperShader = createLinearShader(40, 32, 280, 120, stops);
      const lowerShader = createLinearShader(50, 124, 265, 200, stops);
      if (upperPath) {
        canvas.drawPath(upperPath, makeFillPaint(upperShader));
      }
      if (lowerPath) {
        canvas.drawPath(lowerPath, makeFillPaint(lowerShader));
      }

      if (upperPath) {
        canvas.save();
        canvas.clipPath(upperPath, ClipOp.Intersect, true);
        const glossLeft = createRadialShader(0, 0, 24, ["#ffffffa8", "#ffd4de42", "#ffffff00"]);
        canvas.save();
        canvas.translate(116, 62);
        canvas.rotate(-14, 0, 0);
        canvas.scale(1.5, 0.6);
        canvas.drawCircle(0, 0, 24, makeFillPaint(glossLeft));
        canvas.restore();

        const glossRight = createRadialShader(0, 0, 24, ["#ffffffa8", "#ffd4de42", "#ffffff00"]);
        canvas.save();
        canvas.translate(208, 60);
        canvas.rotate(14, 0, 0);
        canvas.scale(1.5, 0.6);
        canvas.drawCircle(0, 0, 24, makeFillPaint(glossRight));
        canvas.restore();
        canvas.restore();
      }

      if (lowerPath) {
        canvas.save();
        canvas.clipPath(lowerPath, ClipOp.Intersect, true);
        const glossBottom = createRadialShader(0, 0, 28, ["#ffffffb8", "#ffd4de44", "#ffffff00"]);
        canvas.save();
        canvas.translate(162, 166);
        canvas.scale(1.75, 0.56);
        canvas.drawCircle(0, 0, 28, makeFillPaint(glossBottom));
        canvas.restore();
        canvas.restore();
      }

      const cutoutPaint = makeFillPaint("#000000", 1, BlendMode.DstOut);
      for (const wedge of KISS_ALL_WEDGES) {
        canvas.drawPath(buildWedgePath(wedge), cutoutPaint);
      }

      canvas.restore();
    },
    { width: KISS_VIEWBOX_WIDTH, height: KISS_VIEWBOX_HEIGHT },
  );
}

export function getSharedKissMarkPicture(isVita: boolean): SkPicture {
  if (isVita) {
    if (!cachedVitaKissPicture) {
      cachedVitaKissPicture = buildKissMarkPicture(true);
    }
    return cachedVitaKissPicture;
  }
  if (!cachedNormalKissPicture) {
    cachedNormalKissPicture = buildKissMarkPicture(false);
  }
  return cachedNormalKissPicture;
}

export function drawKissMarkPlacement(
  canvas: SkCanvas,
  placement: KissPlacementSpec,
  picture: SkPicture,
): void {
  "worklet";
  const layerPaint = Skia.Paint();
  layerPaint.setAlphaf(placement.alpha);

  canvas.save();
  canvas.translate(placement.x, placement.y);
  canvas.rotate(placement.angleDeg, 0, 0);
  canvas.scale(placement.scale, placement.scale);
  canvas.translate(-KISS_CENTER_X, -KISS_CENTER_Y);
  canvas.saveLayer(layerPaint, Skia.XYWHRect(0, 0, KISS_VIEWBOX_WIDTH, KISS_VIEWBOX_HEIGHT));
  canvas.drawPicture(picture);
  canvas.restore();
  canvas.restore();
}
