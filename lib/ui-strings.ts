// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and the
// footer's own words. A component never writes a sentence inline.
//
// How a page uses it: the page (a server component) knows its language
// (the resolved locale's code, or siteConfig.language) and passes
// `uiStringsFor(language)` to its "use client" tool as a prop; the tool
// renders `t.someKey`. This module does not import lib/site-config.json.
// A new language is then a data change: add its entry below and its pages
// under /{code}/, and no component changes.
//
// The site's to write and extend: the starter ships it empty.

import { monthlyExportLimit } from '../backend/export-limits.mjs';

/** Every string the site's code uses, in the primary language. */
const primary = {
  menu: 'Navigation', upgradePro: 'Upgrade to Pro', account: 'Account',
  planFree: 'Free', planMonthly: 'Pro Monthly', planAnnual: 'Pro Annual',
  monthlyBalance: 'MIDI exports left this month', quotaLoading: 'Checking export balance…',
  quotaUnavailable: 'Export balance unavailable.', tryAgain: 'Try again',
  quotaReset: 'Resets on the 1st at 00:00 UTC',
  returnInstrument: 'Back to the instrument',
  goPractice: 'Go to practice controls', goRecord: 'Go to recording controls',
  hintKey: 'Hold 1 to play {chord}', hintTouch: 'Hold a pad to play',
  hintBody: 'Press any pad or use keys 1–7. Release to stop.',
  localVideo: 'Video stays on this device. No microphone needed.',
  previewChord: 'Chord preview', playingChord: 'Now playing', lastChord: 'Last chord',
  practiceDone: '4/4 complete', practiceAgain: 'Play again', practiceRecord: 'Record this phrase',
  practiceTarget: 'Play {chord} · Key {number}', phraseComplete: 'You played all four chords',
  practiceLast: 'Play {chord} to finish.', practiceStep: 'Step {step} of 4',
  practiceExample: 'Follow the four chords from left to right.',
  recordTip: 'Up to 2 min per clip. Keep this tab open to keep your takes.',
  midiPrompt: 'Want to edit your notes?', midiBenefit: 'Export MIDI with Pro for $9/month or $90/year.',
  sampleMidi: 'Download sample MIDI', plans: 'Compare plans', planPrice: 'See Pro plans',
  proDetails: `Pro costs $9 monthly or $90 yearly. Export one clip as MIDI or up to five as a ZIP of MIDI files. Both plans include ${monthlyExportLimit} exports per month.`,
  activePro: 'Pro is active', activeHint: 'Record a clip to download MIDI or a ZIP of multiple clips.',
  soundSettings: 'Key & sound', practiceLabel: 'Practice sequence', chordSound: 'Key {chord} · {tone}',
  billingPeriod: "Billing period", monthly: "Monthly", annual: "Annual", playFree: "Play free", comingSoon: "Coming soon", lastChecked: "Last checked",
  contactHelp: 'What to include', contactEmail: 'Reply email', contactMessage: 'Message', contactSend: 'Send message',
  contactSending: 'Sending message…', contactMissing: 'Enter a message before sending.',
  contactRate: 'Too many messages were sent. Try again later.', contactFailed: 'Your message was not saved. Try sending it again.',
  contactAccepted: 'Your message was saved.',
  skip: 'Skip to content', mainNav: 'Main navigation', signIn: 'Sign in', shipsite: 'Built with ShipSite',
  instrument: 'Instrument', manual: 'Play without a camera', manualHint: 'Hold a pad or its key. Release to stop.',
  gesture: 'Play with one hand', gestureHint: 'Pinch to play, slide sideways to change chords, and open to stop.',
  startCamera: 'Start camera', stopCamera: 'Stop camera', pads: 'Chord pads', padKey: 'Key {key}',
  recordTake: 'Record clip', stopTake: 'Stop recording', recordingTime: 'Recording: {time}',
  listenTake: 'Play clip', pauseTake: 'Pause clip', clipPosition: 'Clip position',
  clipChoice: 'Recording', clipName: 'Clip {number}', noNotes: 'No notes recorded. Play a chord while recording.',
  midiExport: 'Export MIDI', replayUnavailable: 'Clip playback is unavailable. Try playing it again.',
  clipExport: 'Export MIDI', downloadMidi: 'Download MIDI', downloadZip: 'Download ZIP',
  selectClips: 'Select up to 5 clips', clipExportEmpty: 'Record a clip above to select it for export.',
  clipPick: 'Select a clip to export.', clipSingle: '1 editable MIDI file (.mid)',
  clipMultiple: '{count} MIDI files in one ZIP', clipCost: '1 export',
  clipPrice: '$9/month or $90/year', clipAllowance: `${monthlyExportLimit} exports/month`,
  clipExportSoon: 'MIDI export is temporarily unavailable. Keep this tab open and try again.',
  clipExportPrivacy: 'Only selected notes and timing are sent for export. Audio and video stay on this device.',
  clipExportBusy: 'Preparing download…', clipExportDone: 'Download ready.',
  clipExportFailure: 'Could not prepare your download. Retry this selection to avoid using an extra batch.',
  clipLoginRequired: 'Sign in with Google to check your Pro access.', clipProRequired: 'Choose a Pro plan to download your selection.',
  clipStorage: 'Keep this tab open for your last 20 clips.',
  clipLimit: 'Record up to 2 minutes per clip. Keep this tab open to keep your recordings.',
  clipNoStorage: 'This browser cannot save your recording for the return trip. Keep this page open.',
  clipRemaining: `{count} of ${monthlyExportLimit} exports left. Resets {date} UTC.`,
  clipCheck: 'Checking access…', clipRetry: 'Retry', clipContact: 'Contact support',
  clipQuota: 'This month’s export allowance has been used.', clipRate: 'Too many requests. Wait a minute and retry.',
  backToPlay: 'Play Gesture Synth', returnToStage: 'Record and play clips', relatedPolicies: 'Related policies',
  cameraOff: 'Camera off', ready: 'Ready to play', sounding: 'Sounding: {chord}', released: 'Released: {chord}',
  requesting: 'Waiting for camera permission', initializing: 'Loading hand tracking…', starting: 'Starting hand tracking on this device…', progress: 'Hand tracking setup',
  noHand: 'Waiting for your hand', openHand: 'Hand detected', pinched: 'Pinched',
  showHand: 'Show one hand', showHandHint: 'Keep your wrist and fingertips in view.',
  pinchPlay: 'Pinch to play', pinchHint: 'Touch your thumb to your index finger.',
  slideChange: 'Slide to switch', slideHint: 'Move sideways to change chords. Open to stop.',
  showSkeleton: 'Show skeleton', pinchAgain: 'Open your fingers and pinch again.',
  denied: 'Camera permission denied. Allow access in site settings and retry, or keep playing the pads.',
  unavailable: 'Camera unavailable. Check that it is connected and not being used elsewhere, then retry or keep playing the pads.',
  lost: 'Tracking stopped. Restart the camera or keep playing the pads.',
  audioError: 'Audio could not start. Try pressing a pad again.', audioReady: 'Audio ready',
  practiceFigure: 'Practice order in C', practiceFigureKey: 'Key {number}',
  practice: 'Practice', practiceOn: 'Start practice', practiceOff: 'Stop practice', goal: 'Play {current}. Next: {next}.',
  options: 'More options', key: 'Key', tone: 'Sound', soft: 'Soft', reed: 'Reed', bright: 'Bright',
  record: 'Start recording', stopRecord: 'Stop recording', recording: 'Recording · {time}', noClip: 'No notes recorded. Hold a pad while recording.',
  clip: 'Clip {number}', play: 'Play clip', pause: 'Pause clip', seek: 'Clip position', clips: 'Recorded clips',
  frequentlyAsked: 'Frequently asked questions', cameraPreview: 'Live camera preview', cameraLoadingHint: 'Hand tracking downloads about 17 MB on first use.'
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code ("es", "pt"). Written
 * for that market, not translated word for word: its examples, units and
 * genres are the ones its visitors know. A key left out shows the primary
 * text, which QA reports on that locale's pages. */
const translations: Record<string, Partial<UiStrings>> = {
};

/** The strings of one language, the primary text filling any key it lacks. */
export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  return { ...primary, ...own } as UiStrings;
}

/** Fill "{name}" slots: formatMessage(t.toolErrorTooLarge, { limit: "50 MB" }). */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => (name in values ? String(values[name]) : slot));
}

/** A number as this language writes it (1,234.5 or 1.234,5). */
export function formatNumber(value: number, language: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language || "en", options).format(value);
}

/** A price in its own currency, as this language writes it (R$ 29,90, 9,99 €). */
export function formatPrice(amount: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language || "en", { style: "currency", currency }).format(amount);
}
