// The camera remains a local input. Nothing reads or uploads the video outside this module.
export type Point = { x: number; y: number; z: number };
type Update = (lane: number | null, pinched: boolean) => void;
type Draw = (points: Point[] | null, pinched: boolean) => void;
export type HandState = 'requesting' | 'initializing' | 'ready' | 'denied' | 'unavailable' | 'lost';
const distance = (a: Point,b: Point) => Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);

// Draw every frame, but only send changes to the synth and React.
export function createHandTracker(update: Update, draw: Draw) {
  let lane: number | null = null, pinched = false;
  return (points?: Point[]) => {
    if (!points || points.length < 21) {
      if (lane !== null) { update(null,false); draw(null,false); }
      lane = null; pinched = false;
      return;
    }
    const x = Math.max(0,Math.min(6.999,(1-points[9].x-.19)*7/.62));
    const ratio = distance(points[4],points[8])/Math.max(.025,distance(points[0],points[9]));
    const nextPinch = ratio < (pinched ? .46 : .30);
    const nextLane = lane === null || x < lane-.12 || x >= lane+1.12 ? Math.floor(x) : lane;
    if (nextLane !== lane || nextPinch !== pinched) update(nextLane,nextPinch);
    lane = nextLane; pinched = nextPinch;
    draw(points,pinched);
  };
}

export function openHandInput(video: HTMLVideoElement, update: Update, status: (s: HandState) => void, draw: Draw) {
  const trackHand = createHandTracker(update,draw);
  let cancelled = false, stream: MediaStream | undefined, closeModel: (() => void) | undefined;
  let frame = 0;
  function stop() {
    cancelled = true;
    cancelAnimationFrame(frame);
    draw(null,false);
    stream?.getTracks().forEach(track => track.stop());
    video.srcObject = null;
    closeModel?.();
    closeModel = undefined;
  }
  function fail(state: HandState) { if (!cancelled) { stop(); status(state); } }
  void (async () => {
    status('requesting');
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
      let last = -Infinity, time = -1;
      function loop(now: number) {
        if (cancelled) return;
        if (now-last >= 32 && video.readyState >= 2 && video.currentTime !== time) {
          time = video.currentTime;
          last = now;
          try {
            trackHand(model.detectForVideo(video,now).landmarks[0]);
          } catch { fail('lost'); return; }
        } else if (now-last > 240) {
          trackHand();
        }
        frame = requestAnimationFrame(loop);
      }
      frame = requestAnimationFrame(loop);
    } catch (error) { fail(error instanceof DOMException && error.name === 'NotAllowedError' ? 'denied' : 'unavailable'); }
  })();
  return stop;
}
