/** One camera position: where it stands, what it looks at, and the height of the picture in degrees. */
export interface Shot { x: number; y: number; z: number; tx: number; ty: number; tz: number; fov: number; roll?: number; /** slide the picture sideways, in half screens */ ox?: number; /** the smallest the ball may look, as a radius in pixels */ ball?: number; /** the height of the picture is exactly `fov`, also on a tall phone screen */ exact?: boolean; /** a low camera behind the batter: people who would stand in its way are left out */ near?: boolean }
/** the standard television view down the pitch */
export const deliveryShot = (): Shot => ({ x: 0.0, y: 44, z: 4.7, tx: 0.0, ty: 4, tz: 1.0, fov: 11.4 });
