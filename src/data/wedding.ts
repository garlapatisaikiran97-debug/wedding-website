export interface WeddingEvent {
  id: string;
  indexLabel: string;
  dateTimeLabel: string;
  poeticTitle: string;
  title: string;
  venue: string;
  note: string;
  /** ISO-8601 UTC start & end for RFC 5545 .ics export */
  utcStart: string;
  utcEnd: string;
  shortDate: string;
  shortTitle: string;
}

export interface ChapterMeta {
  id: string;
  number: string;
  name: string;
  /** Normalized progress (0..1) where this chapter begins */
  startRatio: number;
  /** Offset in seconds after chapter start when seeking via nav */
  seekOffsetRatio: number;
}

export const WEDDING_DATA = {
  couple: {
    first: 'Rohit',
    second: 'Srushti',
    full: 'Rohit & Srushti',
    families: 'With the love and blessings of the Deshmukh & Kulkarni families',
  },
  location: 'Rameswaram, Tamil Nadu',
  datesLabel: '10 — 11 December 2026',
  rsvpDeadline: 'Kindly RSVP by 20 November 2026',
  rsvpStorageKey: 'rohit-srushti-rsvp-preview-v1',
  chapters: [
    { id: 'chapter-01', number: '01', name: 'The Beginning', startRatio: 0.0, seekOffsetRatio: 0.02 },
    { id: 'chapter-02', number: '02', name: 'The Blessing', startRatio: 0.25, seekOffsetRatio: 0.04 },
    { id: 'chapter-03', number: '03', name: 'The Light', startRatio: 0.48, seekOffsetRatio: 0.03 },
    { id: 'chapter-04', number: '04', name: 'The Gathering', startRatio: 0.62, seekOffsetRatio: 0.04 },
    { id: 'chapter-05', number: '05', name: 'The Horizon', startRatio: 0.77, seekOffsetRatio: 0.03 },
    { id: 'chapter-06', number: '06', name: 'The Promise', startRatio: 0.89, seekOffsetRatio: 0.04 },
  ] satisfies ChapterMeta[],
  events: [
    {
      id: 'haldi',
      indexLabel: '01 /',
      dateTimeLabel: '10 DECEMBER · 10:00 AM',
      poeticTitle: 'Golden hours & marigold',
      title: 'Haldi and family brunch',
      venue: 'The Courtyard Verandah, Rameswaram',
      note: 'Sunlit yellows, fresh turmeric blessings, filter coffee, and an unhurried family table under the palms.',
      utcStart: '20261210T043000Z',
      utcEnd: '20261210T080000Z',
      shortDate: '10 DEC · 10:00 AM',
      shortTitle: 'Haldi & family brunch',
    },
    {
      id: 'sangeet',
      indexLabel: '02 /',
      dateTimeLabel: '10 DECEMBER · 7:00 PM',
      poeticTitle: 'Lanterns by the courtyard',
      title: 'Sangeet and dinner',
      venue: 'The Temple-View Lawn, Rameswaram',
      note: 'Brass lanterns, acoustic melodies, shared stories, and a festive coastal supper beneath the stars.',
      utcStart: '20261210T133000Z',
      utcEnd: '20261210T173000Z',
      shortDate: '10 DEC · 7:00 PM',
      shortTitle: 'Sangeet & dinner',
    },
    {
      id: 'ceremony',
      indexLabel: '03 /',
      dateTimeLabel: '11 DECEMBER · 5:30 PM',
      poeticTitle: 'Seven steps by the sea',
      title: 'Wedding ceremony',
      venue: 'The Seaside Mandap, Rameswaram',
      note: 'As dusk settles over the Bay of Bengal, join us for the sacred muhurtham, followed by a traditional celebration dinner.',
      utcStart: '20261211T120000Z',
      utcEnd: '20261211T163000Z',
      shortDate: '11 DEC · 5:30 PM',
      shortTitle: 'Wedding ceremony',
    },
  ] satisfies WeddingEvent[],
} as const;

/**
 * Generates an RFC 5545 .ics calendar file containing all wedding events.
 */
export function buildWeddingIcs(): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Rohit & Srushti//Rameswaram Wedding Invitation//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');

  for (const ev of WEDDING_DATA.events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${ev.id}-rohit-srushti-2026@rameswaram.local`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART:${ev.utcStart}`,
      `DTEND:${ev.utcEnd}`,
      `SUMMARY:${WEDDING_DATA.couple.full} — ${ev.title}`,
      `LOCATION:${ev.venue}`,
      `DESCRIPTION:${ev.note} (${WEDDING_DATA.couple.full} Wedding Celebration)`,
      'END:VEVENT',
    );
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
