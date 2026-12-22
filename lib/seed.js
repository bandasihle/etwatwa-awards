// Seeds the 22 real categories (from the Etwatwa TV nomination form) and default settings.
// Sample finalists are placeholder people, added only in demo mode or with SEED_SAMPLE=1.
import { DEMO } from './config.js';

export const DEFAULT_SETTINGS = {
  event_name: 'Etwatwa TV Entertainment Awards',
  lock_mode: 'locked',                       // auto | locked | open. Safe default: nothing opens until an admin says so
  opens_at: '',
  closes_at: '',
  results_visibility: 'hidden',              // hidden | live | top3
  paid_mode: 'off',                          // off | on
  bank_name: '',                             // the account voters pay boosts into by EFT, set in the admin
  bank_holder: '',
  bank_account: '',
  bank_type: '',                             // optional
  bank_branch: '',
};

export const CATEGORIES = [
  ['best-kasie-events', 'Best Kasie Events', 'The event the whole kasi talked about', [
    ['Sunday Groove Sessions', 'Monthly lounge series · Ext 34'],
    ['Kota & Kicks Day', 'Street food and sneaker festival'],
    ['Ekasi Jazz Picnic', 'Family picnic at the dam'],
    ['Shisa Saturdays', 'Weekly braai and live sets'],
  ]],
  ['best-mc', 'Best MC', 'Owns the mic and the crowd', [
    ['Thabo "Mic Boss" Mahlangu', 'Weddings and stokvel parties'],
    ['Lerato Dube', 'Corporate and school events'],
    ['Sbu "Hype" Nkosi', 'Street festivals'],
    ['Karabo Molefe', 'Bilingual MC · isiZulu and Sesotho'],
  ]],
  ['outstanding-community-leader', 'Outstanding Community Leader', 'Leads from the front', [
    ['Gogo Martha Sithole', 'Street committee chair'],
    ['Themba Zulu', 'Youth mentorship programme'],
    ['Nomsa Khumalo', 'Women in business network'],
  ]],
  ['outstanding-taxi-driver', 'Outstanding Taxi Driver', 'Safe, on time and kind to passengers', [
    ['Sipho "Bra Spha" Mokoena', 'Etwatwa to Benoni route'],
    ['Mandla Shabangu', 'Etwatwa to Daveyton route'],
    ['Jabu Radebe', 'Etwatwa to Joburg CBD'],
    ['Tumi Maseko', 'Scholar transport'],
  ]],
  ['dancer-of-the-year', 'Dancer of the Year', 'Moves that stop the street', [
    ['Ntando Masilela', 'Amapiano dancer'],
    ['Zinhle Mthembu', 'Choreographer and teacher'],
    ['Pantsula Kings', 'Pantsula crew'],
    ['Ayanda Cele', 'Freestyle dancer'],
  ]],
  ['best-soccer-commentator', 'Best Soccer Commentator', 'The voice of local football', [
    ['Vusi "Goal Machine" Nkabinde', 'Local league live streams'],
    ['Lindiwe Hadebe', 'Community radio sports desk'],
    ['Kagiso Phiri', 'Facebook Live match commentary'],
  ]],
  ['best-content-creator', 'Best Content Creator', 'Making Etwatwa famous online', [
    ['Naledi Vlogs', 'Lifestyle and kasi tours'],
    ['Lwazi Mabena', 'Comedy skits'],
    ['Mpho Cooks', 'Budget kasi recipes'],
    ['Siya Reacts', 'Music reactions'],
  ]],
  ['upcoming-artist', 'Upcoming Artist', 'Next big sound out of the East Rand', [
    ['Yoli Shange', 'Afro-soul singer'],
    ['Neo Blaq', 'Hip hop'],
    ['Lungelo Sings', 'Gospel'],
    ['Thandeka M', 'Amapiano vocalist'],
  ]],
  ['best-customer-service-representative', 'Best Customer Service Representative', 'Service with a smile', [
    ['Precious Nhlapo', 'Pharmacy counter'],
    ['Bongani Sibiya', 'Bank branch consultant'],
    ['Palesa Mokoena', 'Clothing store floor'],
  ]],
  ['best-football-player', 'Best Football Player', 'Top performer on the local pitch', [
    ['Sibusiso Mahlangu', 'Striker'],
    ['Lucky Mabaso', 'Goalkeeper'],
    ['Kamogelo Sebola', 'Midfielder'],
    ['Thulani Dlamini', 'Defender'],
  ]],
  ['best-choir-of-the-year', 'Best Choir of the Year', 'Voices that lift the community', [
    ['Etwatwa Community Choir', 'Traditional and choral'],
    ['Voices of Hope', 'Gospel choir'],
    ['Harmony Youth Singers', 'School-age choir'],
  ]],
  ['ngo-npo-excellence-award', 'NGO/NPO Excellence Award', 'Changing lives without profit', [
    ['Siyakhana Food Garden', 'Feeds 200 families a month'],
    ['Bright Futures Youth Centre', 'After-school programme'],
    ['Thembalethu Care', 'Elderly home visits'],
    ['Ikusasa Reading Club', 'Children\'s literacy'],
  ]],
  ['best-dj', 'Best DJ', 'Keeps the floor full', [
    ['DJ Mzala', 'Amapiano'],
    ['DJ Lethu Deep', 'Deep house'],
    ['DJ Khanyi', 'Gqom and Afro-tech'],
    ['DJ Shaka Soul', 'Soulful house'],
    ['DJ Bonga T', 'Kwaito classics'],
  ]],
  ['best-community-sports-personality', 'Best Community Sports Personality', 'Sport that builds the kasi', [
    ['Coach Dumisani Mtshali', 'Junior football coach'],
    ['Refilwe Mashaba', 'Netball captain'],
    ['Bongani Mkhize', 'Amateur boxer'],
  ]],
  ['best-local-brand', 'Best Local Brand', 'Made here, proudly', [
    ['Ubuntu Threads', 'Streetwear'],
    ['Mama Ruth\'s Atchar', 'Homemade atchar'],
    ['Lwazi Prints', 'T-shirt and banner printing'],
    ['Ekhaya Candles', 'Hand-poured candles'],
  ]],
  ['kasi-fashion-icon-of-the-year', 'Kasi Fashion Icon of the Year', 'Style that sets the trend', [
    ['Lebo Styles', 'Stylist and model'],
    ['Sizwe Drip', 'Menswear influencer'],
    ['Amahle Couture', 'Designer'],
  ]],
  ['most-consistent-establishment', 'Most Consistent Establishment', 'Always open, always good', [
    ['Kwa-Sbu Lounge', 'Lounge and grill'],
    ['Ekhaya Car Wash & Chill', 'Car wash and hangout'],
    ['Mama Joy\'s Kitchen', 'Home-style meals'],
    ['The Corner Shisanyama', 'Braai spot'],
  ]],
  ['best-community-volunteer', 'Best Community Volunteer', 'Gives time, asks for nothing', [
    ['Sibongile Mathebula', 'Soup kitchen volunteer'],
    ['Andile Mnisi', 'Clean-up campaigns'],
    ['Grace Mohlala', 'Homework helper'],
  ]],
  ['neighbour-of-the-year', 'Neighbour of the Year', 'The one everyone can count on', [
    ['Mme Dorah Phala', 'Ext 7'],
    ['Ishmael Ngubane', 'Ext 12'],
    ['Zanele Mkhwanazi', 'Ext 28'],
  ]],
  ['best-community-activist', 'Best Community Activist', 'Speaks up for the community', [
    ['Nokuthula Bhengu', 'Water and service delivery'],
    ['Tshepo Malatji', 'Youth employment'],
    ['Xolani Gumede', 'Safer streets campaign'],
  ]],
  ['best-school-of-the-year', 'Best School of the Year', 'Learning that makes us proud', [
    ['Phakama Primary School', 'Primary'],
    ['Zenzele Secondary School', 'Secondary'],
    ['Thuthuka Primary School', 'Primary'],
    ['Isizwe High School', 'Secondary'],
  ]],
  ['best-councillor-of-the-year', 'Best Councillor of the Year', 'Delivers for the ward', [
    ['Cllr Nandi Mokoena', 'Ward councillor'],
    ['Cllr Elias Tshabalala', 'Ward councillor'],
    ['Cllr Busi Zwane', 'Ward councillor'],
  ]],
];

export async function ensureSeed(db, { sample = DEMO || process.env.SEED_SAMPLE === '1' } = {}) {
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    await db.query('insert into settings(key, value) values ($1, $2) on conflict (key) do nothing', [k, v]);
  }
  const { rows } = await db.query('select count(*)::int as n from categories');
  if (rows[0].n > 0) return;
  let sort = 0;
  for (const [slug, name, blurb, nominees] of CATEGORIES) {
    sort += 1;
    const r = await db.query(
      'insert into categories(slug, name, blurb, sort) values ($1, $2, $3, $4) on conflict (slug) do nothing returning id',
      [slug, name, blurb, sort],
    );
    if (!sample || !r.rows[0]) continue;
    let ns = 0;
    for (const [display, tagline] of nominees) {
      ns += 1;
      await db.query('insert into nominees(category_id, display_name, tagline, sort) values ($1, $2, $3, $4)', [r.rows[0].id, display, tagline, ns]);
    }
  }
}
