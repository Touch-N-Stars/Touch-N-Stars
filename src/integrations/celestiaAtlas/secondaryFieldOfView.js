// The celestia-atlas package draws its single FOV frame centered on the
// canvas, always at (width/2, height/2), using its internal projectionView
// (view.fovDeg for scale, plus rotationDeg/mirrorX from alignViewToHorizon in
// horizontal mode). All of that math is exported, so a second, independently
// styled frame can be computed the same way from outside the package without
// forking it. See docs/features/platesolve-camera-rotation.md.
import {
  alignViewToHorizon,
  cameraFrameScreenRotationDeg,
  projectAngularExtent,
} from '@acocalypso/celestia-atlas';
import { ATLAS_POSITION_ANGLE_CONVENTION } from './positionAngle.js';

export function computeSecondaryFieldOfViewFrame({
  view,
  observer,
  coordinateMode,
  utcMs,
  widthDeg,
  heightDeg,
  angleDeg,
  containerWidth,
}) {
  if (
    !view ||
    !Number.isFinite(view.fovDeg) ||
    !Number.isFinite(widthDeg) ||
    !Number.isFinite(heightDeg) ||
    !Number.isFinite(angleDeg) ||
    !Number.isFinite(containerWidth) ||
    containerWidth <= 0
  ) {
    return null;
  }

  const projectionView =
    coordinateMode === 'horizontal' && observer ? alignViewToHorizon(view, observer, utcMs) : view;

  const scale = containerWidth / (2 * Math.tan((view.fovDeg * Math.PI) / 360));
  const panelWidth = projectAngularExtent(widthDeg, scale);
  const panelHeight = projectAngularExtent(heightDeg, scale);
  const screenRotationDeg = cameraFrameScreenRotationDeg(
    projectionView.rotationDeg ?? 0,
    angleDeg,
    ATLAS_POSITION_ANGLE_CONVENTION,
    Boolean(projectionView.mirrorX)
  );

  return { panelWidth, panelHeight, screenRotationDeg };
}

// The atlas clock can tick without changing the projected frame. Avoid dirtying
// a full-screen canvas when its pixels would stay the same.
export function createSecondaryFramePainter() {
  let last = null;
  return (canvas, frame, hasSolved, dpr) => {
    if (!frame && !last) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const backingWidth = Math.max(1, Math.round(width * dpr));
    const backingHeight = Math.max(1, Math.round(height * dpr));
    if (
      frame &&
      last?.canvas === canvas &&
      canvas.width === backingWidth &&
      canvas.height === backingHeight &&
      last.width === width &&
      last.height === height &&
      last.dpr === dpr &&
      last.hasSolved === hasSolved &&
      last.panelWidth === frame.panelWidth &&
      last.panelHeight === frame.panelHeight &&
      last.screenRotationDeg === frame.screenRotationDeg
    )
      return;

    const context = canvas.getContext('2d');
    if (!context) return;
    if (canvas.width !== backingWidth) canvas.width = backingWidth;
    if (canvas.height !== backingHeight) canvas.height = backingHeight;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, width, height);
    last = frame ? { canvas, width, height, dpr, hasSolved, ...frame } : null;
    if (!frame) return;
    context.save();
    context.translate(width / 2, height / 2);
    context.rotate((frame.screenRotationDeg * Math.PI) / 180);
    context.lineWidth = 2;
    if (hasSolved) {
      context.strokeStyle = 'rgb(103, 232, 249)';
      context.setLineDash([8, 6]);
    } else {
      context.strokeStyle = 'rgba(148, 163, 184, 0.6)';
      context.setLineDash([2, 4]);
    }
    context.strokeRect(
      -frame.panelWidth / 2,
      -frame.panelHeight / 2,
      frame.panelWidth,
      frame.panelHeight
    );
    context.restore();
  };
}
