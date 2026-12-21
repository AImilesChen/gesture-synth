import type { Point } from './hand-input';

const bones = [[0,1,2,3,4],[0,5,6,7,8],[5,9,10,11,12],[9,13,14,15,16],[13,17,18,19,20],[17,0]];
const mint = '#86ffcf', amber = '#ffb25c', ink = '#041d1acc';

// The video is mirrored in CSS. Map normalized landmarks to the same view
// without reading video pixels or updating component state.
export function drawHand(canvas: HTMLCanvasElement, video: HTMLVideoElement, points: Point[] | null, pinched: boolean) {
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
  const xy = points.map(({x,y}) => [(1-x)*width,y*height] as const);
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
  ctx.beginPath();
  for (const chain of bones) {
    ctx.moveTo(...xy[chain[0]]);
    for (let j=1; j<chain.length; j++) ctx.lineTo(...xy[chain[j]]);
  }
  stroke(ink,9);
  stroke(mint,4);
  const thumb = xy[4], index = xy[8];
  if (pinched) {
    ctx.beginPath();
    for (const i of [2,5]) {
      ctx.moveTo(...xy[i]);
      for (let j=i+1; j<=(i===2?4:8); j++) ctx.lineTo(...xy[j]);
    }
    stroke(amber,5);
    const center = [(thumb[0]+index[0])/2,(thumb[1]+index[1])/2];
    const radius = Math.hypot(thumb[0]-index[0],thumb[1]-index[1])/2+20;
    dot(center,radius+10,'#ffae482b','#ffb25c88',3);
    dot(center,radius,'#ffae4855',ink,8);
    stroke(amber,4);
  } else {
    ctx.beginPath();
    ctx.moveTo(...thumb);
    ctx.lineTo(...index);
    ctx.setLineDash([6,12]);
    stroke(ink,7);
    stroke('#fff7db',3);
    ctx.setLineDash([]);
  }
  xy.forEach((p,i) => {
    const tip = i===4 || i===8;
    if (tip && !pinched) dot(p,16,'#0c352d80',mint,3);
    dot(p,tip ? 9 : 6, tip && pinched ? amber : '#e6fff2',ink,3);
  });
  ctx.restore();
}
