/**
 * Spatial placement with HRTF panning (headphones) or a plain centred mix (speaker).
 *
 * Sources drift a little closer and wider on every inhale and settle back on the
 * exhale. Motion is deliberately slow: a long time constant keeps it well under
 * ~10° per second so movement never startles.
 */

export type SpatialMode = 'headphones' | 'speaker';

export interface Placement {
  /** degrees, 0 = straight ahead, + = right */
  azimuth: number;
  /** degrees, + = up */
  elevation: number;
  /** metres */
  distance: number;
}

/** Cartesian position in Web Audio's frame: listener at origin facing −Z, +Y up. */
export function toCartesian(p: Placement): [number, number, number] {
  const az = (p.azimuth * Math.PI) / 180;
  const el = (p.elevation * Math.PI) / 180;
  return [
    p.distance * Math.sin(az) * Math.cos(el),
    p.distance * Math.sin(el),
    -p.distance * Math.cos(az) * Math.cos(el),
  ];
}

/** Where a source sits at the top of the inhale: 18% closer, 12% wider. */
export function inhalePlacement(base: Placement): Placement {
  return {
    azimuth: base.azimuth * 1.12,
    elevation: base.elevation,
    distance: base.distance * 0.82,
  };
}

export const MOTION_TIME_CONSTANT = 1.1;

export class SpatialVoice {
  readonly input: GainNode;
  readonly output: GainNode;
  private panner: PannerNode;
  private mode: SpatialMode = 'headphones';

  constructor(private ctx: BaseAudioContext, public base: Placement) {
    this.input = ctx.createGain();
    this.output = ctx.createGain();
    this.panner = ctx.createPanner();
    this.panner.panningModel = 'HRTF';
    this.panner.distanceModel = 'inverse';
    this.panner.refDistance = 1;
    this.panner.rolloffFactor = 0.6;
    this.input.connect(this.panner).connect(this.output);
    this.place(base, ctx.currentTime, 0.01);
  }

  setMode(mode: SpatialMode): void {
    this.mode = mode;
    this.panner.panningModel = mode === 'headphones' ? 'HRTF' : 'equalpower';
    this.place(this.base, this.ctx.currentTime, 0.3);
  }

  /** Glide toward a placement starting at `when`. */
  place(p: Placement, when: number, timeConstant = MOTION_TIME_CONSTANT): void {
    // speaker mode: everything centred in front, so the final mono mix is clean
    const target = this.mode === 'speaker' ? { azimuth: 0, elevation: 0, distance: p.distance } : p;
    const [x, y, z] = toCartesian(target);
    this.panner.positionX.setTargetAtTime(x, when, timeConstant);
    this.panner.positionY.setTargetAtTime(y, when, timeConstant);
    this.panner.positionZ.setTargetAtTime(z, when, timeConstant);
  }

  breathe(phase: 'inhale' | 'exhale', when: number): void {
    this.place(phase === 'inhale' ? inhalePlacement(this.base) : this.base, when);
  }
}
