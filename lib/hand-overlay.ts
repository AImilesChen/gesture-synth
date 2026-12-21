import type { Point } from './hand-input';

const bones = [[0,1,2,3,4],[0,5,6,7,8],[5,9,10,11,12],[9,13,14,15,16],[13,17,18,19,20],[17,0]];
const mint = '#86ffcf', amber = '#ffb25c', ink = '#041d1acc';

// The video is mirrored in CSS. Map normalized landmarks to the same view
// without reading video pixels or updating component state.
export function drawHand(canvas: HTMLCanvasElement, video: HTMLVideoElement, points: Point[] | null, pinched: boolean, showSkeleton = false) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0,0,canvas.width,canvas.height);
  if (!points) return;
  const width = 960;
  const height = Math.round(width * (video.videoWidth ? video.videoHeight/video.videoWidth : .75));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const position = ({x,y}: Point) => [(1-x)*width,y*height] as const;
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  const stroke = (color: string, size: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = size;
    ctx.stroke();
  };
  const dot = ([x,y]: readonly number[], radius: number, fill: string, edge: string, size: number) => {
    ctx.beginPath();
    ctx.arc(x,y,radius,0,2*Math.PI);
    ctx.fillStyle = fill;
    ctx.fill();
    stroke(edge,size);
  };
  if (showSkeleton) {
    const xy = points.map(position);
    ctx.beginPath();
    for (const chain of bones) {
      ctx.moveTo(...xy[chain[0]]);
      for (let j=1; j<chain.length; j++) ctx.lineTo(...xy[chain[j]]);
    }
    stroke('#08251f88',6);
    stroke('#aeffe0dc',2.6);
    xy.forEach((p,i) => {
      if (i !== 4 && i !== 8) dot(p,4,'#dbfff0',ink,2);
    });
  }
  const thumb = position(points[4]), index = position(points[8]);
  if (pinched) {
    // A fixed marker remains compact even when landmark estimates diverge.
    const center = [(thumb[0]+index[0])/2,(thumb[1]+index[1])/2];
    dot(center,19,'#39200b42',ink,8);
    stroke(amber,5);
    dot(center,6,amber,ink,2);
  } else {
    dot(thumb,10,mint,ink,4);
    dot(index,10,mint,ink,4);
  }
  ctx.restore();
}
