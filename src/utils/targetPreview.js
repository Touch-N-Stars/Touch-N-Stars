// The small sky image of a sequence target: which part of the sky it shows and where the camera
// frame lies in it. The image has north up and east left.

const DEG = 180 / Math.PI;
// Without telescope and camera data: wide enough for most deep sky objects.
const DEFAULT_FOV_DEG = 2;
const MIN_FOV_DEG = 0.25;
// Same limit as the SkyAtlas; the projection cannot show much more.
const MAX_FOV_DEG = 120;
// Sky left around the frame's diagonal, so the frame fits at any rotation.
const MARGIN = 1.2;

/** Camera field in degrees from the NINA profile, null while the profile lacks a value. */
export function cameraFrameDeg(profile) {
  const pixelMm = Number(profile?.CameraSettings?.PixelSize) / 1000;
  const focalMm = Number(profile?.TelescopeSettings?.FocalLength);
  const width = Number(profile?.FramingAssistantSettings?.CameraWidth);
  const height = Number(profile?.FramingAssistantSettings?.CameraHeight);
  if (!(pixelMm > 0) || !(focalMm > 0) || !(width > 0) || !(height > 0)) return null;
  const side = (px) => 2 * Math.atan((px * pixelMm) / (2 * focalMm)) * DEG;
  return { widthDeg: side(width), heightDeg: side(height) };
}

export function previewFovDeg(frame) {
  if (!frame) return DEFAULT_FOV_DEG;
  const fov = Math.hypot(frame.widthDeg, frame.heightDeg) * MARGIN;
  return Math.min(MAX_FOV_DEG, Math.max(MIN_FOV_DEG, fov));
}

/** Whether the frame lies inside the image at any rotation. */
export function frameFitsPreview(frame, fovDeg) {
  return Math.hypot(frame.widthDeg, frame.heightDeg) <= fovDeg;
}

/**
 * Size and rotation of the frame inside the square image. The position angle counts from north
 * towards east, which is counterclockwise here, while CSS turns clockwise.
 */
export function previewFrameStyle(frame, fovDeg, positionAngle) {
  if (!frame || !frameFitsPreview(frame, fovDeg)) return null;
  return {
    width: `${(frame.widthDeg / fovDeg) * 100}%`,
    height: `${(frame.heightDeg / fovDeg) * 100}%`,
    transform: `translate(-50%, -50%) rotate(${-(Number(positionAngle) || 0)}deg)`,
  };
}
