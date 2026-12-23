import { hashStr, Rng } from '../core/rng';
import { clamp } from '../core/dmath';
import type { BowlStyle, Hand, Kit, Player, Role, Team } from '../core/types';

// Every player is invented. Format: Name | role+hand | bowling (arm+style) | quality 1-9
// role: B batter, K keeper, A all-rounder, W bowler; hand r/l. bowling e.g. Rfast, Lmed, Roff, Rleg, Lslo, Lslw, - none
interface Raw { id: string; name: string; code: string; style: string; home: string; kit: Kit; tone: number[]; traits: { pace: number; spin: number; aggr: number; bat: number }; squad: string }
const RAW: Raw[] = [
  { id: 'afg', name: 'Afghanistan', code: 'AFG', style: 'Spin and swagger', home: 'kunar', tone: [1, 2, 2], traits: { pace: -2, spin: 7, aggr: 12, bat: -3 },
    kit: { shirt: 0x2456c8, shirt2: 0xc81e2c, trouser: 0x2456c8, trim: 0xf0f0f0, cap: 0x2456c8, pattern: 'sash' }, squad: `
Zalmai Rahimwal|Br|-|7
Farid Stanekwal|Br|Roff|6
Nasrat Omarkhail|Bl|-|6
Hekmat Sahakzoi|Br|-|7
Baryalai Noorwal|Ar|Rmed|7
Wahid Kakarwal|Kr|-|6
Jawed Shinwarpur|Ar|Roff|6
Sabir Lodinzai|Wr|Rleg|9
Edris Popalwal|Wr|Lslw|7
Mirwais Hotakwal|Wr|Rfastmed|7
Gulab Safizada|Wl|Lfastmed|6
Ajmal Daudwal|Wr|Rfast|6
Khyber Mangalwal|Br|-|5
Toryalai Amarwal|Ar|Rleg|5
Asad Barakwal|Kl|-|4
Rohid Wardakwal|Wr|Roff|5` },
  { id: 'aus', name: 'Australia', code: 'AUS', style: 'Hard pace, hard running', home: 'jacaranda', tone: [0, 0, 0], traits: { pace: 6, spin: 1, aggr: 6, bat: 5 },
    kit: { shirt: 0xf2c230, shirt2: 0x0f6a3c, trouser: 0xf2c230, trim: 0x0f6a3c, cap: 0x0f6a3c, pattern: 'chevron' }, squad: `
Brodie Halloway|Bl|-|8
Callum Tresize|Br|-|7
Lachlan Merrigold|Br|Roff|9
Darcy Whitlock|Bl|-|7
Jarrod Pinnock|Br|Rmed|7
Angus Ferrier-Hume|Ar|Rfastmed|7
Toby Kingsmill|Kr|-|7
Rhys Dunstable|Wr|Rfast|9
Corey Vandermeer|Wl|Lfast|8
Mitch Garraway|Wr|Rfastmed|8
Shane Ballantyre|Wr|Roff|8
Heath Coolidge|Wr|Rleg|6
Nate Bolderson|Br|-|6
Flynn Aldergate|Ar|Lslo|5
Kurt Sandilow|Wr|Rfast|6
Jye Marchbank|Kl|-|5` },
  { id: 'ban', name: 'Bangladesh', code: 'BAN', style: 'Left-arm spin in packs', home: 'padma', tone: [2, 2, 1], traits: { pace: -3, spin: 5, aggr: 2, bat: -3 },
    kit: { shirt: 0x0e6b46, shirt2: 0xd6282e, trouser: 0x0e6b46, trim: 0xd6282e, cap: 0x0e6b46, pattern: 'band' }, squad: `
Tanvir Haldar|Bl|-|7
Rafsan Munshi|Br|-|6
Imtiaz Bepari|Br|Roff|7
Shafin Talukder|Bl|-|6
Anik Sarkarpur|Br|-|7
Mahir Chowdhuri|Ar|Lslo|8
Nayeem Khondokar|Kr|-|7
Sohel Patwary|Ar|Roff|7
Rubayet Sikder|Wl|Lfastmed|8
Zubair Molla|Wr|Rfast|6
Touhid Majumder|Wr|Lslo|7
Kamrul Bhuiyan|Wr|Rfastmed|6
Adnan Gazi|Br|-|5
Parvez Laskar|Wr|Rleg|5
Mizan Sheikhpur|Kr|-|4
Arif Biswas|Ar|Rmed|5` },
  { id: 'eng', name: 'England', code: 'ENG', style: 'Swing, seam and long batting', home: 'wetherby', tone: [0, 0, 1], traits: { pace: 4, spin: -1, aggr: 8, bat: 4 },
    kit: { shirt: 0x8fc0ea, shirt2: 0x14265e, trouser: 0x8fc0ea, trim: 0xc8242e, cap: 0x14265e, pattern: 'halves' }, squad: `
Alistair Penhaligon|Bl|-|8
Rupert Oakeshott|Br|-|7
Dominic Fairweather|Br|Roff|9
Harry Winterbourne|Br|-|8
Ned Applegarth|Bl|-|6
Sam Tolliver|Al|Rfastmed|8
George Brackenbury|Kr|-|7
Miles Hathersage|Ar|Roff|6
Owen Threlkeld|Wr|Rfastmed|9
Joss Kettlewell|Wr|Rfast|8
Freddie Longstaffe|Wl|Lfastmed|7
Ravi Dhanwani|Wr|Rleg|6
Toby Marchmont|Br|-|6
Callum Birtwhistle|Wr|Rfast|6
Ed Summerscale|Kl|-|5
Jack Ormerod-Pyke|Wl|Lslo|6` },
  { id: 'ind', name: 'India', code: 'IND', style: 'Deep batting, craft with the ball', home: 'saraswati', tone: [1, 2, 2], traits: { pace: 2, spin: 6, aggr: 4, bat: 6 },
    kit: { shirt: 0x2f7fe0, shirt2: 0xf08020, trouser: 0x2f7fe0, trim: 0xf08020, cap: 0x1c4ca8, pattern: 'shoulder' }, squad: `
Aarush Deshpande|Br|-|9
Kabir Malhotra|Bl|-|8
Vihaan Rajadhyaksha|Br|-|9
Ishaan Kulkarni|Br|Roff|8
Devansh Trivedi|Br|-|7
Neel Bhattacharya|Kr|-|7
Arnav Chaturvedi|Al|Lslo|8
Rohan Phadke|Ar|Rfastmed|7
Karthik Venkataraghu|Wr|Roff|9
Yuvan Ghatpande|Wr|Rfast|9
Manav Bisht|Wr|Rfastmed|7
Zaheen Merchant|Wl|Lfastmed|7
Tejas Nambiar|Wl|Lslw|7
Aditya Solanke|Br|-|6
Pranav Iyengar|Kr|-|6
Harsh Dogra|Wr|Rfast|6` },
  { id: 'ire', name: 'Ireland', code: 'IRE', style: 'Grit and green seamers', home: 'clontarf', tone: [0, 0, 0], traits: { pace: 0, spin: -3, aggr: 3, bat: -5 },
    kit: { shirt: 0x34b04a, shirt2: 0x1a3a8a, trouser: 0x34b04a, trim: 0xffffff, cap: 0x1f7a34, pattern: 'hoops' }, squad: `
Cormac Devaney|Br|-|7
Ruairi Magennis|Bl|-|6
Fionn Halligan|Br|-|7
Declan McGrail|Br|Roff|6
Eoghan Tierney|Bl|-|5
Padraig Loughnane|Ar|Rfastmed|7
Conall Breslin|Kr|-|6
Niall Kavanaugh|Ar|Lslo|6
Oisin Carrigan|Wr|Rfastmed|7
Lorcan Heffernan|Wr|Rfast|7
Tadhg Mulcahy|Wl|Lfastmed|6
Brendan Shanley|Wr|Roff|6
Senan Fogarty|Br|-|5
Darragh Quilligan|Wr|Rleg|4
Colm Rafferty|Kr|-|4
Killian Doolan|Ar|Rmed|5` },
  { id: 'nzl', name: 'New Zealand', code: 'NZL', style: 'Swing bowling and sharp fielding', home: 'tasman', tone: [0, 0, 1], traits: { pace: 4, spin: -2, aggr: 2, bat: 1 },
    kit: { shirt: 0x1d2228, shirt2: 0x3cc0b4, trouser: 0x1d2228, trim: 0xd8dde0, cap: 0x1d2228, pattern: 'chevron' }, squad: `
Hamish Carruthers|Br|-|7
Liam Tuhakaraina|Bl|-|8
Reuben Thornley|Br|-|8
Campbell Ainsworth|Br|Roff|7
Finn Wetherall|Bl|-|7
Corban Ngatai|Ar|Rfastmed|8
Digby Lanyon|Kr|-|7
Jonty Eastwick|Al|Lslo|6
Blair Hollingworth|Wl|Lfastmed|9
Tim Ravenscroft|Wr|Rfastmed|8
Zane Petherick|Wr|Rfast|7
Marcus Oldfield|Wr|Rleg|6
Ollie Braithwick|Br|-|6
Tane Horomona|Ar|Rfast|6
Scott Lingard|Kr|-|5
Quentin Ashby|Wr|Roff|5` },
  { id: 'pak', name: 'Pakistan', code: 'PAK', style: 'Pace, reverse swing and mystery', home: 'margalla', tone: [1, 1, 2], traits: { pace: 7, spin: 3, aggr: 4, bat: 0 },
    kit: { shirt: 0x6fcf7a, shirt2: 0x0b4a2a, trouser: 0x6fcf7a, trim: 0xffffff, cap: 0x0b4a2a, pattern: 'sash' }, squad: `
Fawad Chohan|Bl|-|7
Salman Qureshi-Dar|Br|-|7
Danyal Mirza|Br|-|9
Hamza Tiwana|Br|Roff|7
Usama Gondal|Bl|-|7
Bilal Khattak|Kr|-|7
Zain Abbasi|Ar|Rleg|8
Taimur Bangash|Ar|Rfast|7
Shahzeb Niazi|Wl|Lfast|9
Junaid Orakzai|Wr|Rfast|8
Arsalan Cheema|Wr|Rfastmed|7
Waleed Shirazi|Wr|Roff|7
Moiz Lashari|Br|-|6
Sarmad Bhatti|Wr|Rfast|6
Anas Rajput|Kr|-|5
Kashif Mengal|Wl|Lslo|6` },
  { id: 'rsa', name: 'South Africa', code: 'RSA', style: 'Tall fast bowlers, steel in the middle', home: 'magalies', tone: [0, 3, 0], traits: { pace: 7, spin: -2, aggr: 3, bat: 2 },
    kit: { shirt: 0x14805a, shirt2: 0xf4c430, trouser: 0x14805a, trim: 0xf4c430, cap: 0x0c5a40, pattern: 'band' }, squad: `
Pieter Oosthuysen|Bl|-|8
Wian Lategan|Br|-|7
Themba Nkabinde|Br|Roff|8
Ruan Terreblanche|Br|-|8
Sipho Mthethwa|Br|-|7
Henk Swanevelder|Ar|Rfast|8
Dewald Kruisman|Kl|-|7
Lwazi Dlomo|Ar|Lslo|6
Kagiso Molefe|Wr|Rfast|9
Jaco Engelbrecht|Wr|Rfastmed|8
Anele Zungu|Wl|Lfast|7
Imraan Petersen-Adams|Wr|Rleg|6
Stiaan Vermaak|Br|-|6
Bongani Sithebe|Wr|Rfastmed|6
Christo Lombaard|Kr|-|5
Yusuf Davids|Wr|Roff|5` },
  { id: 'sri', name: 'Sri Lanka', code: 'SRI', style: 'Wrist, web and wile', home: 'kandula', tone: [2, 2, 3], traits: { pace: -2, spin: 7, aggr: 5, bat: 0 },
    kit: { shirt: 0x1a3a9c, shirt2: 0xf5c518, trouser: 0x1a3a9c, trim: 0xf5c518, cap: 0x12286c, pattern: 'halves' }, squad: `
Dilshan Weerakkody|Bl|-|7
Pasindu Rajakaruna|Br|-|7
Kavindu Ekanayake|Br|Roff|8
Chamath Abeyratne|Bl|-|7
Nuwan Seneviratne|Br|-|7
Ashen Dissanayaka|Ar|Rmed|7
Sahan Gunaratne|Kr|-|7
Lahiru Wickremage|Ar|Rleg|7
Tharindu Karunasena|Wr|Roff|9
Isuru Hettiarachchi|Wr|Lslo|8
Maheesh Liyanage|Wr|Rfast|7
Dulan Samarakoon|Wl|Lfastmed|6
Vimukthi Ranasinghe|Br|-|6
Sachith Bandaranayaka|Wr|Rfastmed|6
Udara Kodikara|Kr|-|5
Rukshan Pathirage|Ar|Lslw|5` },
  { id: 'win', name: 'West Indies', code: 'WIN', style: 'Power and pace', home: 'coralbay', tone: [3, 3, 3], traits: { pace: 5, spin: -1, aggr: 13, bat: -1 },
    kit: { shirt: 0x7a1230, shirt2: 0xf0b428, trouser: 0x7a1230, trim: 0xf0b428, cap: 0x7a1230, pattern: 'shoulder' }, squad: `
Jermaine Alleyne|Bl|-|7
Kadeem Prescod|Br|-|7
Tyrell Baptiste|Bl|-|8
Marlon Fontenelle|Br|Roff|7
Shaquan Goodluck-Coy|Br|-|7
Andre Lashley|Ar|Rfastmed|8
Devonte Sealy|Kr|-|6
Rondell Mayers-King|Ar|Lslo|6
Curtis Braveboy|Wr|Rfast|9
Leroy Quashie|Wr|Rfast|8
Deshawn Hinkson|Wl|Lfastmed|7
Kemar Joseph-Ettienne|Wr|Rleg|6
Nicholson Cadogan|Br|-|6
Omari Thibou|Wr|Roff|6
Jevon Skerritt|Kl|-|5
Akeem Lovelace|Ar|Rfast|5` },
  { id: 'zim', name: 'Zimbabwe', code: 'ZIM', style: 'Fight, discipline, fielding', home: 'mosi', tone: [3, 3, 0], traits: { pace: -2, spin: 0, aggr: 0, bat: -5 },
    kit: { shirt: 0xd8322c, shirt2: 0xf4d03a, trouser: 0xd8322c, trim: 0x1a1a1a, cap: 0xa81f1c, pattern: 'hoops' }, squad: `
Tawanda Chikowore|Br|-|7
Craig Hartnell|Bl|-|6
Simbarashe Mutizwa|Br|-|7
Ryan Tredgold|Br|Roff|7
Kudzai Madziva|Bl|-|5
Farai Nyamande|Ar|Roff|8
Tinashe Gumbo|Kr|-|6
Luke Masterton|Ar|Rmed|6
Blessing Chirwa|Wr|Rfast|8
Tapiwa Marange|Wr|Rfastmed|7
Prosper Ndoro|Wl|Lslo|6
Brandon Fennimore|Wl|Lfastmed|6
Takudzwa Zhou|Br|-|5
Innocent Mapfumo|Wr|Rleg|5
Dion Whittaker|Kr|-|4
Munashe Sibindi|Wr|Rfast|5` },
];
const STY: Record<string, BowlStyle> = { fast: 'fast', fastmed: 'fastmed', med: 'med', off: 'off', leg: 'leg', slo: 'slo', slw: 'slw' };
const R = (v: number) => Math.round(clamp(v, 5, 98));

function build(raw: Raw): Team {
  const players = raw.squad.trim().split('\n').map((l): Player => {
    const [name, rh, bw, q] = l.trim().split('|'), g = new Rng(hashStr(name));
    const role = ({ B: 'bat', K: 'wk', A: 'all', W: 'bowl' } as Record<string, Role>)[rh[0]];
    const Q = +q, t = raw.traits, n = (sd: number) => g.gauss(0, sd);
    const bowl = bw === '-' ? null : STY[bw.slice(1)], spin = bowl === 'off' || bowl === 'leg' || bowl === 'slo' || bowl === 'slw';
    const batBase = role === 'bat' ? 44 + Q * 5.6 : role === 'wk' ? 38 + Q * 5.2 : role === 'all' ? 32 + Q * 5.4 : 8 + Q * 2.0 + g.range(0, 16);
    const b = batBase + t.bat * 0.6;
    const bs = bowl ? (role === 'bowl' ? 40 + Q * 5.8 : role === 'all' ? 34 + Q * 4.9 : 24 + Q * 2.4) + (spin ? t.spin : t.pace) * 0.6 : 5;
    const kmh = !bowl ? 90 : ({ fast: 140, fastmed: 131, med: 121, off: 84, leg: 80, slo: 86, slw: 80 } as Record<BowlStyle, number>)[bowl] + (spin ? n(2.5) : (Q - 6) * 1.1 + t.pace * 0.2 + n(1.6));
    const parts = name.split(' ');
    const height = (bowl === 'fast' ? 1.9 : bowl === 'fastmed' ? 1.86 : role === 'wk' ? 1.74 : 1.79) + n(0.045);
    return {
      id: `${raw.id}-${hashStr(name).toString(36)}`, name, short: `${parts[0][0]} ${parts.slice(1).join(' ')}`.toUpperCase(), role,
      bat: (rh[1] === 'r' ? 1 : -1) as Hand, arm: (bw[0] === 'L' ? -1 : 1) as Hand, bowl,
      r: {
        vPace: R(b + n(4) + t.pace * 0.3), vSpin: R(b + n(4) + t.spin * 0.6), power: R(42 + (role === 'bowl' ? -4 : Q * 2.2) + t.aggr * 0.9 + n(11)), aggr: R(46 + t.aggr + n(11)),
        skill: R(bs + n(3)), kmh: Math.round(kmh * 10) / 10, move: R(bs + n(8)), acc: R(bs + 4 + n(6)), stam: R(58 + Q * 2.5 + n(9)),
        catch: R(role === 'wk' ? 72 + Q * 2.6 : 60 + n(12)), field: R(role === 'wk' ? 72 + Q * 2.4 : 60 + n(12)), throw: R(60 + (bowl === 'fast' ? 10 : 0) + n(12)), speed: R((bowl === 'fast' || role === 'bat' ? 62 : 54) + n(12)),
      },
      look: { skin: clamp(g.pick(raw.tone), 0, 3), hair: g.int(0, 2), beard: g.weighted([5, 2, raw.id === 'afg' || raw.id === 'pak' ? 4 : 1.2]), build: g.int(0, 2), head: role === 'bat' || role === 'wk' ? 'helmet' : g.chance(0.3) ? 'hat' : 'cap', height: Math.round(height * 100) / 100 },
    };
  });
  return { id: raw.id, name: raw.name, code: raw.code, kit: raw.kit, players, style: raw.style, home: raw.home };
}
export const TEAMS: Team[] = RAW.map(build);
export const teamById = (id: string) => TEAMS.find(t => t.id === id)!;
const PMAP = new Map(TEAMS.flatMap(t => t.players.map(p => [p.id, p] as const)));
export const playerById = (id: string) => PMAP.get(id)!;

export const batRating = (p: Player) => (p.r.vPace * 1.2 + p.r.vSpin) / 2.2;
export const canKeep = (p: Player) => p.role === 'wk';
/** Balanced eleven in batting order: 5 batters, keeper, 1-2 all-rounders, 3-4 bowlers to suit the pitch. */
export function pickXI(t: Team, spinFriendly: boolean): string[] {
  const by = (role: Role, f: (p: Player) => number) => t.players.filter(p => p.role === role).sort((a, b) => f(b) - f(a));
  const wk = by('wk', batRating)[0], bats = by('bat', batRating).slice(0, 5), alls = by('all', p => batRating(p) + p.r.skill).slice(0, 2 - 0);
  const spin = (p: Player) => p.bowl === 'off' || p.bowl === 'leg' || p.bowl === 'slo' || p.bowl === 'slw';
  const wq = by('bowl', p => p.r.skill), sp = wq.filter(spin), pc = wq.filter(p => !spin(p));
  const bowlers = spinFriendly ? [...sp.slice(0, 1), ...pc.slice(0, 2)] : [...pc.slice(0, 2), ...sp.slice(0, 1)];
  const xi = [...bats, wk, ...alls, ...bowlers];
  const order = [...bats, ...[...alls, wk].sort((a, b) => batRating(b) - batRating(a)), ...bowlers.sort((a, b) => batRating(b) - batRating(a))];
  return order.filter(p => xi.includes(p)).map(p => p.id);
}
