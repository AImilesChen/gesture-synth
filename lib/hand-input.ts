// The camera remains a local input. Nothing reads or uploads the video outside this module.
type Point = { x: number; y: number; z: number };
type Update = (lane: number | null, pinched: boolean) => void;
export type HandState = 'requesting' | 'initializing' | 'ready' | 'denied' | 'unavailable' | 'lost';
const distance = (a: Point,b: Point) => Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);

export function openHandInput(video: HTMLVideoElement, update: Update, status: (s: HandState) => void) {
  let cancelled = false, stream: MediaStream | undefined, closeModel: (() => void) | undefined;
  let frame = 0;
  function stop() {
    cancelled = true;
    cancelAnimationFrame(frame);
    stream?.getTracks().forEach(track => track.stop());
    video.srcObject = null;
    closeModel?.();
    closeModel = undefined;
  }
  function fail(state: HandState) { if (!cancelled) { stop(); status(state); } }
  void (async () => {
    status('requesting');
    // Let the caller retain the stop handle even when mediaDevices is absent.
    await Promise.resolve();
    if (cancelled) return;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      if (cancelled) { stream.getTracks().forEach(track => track.stop()); return; }
      stream.getVideoTracks().forEach(track => track.addEventListener('ended', () => fail('lost')));
      video.srcObject = stream;
      await video.play();
      if (cancelled) return;
      status('initializing');
      const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
      if (cancelled) return;
      const runtime = await FilesetResolver.forVisionTasks('/runtime/hands');
      if (cancelled) return;
      const model = await HandLandmarker.createFromOptions(runtime, {
        baseOptions: { modelAssetPath: '/runtime/hands/hand_landmarker.task', delegate: 'CPU' },
        runningMode: 'VIDEO', numHands: 1,
      });
      if (cancelled) { model.close(); return; }
      closeModel = () => model.close();
      status('ready');
      let last = -Infinity, time = -1, lane: number | null = null, pinched = false, seen = false;
      function loop(now: number) {
        if (cancelled) return;
        if (now-last >= 32 && video.readyState >= 2 && video.currentTime !== time) {
          time = video.currentTime;
          last = now;
          try {
            const points = model.detectForVideo(video,now).landmarks[0];
            if (!points) {
              if (seen) update(null,false);
              seen = false; lane = null; pinched = false;
            } else {
              const x = Math.max(0,Math.min(6.999,(1-points[9].x-.19)*7/.62));
              const ratio = distance(points[4],points[8])/Math.max(.025,distance(points[0],points[9]));
              const nextPinch: boolean = ratio < (pinched ? .46 : .30);
              const nextLane: number = lane === null || x < lane-.12 || x >= lane+1.12 ? Math.floor(x) : lane;
              if (!seen || nextLane !== lane || nextPinch !== pinched) update(nextLane,nextPinch);
              seen = true; lane = nextLane; pinched = nextPinch;
            }
          } catch { fail('lost'); return; }
        } else if (seen && now-last > 240) {
          update(null,false); seen = false; lane = null; pinched = false;
        }
        frame = requestAnimationFrame(loop);
      }
      frame = requestAnimationFrame(loop);
    } catch (error) { fail(error instanceof DOMException && error.name === 'NotAllowedError' ? 'denied' : 'unavailable'); }
  })();
  return stop;
}
