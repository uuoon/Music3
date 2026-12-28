export class TiltDynamics {
  constructor(onDynamicsChange) {
    this.onDynamicsChange = onDynamicsChange;
    this.intensity = 0.6;
    this.sensitivity = 5;
    this.sensorActive = false;
    this.handActive = false;
    this._handleOrientation = this._handleOrientation.bind(this);
  }

  async enableDeviceMotion() {
    if (this.sensorActive) return true;
    try {
      if (
        typeof DeviceOrientationEvent !== 'undefined' &&
        typeof DeviceOrientationEvent.requestPermission === 'function'
      ) {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res !== 'granted') return false;
      }
      window.addEventListener('deviceorientation', this._handleOrientation, true);
      this.sensorActive = true;
      return true;
    } catch (e) {
      return false;
    }
  }

  setSensitivity(val) {
    this.sensitivity = Number(val) || 5;
  }

  _updateIntensity(rawValue) {
    const clamped = Math.max(0.15, Math.min(1.0, rawValue));
    this.intensity = Number(clamped.toFixed(2));
    if (typeof this.onDynamicsChange === 'function') {
      this.onDynamicsChange(this.intensity);
    }
  }

  _handleOrientation(event) {
    if (this.handActive) return;
    const beta = typeof event.beta === 'number' ? event.beta : 0;
    const gamma = typeof event.gamma === 'number' ? event.gamma : 0;
    const tiltDeg = Math.max(Math.abs(beta - 35), Math.abs(gamma));
    const gainFactor = 0.5 + (this.sensitivity / 5) * 0.7;
    const normalized = 0.25 + (Math.min(tiltDeg, 45) / 45) * 0.75 * gainFactor;
    this._updateIntensity(normalized);
  }

  updateFromHandLandmarks(landmarks) {
    if (!landmarks || landmarks.length < 21) {
      this.handActive = false;
      return;
    }
    this.handActive = true;
    const wrist = landmarks[0];
    const middleMcp = landmarks[9];
    const dx = middleMcp.x - wrist.x;
    const dy = middleMcp.y - wrist.y;
    const angleRad = Math.atan2(dx, Math.abs(dy) || 0.001);
    const tiltDeg = Math.min(45, Math.abs((angleRad * 180) / Math.PI));
    const gainFactor = 0.5 + (this.sensitivity / 5) * 0.7;
    const normalized = 0.25 + (tiltDeg / 45) * 0.75 * gainFactor;
    this._updateIntensity(normalized);
  }

  releaseHand() {
    this.handActive = false;
  }

  getLabel() {
    if (this.intensity >= 0.78) return '강하게';
    if (this.intensity <= 0.38) return '여리게';
    return '보통';
  }
}