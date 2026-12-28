import { countExtendedFingers } from './gesture.js';

export class HandTracker {
  constructor(videoEl, canvasEl, onUpdate) {
    this.videoEl = videoEl;
    this.canvasEl = canvasEl;
    this.ctx = canvasEl.getContext('2d');
    this.onUpdate = onUpdate;
    this.handLandmarker = null;
    this.running = false;
    this.rafId = null;
    this.lastVideoTime = -1;
  }

  async init() {
    if (this.handLandmarker) return;
    const vision = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs');
    const filesetResolver = await vision.FilesetResolver.forVisionTasks(
      'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm'
    );
    this.handLandmarker = await vision.HandLandmarker.createFromOptions(filesetResolver, {
      baseOptions: {
        modelAssetPath:
          'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numHands: 1,
    });
  }

  start() {
    this.running = true;
    const loop = () => {
      if (!this.running) return;
      this.processFrame();
      this.rafId = requestAnimationFrame(loop);
    };
    loop();
  }

  stop() {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.ctx.clearRect(0, 0, this.canvasEl.width, this.canvasEl.height);
  }

  processFrame() {
    if (!this.handLandmarker || this.videoEl.readyState < 2) return;
    if (this.canvasEl.width !== this.videoEl.videoWidth) {
      this.canvasEl.width = this.videoEl.videoWidth;
      this.canvasEl.height = this.videoEl.videoHeight;
    }

    if (this.videoEl.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = this.videoEl.currentTime;

    const results = this.handLandmarker.detectForVideo(this.videoEl, performance.now());
    this.ctx.clearRect(0, 0, this.canvasEl.width, this.canvasEl.height);

    if (results.landmarks && results.landmarks.length > 0) {
      const landmarks = results.landmarks[0];
      this.drawLandmarks(landmarks);
      const count = countExtendedFingers(landmarks);
      this.onUpdate({ detected: true, fingerCount: count, landmarks });
    } else {
      this.onUpdate({ detected: false, fingerCount: 0, landmarks: null });
    }
  }

  drawLandmarks(landmarks) {
    const w = this.canvasEl.width;
    const h = this.canvasEl.height;
    this.ctx.fillStyle = '#3182F6';
    landmarks.forEach((pt) => {
      this.ctx.beginPath();
      this.ctx.arc(pt.x * w, pt.y * h, 4.5, 0, Math.PI * 2);
      this.ctx.fill();
    });
  }
}