import type { Ground } from '../core/types';
// Invented grounds. rx/ry are the half-widths of the playing area to the rope (square and straight), in metres.
export const GROUNDS: Ground[] = [
  { id: 'kunar', name: 'KUNAR VALLEY OVAL', city: 'Nawgarh', country: 'afg', rx: 64, ry: 70, pitch: 'dusty', weather: 'sunny', altitude: 640, tempC: 30, outfield: 1.9, crowd: [0x2456c8, 0xc81e2c, 0xe8e2d0], landmark: 'mountains' },
  { id: 'jacaranda', name: 'JACARANDA PARK', city: 'Port Merriwa', country: 'aus', rx: 73, ry: 79, pitch: 'flat', weather: 'sunny', altitude: 30, tempC: 29, outfield: 1.6, crowd: [0xf2c230, 0x0f6a3c, 0xf4f0e6], landmark: 'hilltrees' },
  { id: 'padma', name: 'RIVERSIDE STADIUM', city: 'Chandrapur Ghat', country: 'ban', rx: 63, ry: 68, pitch: 'dusty', weather: 'humid', altitude: 8, tempC: 31, outfield: 2.2, crowd: [0x0e6b46, 0xd6282e, 0xf0e8d0], landmark: 'stand' },
  { id: 'wetherby', name: 'WETHERBY LANE', city: 'Harrowdale', country: 'eng', rx: 64, ry: 68, pitch: 'green', weather: 'overcast', altitude: 60, tempC: 17, outfield: 1.8, crowd: [0x8fc0ea, 0x14265e, 0xe8e0d0], landmark: 'pavilion' },
  { id: 'saraswati', name: 'SARASWATI GARDENS', city: 'Devnagar', country: 'ind', rx: 65, ry: 70, pitch: 'dusty', weather: 'sunny', altitude: 220, tempC: 31, outfield: 1.7, crowd: [0x2f7fe0, 0xf08020, 0xffffff], landmark: 'dome' },
  { id: 'clontarf', name: 'ABBEYFIELD GREEN', city: 'Kilbrannan', country: 'ire', rx: 60, ry: 65, pitch: 'green', weather: 'overcast', altitude: 12, tempC: 15, outfield: 2.2, crowd: [0x34b04a, 0xffffff, 0xe08030], landmark: 'steeple' },
  { id: 'tasman', name: 'HARBOUR RESERVE', city: 'Port Aroha', country: 'nzl', rx: 61, ry: 66, pitch: 'green', weather: 'overcast', altitude: 15, tempC: 18, outfield: 1.8, crowd: [0x3cc0b4, 0x202428, 0xe8e8e8], landmark: 'harbour' },
  { id: 'margalla', name: 'MINAR ROAD GROUND', city: 'Shahkot Cantt', country: 'pak', rx: 66, ry: 72, pitch: 'flat', weather: 'sunny', altitude: 500, tempC: 28, outfield: 1.7, crowd: [0x6fcf7a, 0x0b4a2a, 0xffffff], landmark: 'minaret' },
  { id: 'magalies', name: 'HIGHVELD PARK', city: 'Goudkrans', country: 'rsa', rx: 64, ry: 70, pitch: 'cracked', weather: 'sunny', altitude: 1700, tempC: 26, outfield: 1.6, crowd: [0x14805a, 0xf4c430, 0xffffff], landmark: 'towers' },
  { id: 'kandula', name: 'LAKE KANDULA GROUND', city: 'Kandula', country: 'sri', rx: 64, ry: 68, pitch: 'dusty', weather: 'humid', altitude: 480, tempC: 29, outfield: 2.0, crowd: [0x1a3a9c, 0xf5c518, 0xffffff], landmark: 'fort' },
  { id: 'coralbay', name: 'CORAL BAY OVAL', city: 'Port Celeste', country: 'win', rx: 63, ry: 69, pitch: 'flat', weather: 'sunny', altitude: 5, tempC: 30, outfield: 1.8, crowd: [0x7a1230, 0xf0b428, 0x30a0c0], landmark: 'palms' },
  { id: 'mosi', name: 'MSASA PARK', city: 'Chivhu Heights', country: 'zim', rx: 65, ry: 70, pitch: 'flat', weather: 'sunny', altitude: 1480, tempC: 25, outfield: 2.0, crowd: [0xd8322c, 0xf4d03a, 0x208040], landmark: 'kopje' },
  { id: 'meridian', name: 'MERIDIAN BOWL', city: 'Neutral venue', country: '', rx: 70, ry: 75, pitch: 'flat', weather: 'sunny', altitude: 20, tempC: 24, outfield: 1.7, crowd: [0xe04848, 0x4880e0, 0xf0d048], landmark: 'towers' },
];
/** The home of the nightly chase. It is kept out of the list, so tours, cups and the calibration keep their thirteen grounds. */
export const ARENA: Ground = { id: 'skyline', name: 'SKYLINE ARENA', city: 'Voltara', country: '', rx: 64, ry: 68, pitch: 'flat', weather: 'sunny', altitude: 20, tempC: 26, outfield: 1.6, crowd: [0x2f6bff, 0xffc928, 0xff4f8a], landmark: 'skyline' };
/** Grounds of the World Tour that exist nowhere else. What makes each one play differently is real: its size, its thin or heavy
 *  air, the wind over it and the strip in the middle. Kept out of the list above for the same reason as the arena. */
export const TOUR: Ground[] = [
  // a lane ground between old houses: the square boundaries are very short, straight is long
  { id: 'gully', name: 'PURANI GALI', city: 'Rangpura Old City', country: '', rx: 44, ry: 66, pitch: 'cracked', weather: 'sunny', altitude: 230, tempC: 34, outfield: 1.5, crowd: [0xe8542c, 0x1fa3a0, 0xf6d25a], landmark: 'gully' },
  // high in the mountains: the air is a third thinner, so a ball in the air carries much further and swings much less
  { id: 'snowline', name: 'SNOWLINE BOWL', city: 'Khumra Pass', country: '', rx: 68, ry: 74, pitch: 'flat', weather: 'sunny', altitude: 3600, tempC: 5, outfield: 2.0, crowd: [0xd8323c, 0x2a5fd0, 0xf2f4f8], landmark: 'peaks', sky: 'aurora' },
  // a desert pan: the longest boundaries anywhere and the fastest outfield, so the twos and threes are there to be run
  { id: 'saltpan', name: 'SALT FLATS OVAL', city: 'Dhahri Basin', country: '', rx: 80, ry: 86, pitch: 'flat', weather: 'sunny', altitude: 20, tempC: 41, outfield: 1.35, crowd: [0xf2a13c, 0x8c2f39, 0xf3e6c8], landmark: 'dunes', sky: 'sunset' },
  // a headland: a stiff wind that carries the ball to off for a right-hander and blows back at straight hits; cold heavy air
  { id: 'gale', name: 'GALE POINT', city: 'Skerry Head', country: '', rx: 63, ry: 68, pitch: 'green', weather: 'overcast', altitude: 8, tempC: 11, outfield: 1.9, crowd: [0x1f6feb, 0xf5f5f5, 0xffb000], landmark: 'lighthouse', wind: [8, -3], sky: 'storm' },
];
export const groundById = (id: string) => (id === ARENA.id ? ARENA : TOUR.find(g => g.id === id) ?? GROUNDS.find(g => g.id === id)!);
