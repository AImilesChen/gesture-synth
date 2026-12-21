import { memo, useMemo } from 'react';
import { chords, type Tone } from '../../lib/synth';
import { formatMessage, type UiStrings } from '../../lib/ui-strings';

// Plot a short period of the selected oscillators, before the audio filters.
// This diagram doesn't start the audio engine or request access to a device.
function ChordPreview({root,lane,tone,held,played,t}: {
  root:number; lane:number; tone:Tone; held:boolean; played:boolean; t:UiStrings
}) {
  const {label,notes} = useMemo(() => chords(root)[lane], [root, lane]);
  // Press/release only changes the highlight. Reuse the same 603 SVG points.
  const curves = useMemo(() => notes.map(n => {
    const frequency = 440 * 2 ** ((n - 69) / 12);
    return Array.from({length:201}, (_,i) => {
      const phase = i / 200 * .016 * frequency;
      const sine = Math.sin(2 * Math.PI * phase);
      const y = tone === 'soft' ? sine : tone === 'reed' ? Math.asin(sine) * 2 / Math.PI : 2 * (phase - Math.round(phase));
      return (i*2) + ',' + (42 - y * 32).toFixed(1);
    }).join(' ');
  }), [notes, tone]);
  return <div className="chord-screen" aria-hidden="true" data-playing={held}>
    <div><span>{held ? t.playingChord : played ? t.lastChord : t.previewChord}</span>
      <strong>{label}</strong><span>{formatMessage(t.chordSound,{chord:chords(root)[0].label,tone:t[tone]})}</span>
    </div>
    <svg viewBox="0 0 400 84" preserveAspectRatio="none" focusable="false">
      {curves.map((points,i) => <polyline key={i} points={points} fill="none" stroke={['#ffbd78','#8af1c2','#55bfae'][i]} strokeWidth="1.8" vectorEffect="non-scaling-stroke"/>)}
    </svg>
  </div>;
}
export default memo(ChordPreview);
