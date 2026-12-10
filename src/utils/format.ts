import type { CategoryId, DeliveryMethod, ItemCondition, Listing, PickupStation } from '../types';

export interface CategoryMeta {
  id: CategoryId;
  label: string;
  shortLabel: string;
  group: 'All' | 'Tech & Media' | 'Style & Personal' | 'Living & Kids' | 'Gear & Wheels';
  codePrefix: string;
  image?: string;
  accentBg?: string;
  monogram?: string;
}

export const CATEGORIES: CategoryMeta[] = [
  {
    id: 'all',
    label: 'All Categories',
    shortLabel: 'All',
    group: 'All',
    codePrefix: 'ALL',
  },
  {
    id: 'electronics',
    label: 'Electronics & Audio',
    shortLabel: 'Electronics',
    group: 'Tech & Media',
    codePrefix: 'ELC',
    image: '/src/assets/images/item_studio_headphones_1796017925217.jpg',
  },
  {
    id: 'phones',
    label: 'Phones & Tablets',
    shortLabel: 'Phones',
    group: 'Tech & Media',
    codePrefix: 'PHN',
    image: '/src/assets/images/cat_phones_tablets_1796841578286.jpg',
  },
  {
    id: 'computing',
    label: 'Laptops & Gaming',
    shortLabel: 'Computing',
    group: 'Tech & Media',
    codePrefix: 'CMP',
    image: '/src/assets/images/cat_computing_gaming_1796022833839.jpg',
  },
  {
    id: 'cameras',
    label: 'Cameras & Optics',
    shortLabel: 'Cameras',
    group: 'Tech & Media',
    codePrefix: 'CAM',
    image: '/src/assets/images/item_leica_camera_1796017924116.jpg',
  },
  {
    id: 'watches',
    label: 'Watches & Jewelry',
    shortLabel: 'Watches',
    group: 'Style & Personal',
    codePrefix: 'WTC',
    image: '/src/assets/images/item_chronograph_watch_1796017923833.jpg',
  },
  {
    id: 'bags',
    label: 'Bags & Accessories',
    shortLabel: 'Bags',
    group: 'Style & Personal',
    codePrefix: 'BAG',
    image: '/src/assets/images/cat_bags_accessories_1796841578069.jpg',
  },
  {
    id: 'beauty',
    label: 'Beauty & Wellness',
    shortLabel: 'Beauty',
    group: 'Style & Personal',
    codePrefix: 'BTY',
    image: '/src/assets/images/cat_beauty_wellness_1796841578820.jpg',
  },
  {
    id: 'furniture',
    label: 'Furniture & Decor',
    shortLabel: 'Furniture',
    group: 'Living & Kids',
    codePrefix: 'FRN',
    image: '/src/assets/images/cat_furniture_decor_1796841578882.jpg',
  },
  {
    id: 'kids',
    label: 'Kids & Baby Gear',
    shortLabel: 'Kids',
    group: 'Living & Kids',
    codePrefix: 'KID',
    image: '/src/assets/images/cat_kids_baby_1796841578279.jpg',
  },
  {
    id: 'instruments',
    label: 'Music & Instruments',
    shortLabel: 'Instruments',
    group: 'Tech & Media',
    codePrefix: 'MUS',
    image: '/src/assets/images/item_synthesizer_audio_1796017925719.jpg',
  },
  {
    id: 'books',
    label: 'Books & Textbooks',
    shortLabel: 'Books',
    group: 'Tech & Media',
    codePrefix: 'BOK',
    image: '/src/assets/images/cat_books_media_1796022834838.jpg',
  },
  {
    id: 'sports',
    label: 'Sports & Outdoors',
    shortLabel: 'Sports',
    group: 'Gear & Wheels',
    codePrefix: 'SPT',
    image: '/src/assets/images/cat_sports_outdoors_1796022834634.jpg',
  },
  {
    id: 'tools',
    label: 'Tools & Hardware',
    shortLabel: 'Tools',
    group: 'Gear & Wheels',
    codePrefix: 'TOL',
    image: '/src/assets/images/cat_tools_hardware_1796841581572.jpg',
  },
  {
    id: 'motors',
    label: 'Auto Parts & Bikes',
    shortLabel: 'Motors',
    group: 'Gear & Wheels',
    codePrefix: 'MTR',
    image: '/src/assets/images/cat_motors_bikes_1796022834798.jpg',
  },
  {
    id: 'collectibles',
    label: 'Collectibles & Art',
    shortLabel: 'Collectibles',
    group: 'Gear & Wheels',
    codePrefix: 'COL',
    image: '/src/assets/images/cat_collectibles_art_1796022834259.jpg',
  },
];

export const VALID_CATEGORY_IDS: Exclude<CategoryId, 'all'>[] = CATEGORIES.filter(
  (c): c is CategoryMeta & { id: Exclude<CategoryId, 'all'> } => c.id !== 'all'
).map((c) => c.id);

export const CUSTOMER_CARE_EMAIL = 'polymind1234@gmail.com';

export const PICKUP_STATIONS: PickupStation[] = [
  // 1. Nairobi County (9 hubs)
  {
    id: 'st-nairobi-cbd',
    name: 'Nairobi CBD Hub (Moi Avenue)',
    city: 'Nairobi',
    county: 'Nairobi',
    address: 'Veterans House, Ground Floor, Moi Avenue, Nairobi CBD',
    landmark: 'Opposite Kenya Cinema / Next to Hilton Roundabout',
    hours: 'Mon–Sat 8:00 AM – 7:00 PM',
    fee: 120,
    eta: 'Ready in 1–2 business days',
    agentCode: 'NBO-01',
    paybillOrTill: 'M-Pesa Till 524890 (Counter 1–4)',
    paymentDesk: 'Veterans House Parcel Agent Desk',
  },
  {
    id: 'st-nairobi-archives',
    name: 'Nairobi Archives / Tom Mboya Station',
    city: 'Nairobi',
    county: 'Nairobi',
    address: 'Bazaar Plaza, Mezzanine Shop M4, Moi Ave & Biashara St',
    landmark: '2 mins walk from Kenya National Archives',
    hours: 'Mon–Sat 8:00 AM – 6:30 PM',
    fee: 120,
    eta: 'Ready in 1–2 business days',
    agentCode: 'NBO-02',
    paybillOrTill: 'M-Pesa Till 524891',
    paymentDesk: 'Bazaar Plaza Mezzanine Agent Counter',
  },
  {
    id: 'st-westlands',
    name: 'Westlands Sarit Station',
    city: 'Nairobi',
    county: 'Nairobi',
    address: 'Ring Road Westlands, Next to Sarit Centre Gate 2',
    landmark: 'Behind Westlands Mall & Sarit Expo Entrance',
    hours: 'Mon–Sat 8:30 AM – 6:30 PM',
    fee: 150,
    eta: 'Ready in 1–2 business days',
    agentCode: 'NBO-03',
    paybillOrTill: 'M-Pesa Till 524892',
    paymentDesk: 'Westlands Sarit Parcel Desk',
  },
  {
    id: 'st-kilimani',
    name: 'Kilimani / Yaya Station',
    city: 'Nairobi',
    county: 'Nairobi',
    address: 'Argwings Kodhek Rd, Kilimani Business Arcade Suite 3',
    landmark: 'Across from Yaya Centre Main Gate',
    hours: 'Mon–Sat 8:30 AM – 6:30 PM',
    fee: 150,
    eta: 'Ready in 1–2 business days',
    agentCode: 'NBO-04',
    paybillOrTill: 'M-Pesa Till 524893',
    paymentDesk: 'Kilimani Arcade Ground Counter',
  },
  {
    id: 'st-kasarani',
    name: 'Kasarani / Roysambu TRM Hub',
    city: 'Nairobi',
    county: 'Nairobi',
    address: 'Thika Superhighway Exit 7, TRM Service Lane Stall 11',
    landmark: 'Beside Thika Road Mall (TRM) Roysambu Bus Stage',
    hours: 'Mon–Sat 8:30 AM – 6:30 PM',
    fee: 150,
    eta: 'Ready in 1–2 business days',
    agentCode: 'NBO-05',
    paybillOrTill: 'M-Pesa Till 524894',
    paymentDesk: 'TRM Service Lane Parcel Desk',
  },
  {
    id: 'st-ngong-rd',
    name: 'Ngong Road / Prestige Station',
    city: 'Nairobi',
    county: 'Nairobi',
    address: 'Ngong Road, Prestige Plaza Annex Wing Shop 5',
    landmark: 'Next to Prestige Plaza & Uchumi Hyper Junction',
    hours: 'Mon–Sat 8:30 AM – 6:30 PM',
    fee: 150,
    eta: 'Ready in 1–2 business days',
    agentCode: 'NBO-06',
    paybillOrTill: 'M-Pesa Till 524895',
    paymentDesk: 'Prestige Annex Parcel Desk',
  },
  {
    id: 'st-embakasi',
    name: 'Embakasi / Donholm Fedha Station',
    city: 'Nairobi',
    county: 'Nairobi',
    address: 'Outering / Airport North Rd, Fedha Plaza Ground Shop 9',
    landmark: 'Opposite Fedha Estate Main Gate & Taj Mall',
    hours: 'Mon–Sat 8:30 AM – 6:30 PM',
    fee: 160,
    eta: 'Ready in 1–2 business days',
    agentCode: 'NBO-07',
    paybillOrTill: 'M-Pesa Till 524896',
    paymentDesk: 'Fedha Plaza Agent Counter',
  },
  {
    id: 'st-buruburu',
    name: 'Buruburu The Point Station',
    city: 'Nairobi',
    county: 'Nairobi',
    address: 'Mumias South Rd, The Point Mall Ground Floor Shop 12',
    landmark: 'Opposite Buruburu Phase 3 TotalEnergies',
    hours: 'Mon–Sat 8:30 AM – 6:30 PM',
    fee: 150,
    eta: 'Ready in 1–2 business days',
    agentCode: 'NBO-08',
    paybillOrTill: 'M-Pesa Till 524897',
    paymentDesk: 'The Point Mall Pickup Desk',
  },
  {
    id: 'st-south-b',
    name: 'South B / Mombasa Rd Capital Hub',
    city: 'Nairobi',
    county: 'Nairobi',
    address: 'Mombasa Road, Capital Centre Service Arcade Shop 6',
    landmark: 'Inside Capital Centre Complex near Carrefour',
    hours: 'Mon–Sat 8:30 AM – 6:30 PM',
    fee: 150,
    eta: 'Ready in 1–2 business days',
    agentCode: 'NBO-09',
    paybillOrTill: 'M-Pesa Till 524898',
    paymentDesk: 'Capital Centre Parcel Desk',
  },
  // 2. Kiambu County (5 hubs)
  {
    id: 'st-ruaka',
    name: 'Ruaka / Two Rivers Station',
    city: 'Ruaka',
    county: 'Kiambu',
    address: 'Limuru Road, Ruaka Square Ground Floor Stall B2',
    landmark: '300m from Two Rivers Mall Roundabout',
    hours: 'Mon–Sat 8:30 AM – 6:30 PM',
    fee: 160,
    eta: 'Ready in 1–2 business days',
    agentCode: 'KMB-01',
    paybillOrTill: 'M-Pesa Till 524901',
    paymentDesk: 'Ruaka Square Agent Desk',
  },
  {
    id: 'st-thika',
    name: 'Thika Town Ananas Station',
    city: 'Thika',
    county: 'Kiambu',
    address: 'Kenyatta Highway, Ananas Centre Shop 8, Thika',
    landmark: 'Near Makongeni Junction / Opposite Chania Stage',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 160,
    eta: 'Ready in 1–2 business days',
    agentCode: 'KMB-02',
    paybillOrTill: 'M-Pesa Till 524902',
    paymentDesk: 'Ananas Centre Parcel Counter',
  },
  {
    id: 'st-juja',
    name: 'Juja Town JKUAT Station',
    city: 'Juja',
    county: 'Kiambu',
    address: 'Kenyatta Highway Service Rd, Juja City Mall Annex 4',
    landmark: '100m from JKUAT Main Gate Stage',
    hours: 'Mon–Sat 8:30 AM – 6:30 PM',
    fee: 160,
    eta: 'Ready in 1–2 business days',
    agentCode: 'KMB-03',
    paybillOrTill: 'M-Pesa Till 524903',
    paymentDesk: 'Juja City Mall Desk',
  },
  {
    id: 'st-kiambu',
    name: 'Kiambu Town Hub',
    city: 'Kiambu',
    county: 'Kiambu',
    address: 'Biashara Street, Ponzi Plaza Shop 3, Kiambu Town',
    landmark: 'Next to KCB Bank & Kiambu Bus Park',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 160,
    eta: 'Ready in 1–2 business days',
    agentCode: 'KMB-04',
    paybillOrTill: 'M-Pesa Till 524904',
    paymentDesk: 'Ponzi Plaza Collection Desk',
  },
  {
    id: 'st-kikuyu',
    name: 'Kikuyu Town Station',
    city: 'Kikuyu',
    county: 'Kiambu',
    address: 'Kikuyu Station Rd, Mugumo Arcade Room 7',
    landmark: 'Opposite Quickmart Kikuyu & Railway Crossing',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 170,
    eta: 'Ready in 1–2 business days',
    agentCode: 'KMB-05',
    paybillOrTill: 'M-Pesa Till 524905',
    paymentDesk: 'Mugumo Arcade Counter',
  },
  // 3. Kajiado County (3 hubs)
  {
    id: 'st-rongai',
    name: 'Ongata Rongai Maasai Mall Station',
    city: 'Ongata Rongai',
    county: 'Kajiado',
    address: 'Magadi Road, Maasai Mall Ground Floor Wing A',
    landmark: 'Opposite Quickmart Ongata Rongai Stage',
    hours: 'Mon–Sat 8:30 AM – 6:30 PM',
    fee: 170,
    eta: 'Ready in 1–2 business days',
    agentCode: 'KJD-01',
    paybillOrTill: 'M-Pesa Till 524906',
    paymentDesk: 'Maasai Mall Pickup Desk',
  },
  {
    id: 'st-kitengela',
    name: 'Kitengela Yukos / Tarpo Station',
    city: 'Kitengela',
    county: 'Kajiado',
    address: 'Namanga Road, Kitengela Mall Ground Shop 10',
    landmark: 'Beside Naivas Kitengela & Yukos Stage',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 180,
    eta: 'Ready in 1–2 business days',
    agentCode: 'KJD-02',
    paybillOrTill: 'M-Pesa Till 524907',
    paymentDesk: 'Kitengela Mall Agent Desk',
  },
  {
    id: 'st-kajiado-town',
    name: 'Kajiado Town Express Station',
    city: 'Kajiado',
    county: 'Kajiado',
    address: 'Namanga Highway, Maasai Plaza Ground Shop 2',
    landmark: 'Opposite Kajiado Post Office & Equity Bank',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 220,
    eta: 'Ready in 2 business days',
    agentCode: 'KJD-03',
    paybillOrTill: 'M-Pesa Till 524908',
    paymentDesk: 'Maasai Plaza Pickup Desk',
  },
  // 4. Mombasa County (2 hubs)
  {
    id: 'st-mombasa',
    name: 'Mombasa CBD Ambalal Station',
    city: 'Mombasa',
    county: 'Mombasa',
    address: 'Moi Avenue, Ambalal House Wing B Ground Floor',
    landmark: 'Near Pembe Mbili (Mombasa Tusks)',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 240,
    eta: 'Ready in 2–3 business days',
    agentCode: 'MBA-01',
    paybillOrTill: 'M-Pesa Till 524910',
    paymentDesk: 'Ambalal House Parcel Hub',
  },
  {
    id: 'st-nyali',
    name: 'Mombasa Nyali City Mall Station',
    city: 'Mombasa',
    county: 'Mombasa',
    address: 'Links Road, Nyali Centre Annex Shop 16',
    landmark: 'Adjacent to City Mall Nyali & Naivas Nyali',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 250,
    eta: 'Ready in 2–3 business days',
    agentCode: 'MBA-02',
    paybillOrTill: 'M-Pesa Till 524911',
    paymentDesk: 'Nyali Centre Agent Desk',
  },
  // 5. Kwale County
  {
    id: 'st-kwale-ukunda',
    name: 'Diani / Ukunda Chandarana Station',
    city: 'Ukunda',
    county: 'Kwale',
    address: 'Lunga Lunga Rd, Diani Shopping Complex Stall 5',
    landmark: 'Opposite Ukunda Junction & Diani Beach Turnoff',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 280,
    eta: 'Ready in 2–4 business days',
    agentCode: 'KWL-01',
    paybillOrTill: 'M-Pesa Till 524912',
    paymentDesk: 'Diani Complex Pickup Desk',
  },
  // 6. Kilifi County (2 hubs)
  {
    id: 'st-kilifi-town',
    name: 'Kilifi Town Bofa Junction Station',
    city: 'Kilifi',
    county: 'Kilifi',
    address: 'Mombasa-Malindi Rd, Kilifi Arcade Ground Shop 4',
    landmark: 'Beside Pwani University Main Gate',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 270,
    eta: 'Ready in 2–3 business days',
    agentCode: 'KLF-01',
    paybillOrTill: 'M-Pesa Till 524913',
    paymentDesk: 'Kilifi Arcade Agent Desk',
  },
  {
    id: 'st-malindi',
    name: 'Malindi Lamu Road Station',
    city: 'Malindi',
    county: 'Kilifi',
    address: 'Lamu Road, Sabaki Centre Shop 9, Malindi',
    landmark: 'Next to Naivas Malindi & Posta',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 290,
    eta: 'Ready in 3–4 business days',
    agentCode: 'KLF-02',
    paybillOrTill: 'M-Pesa Till 524914',
    paymentDesk: 'Sabaki Centre Counter',
  },
  // 7. Tana River County
  {
    id: 'st-tana-hola',
    name: 'Hola Town Tana River Station',
    city: 'Hola',
    county: 'Tana River',
    address: 'Hola Market Street, Rivergate Building Shop 2',
    landmark: 'Opposite Hola County Commissioner Office',
    hours: 'Mon–Sat 8:30 AM – 5:30 PM',
    fee: 320,
    eta: 'Ready in 3–5 business days',
    agentCode: 'TNR-01',
    paybillOrTill: 'M-Pesa Till 524915',
    paymentDesk: 'Hola Rivergate Courier Desk',
  },
  // 8. Lamu County
  {
    id: 'st-lamu-island',
    name: 'Lamu & Mokowe Jetty Station',
    city: 'Lamu',
    county: 'Lamu',
    address: 'Kenyatta Rd, Seafront Plaza Shop 1, Lamu Town',
    landmark: '50m from Lamu Main Jetty & Customs Office',
    hours: 'Mon–Sat 8:30 AM – 5:30 PM',
    fee: 350,
    eta: 'Ready in 3–5 business days',
    agentCode: 'LMU-01',
    paybillOrTill: 'M-Pesa Till 524916',
    paymentDesk: 'Lamu Seafront Agent Desk',
  },
  // 9. Taita Taveta County
  {
    id: 'st-taita-voi',
    name: 'Voi Town SGR Express Station',
    city: 'Voi',
    county: 'Taita Taveta',
    address: 'Mombasa Road, Tsavo Arcade Ground Shop 6, Voi',
    landmark: 'Near Voi Bus Park & Caltex Roundabout',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 250,
    eta: 'Ready in 2–3 business days',
    agentCode: 'TVT-01',
    paybillOrTill: 'M-Pesa Till 524917',
    paymentDesk: 'Tsavo Arcade Parcel Desk',
  },
  // 10. Garissa County
  {
    id: 'st-garissa',
    name: 'Garissa Town Kismayu Rd Station',
    city: 'Garissa',
    county: 'Garissa',
    address: 'Kismayu Road, Tana Plaza Ground Shop 5, Garissa',
    landmark: 'Opposite Garissa Main Post Office',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 300,
    eta: 'Ready in 2–4 business days',
    agentCode: 'GRS-01',
    paybillOrTill: 'M-Pesa Till 524918',
    paymentDesk: 'Tana Plaza Pickup Desk',
  },
  // 11. Wajir County
  {
    id: 'st-wajir',
    name: 'Wajir Town Airport Rd Station',
    city: 'Wajir',
    county: 'Wajir',
    address: 'Airport Road, Orahey Mall Shop 3, Wajir Town',
    landmark: 'Opposite Wajir KCB Bank Branch',
    hours: 'Mon–Sat 8:30 AM – 5:30 PM',
    fee: 360,
    eta: 'Ready in 3–5 business days',
    agentCode: 'WJR-01',
    paybillOrTill: 'M-Pesa Till 524919',
    paymentDesk: 'Orahey Mall Agent Counter',
  },
  // 12. Mandera County
  {
    id: 'st-mandera',
    name: 'Mandera CBD Border Hub',
    city: 'Mandera',
    county: 'Mandera',
    address: 'Moi Stadium Rd, Shafshaf Plaza Shop 4, Mandera',
    landmark: 'Near Mandera Equity Bank & Bus Park',
    hours: 'Mon–Sat 8:30 AM – 5:30 PM',
    fee: 390,
    eta: 'Ready in 4–6 business days',
    agentCode: 'MDR-01',
    paybillOrTill: 'M-Pesa Till 524920',
    paymentDesk: 'Shafshaf Plaza Pickup Desk',
  },
  // 13. Marsabit County
  {
    id: 'st-marsabit',
    name: 'Marsabit Town Moyale Hwy Station',
    city: 'Marsabit',
    county: 'Marsabit',
    address: 'Marsabit-Moyale Hwy, Jirime Arcade Shop 2',
    landmark: 'Opposite Marsabit County Referral Stage',
    hours: 'Mon–Sat 8:30 AM – 5:30 PM',
    fee: 340,
    eta: 'Ready in 3–5 business days',
    agentCode: 'MRS-01',
    paybillOrTill: 'M-Pesa Till 524921',
    paymentDesk: 'Jirime Arcade Courier Desk',
  },
  // 14. Isiolo County
  {
    id: 'st-isiolo',
    name: 'Isiolo Town Highway Station',
    city: 'Isiolo',
    county: 'Isiolo',
    address: 'Isiolo-Moyale Rd, Bomen Plaza Ground Shop 7',
    landmark: 'Adjacent to Isiolo Main Stage & KCB',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 260,
    eta: 'Ready in 2–3 business days',
    agentCode: 'ISL-01',
    paybillOrTill: 'M-Pesa Till 524922',
    paymentDesk: 'Bomen Plaza Agent Counter',
  },
  // 15. Meru County
  {
    id: 'st-meru',
    name: 'Meru Makutano Station',
    city: 'Meru',
    county: 'Meru',
    address: 'Meru-Nanyuki Hwy, Greenwood City Mall Shop 12',
    landmark: 'Makutano Junction next to Naivas Meru',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 250,
    eta: 'Ready in 2–3 business days',
    agentCode: 'MRU-01',
    paybillOrTill: 'M-Pesa Till 524923',
    paymentDesk: 'Greenwood City Parcel Desk',
  },
  // 16. Tharaka-Nithi County
  {
    id: 'st-tharaka-chuka',
    name: 'Chuka Town University Station',
    city: 'Chuka',
    county: 'Tharaka-Nithi',
    address: 'Meru-Embu Hwy, Chuka Arcade Shop 5',
    landmark: 'Opposite Chuka Main Market & Bus Park',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 240,
    eta: 'Ready in 2–3 business days',
    agentCode: 'THN-01',
    paybillOrTill: 'M-Pesa Till 524924',
    paymentDesk: 'Chuka Arcade Pickup Desk',
  },
  // 17. Embu County
  {
    id: 'st-embu',
    name: 'Embu Town Kenyatta Hwy Station',
    city: 'Embu',
    county: 'Embu',
    address: 'Kenyatta Highway, Rukenya House Ground Shop 3',
    landmark: 'Opposite Embu Moi Stadium & Naivas',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 220,
    eta: 'Ready in 2 business days',
    agentCode: 'EMB-01',
    paybillOrTill: 'M-Pesa Till 524925',
    paymentDesk: 'Rukenya House Agent Desk',
  },
  // 18. Kitui County
  {
    id: 'st-kitui',
    name: 'Kitui Town Kilungya St Station',
    city: 'Kitui',
    county: 'Kitui',
    address: 'Kilungya Street, Kitui Commercial Centre Shop 6',
    landmark: 'Near Kitui Central Bus Park & Coop Bank',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 230,
    eta: 'Ready in 2 business days',
    agentCode: 'KTU-01',
    paybillOrTill: 'M-Pesa Till 524926',
    paymentDesk: 'Kitui Commercial Parcel Desk',
  },
  // 19. Machakos County (2 hubs)
  {
    id: 'st-machakos',
    name: 'Machakos Town Express Station',
    city: 'Machakos',
    county: 'Machakos',
    address: 'Ngei Road, Kiamba Mall Shop 6, Machakos',
    landmark: 'Near Mulu Mutisya Gardens & Naivas Machakos',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 190,
    eta: 'Ready in 1–2 business days',
    agentCode: 'MCK-01',
    paybillOrTill: 'M-Pesa Till 524927',
    paymentDesk: 'Kiamba Mall Pickup Counter',
  },
  {
    id: 'st-mlolongo',
    name: 'Mlolongo / Syokimau Gateway Hub',
    city: 'Mlolongo',
    county: 'Machakos',
    address: 'Mombasa Road, Signature Mall Service Wing Shop 4',
    landmark: 'Next to SGR Nairobi Terminus Junction',
    hours: 'Mon–Sat 8:30 AM – 6:30 PM',
    fee: 160,
    eta: 'Ready in 1–2 business days',
    agentCode: 'MCK-02',
    paybillOrTill: 'M-Pesa Till 524928',
    paymentDesk: 'Signature Mall Parcel Desk',
  },
  // 20. Makueni County
  {
    id: 'st-makueni-wote',
    name: 'Wote Town Makueni Hub',
    city: 'Wote',
    county: 'Makueni',
    address: 'Machakos-Wote Rd, Wote Business Plaza Shop 3',
    landmark: 'Opposite Wote Post Office & Stage',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 230,
    eta: 'Ready in 2 business days',
    agentCode: 'MKN-01',
    paybillOrTill: 'M-Pesa Till 524929',
    paymentDesk: 'Wote Business Plaza Desk',
  },
  // 21. Nyandarua County
  {
    id: 'st-nyandarua-olkalou',
    name: 'Ol Kalou Town Station',
    city: 'Ol Kalou',
    county: 'Nyandarua',
    address: 'Gilgil-Nyahururu Rd, Nyandarua Plaza Shop 4',
    landmark: 'Next to Ol Kalou Main Stage & KCB',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 230,
    eta: 'Ready in 2 business days',
    agentCode: 'NYD-01',
    paybillOrTill: 'M-Pesa Till 524930',
    paymentDesk: 'Ol Kalou Agent Desk',
  },
  // 22. Nyeri County
  {
    id: 'st-nyeri',
    name: 'Nyeri Town Ruringu Hub',
    city: 'Nyeri',
    county: 'Nyeri',
    address: 'Kimathi Way, Kangaru Corner Plaza Ground Floor',
    landmark: 'Opposite Naivas Supermarket Nyeri Town',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 220,
    eta: 'Ready in 2 business days',
    agentCode: 'NYR-01',
    paybillOrTill: 'M-Pesa Till 524931',
    paymentDesk: 'Kangaru Plaza Agent Desk',
  },
  // 23. Kirinyaga County
  {
    id: 'st-kirinyaga-kerugoya',
    name: 'Kerugoya Town Central Station',
    city: 'Kerugoya',
    county: 'Kirinyaga',
    address: 'Kutus-Kerugoya Rd, Kerugoya Plaza Ground Shop 5',
    landmark: 'Opposite Kerugoya Bus Stage & Post Office',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 210,
    eta: 'Ready in 2 business days',
    agentCode: 'KRN-01',
    paybillOrTill: 'M-Pesa Till 524932',
    paymentDesk: 'Kerugoya Plaza Pickup Desk',
  },
  // 24. Murang'a County
  {
    id: 'st-muranga',
    name: "Murang'a Town Kenyatta Hwy Hub",
    city: "Murang'a",
    county: "Murang'a",
    address: "Kenyatta Highway, Magunas Annex Shop 7, Murang'a",
    landmark: "Beside Murang'a Main Market",
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 200,
    eta: 'Ready in 1–2 business days',
    agentCode: 'MRG-01',
    paybillOrTill: 'M-Pesa Till 524933',
    paymentDesk: 'Magunas Annex Parcel Desk',
  },
  // 25. Turkana County
  {
    id: 'st-turkana-lodwar',
    name: 'Lodwar Town Central Station',
    city: 'Lodwar',
    county: 'Turkana',
    address: 'Lodwar-Kitale Hwy, Napuu Arcade Shop 2, Lodwar',
    landmark: 'Near Lodwar Naivas & KCB Roundabout',
    hours: 'Mon–Sat 8:30 AM – 5:30 PM',
    fee: 350,
    eta: 'Ready in 3–5 business days',
    agentCode: 'TRK-01',
    paybillOrTill: 'M-Pesa Till 524934',
    paymentDesk: 'Napuu Arcade Courier Desk',
  },
  // 26. West Pokot County
  {
    id: 'st-westpokot-kapenguria',
    name: 'Kapenguria / Makutano Station',
    city: 'Kapenguria',
    county: 'West Pokot',
    address: 'Kitale-Lodwar Hwy, Makutano Plaza Shop 3',
    landmark: 'Opposite Makutano Bus Stage & Equity Bank',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 290,
    eta: 'Ready in 2–4 business days',
    agentCode: 'WPK-01',
    paybillOrTill: 'M-Pesa Till 524935',
    paymentDesk: 'Makutano Plaza Agent Desk',
  },
  // 27. Samburu County
  {
    id: 'st-samburu-maralal',
    name: 'Maralal Town Samburu Station',
    city: 'Maralal',
    county: 'Samburu',
    address: 'Rumuruti-Maralal Rd, Maralal Arcade Shop 4',
    landmark: 'Opposite Maralal Central Bus Park',
    hours: 'Mon–Sat 8:30 AM – 5:30 PM',
    fee: 310,
    eta: 'Ready in 3–4 business days',
    agentCode: 'SMB-01',
    paybillOrTill: 'M-Pesa Till 524936',
    paymentDesk: 'Maralal Arcade Agent Desk',
  },
  // 28. Trans Nzoia County
  {
    id: 'st-transnzoia-kitale',
    name: 'Kitale Town Kenyatta St Station',
    city: 'Kitale',
    county: 'Trans Nzoia',
    address: 'Kenyatta Street, Mega Centre Shop 8, Kitale',
    landmark: 'Near Kitale Museum & Post Office',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 260,
    eta: 'Ready in 2–3 business days',
    agentCode: 'TNZ-01',
    paybillOrTill: 'M-Pesa Till 524937',
    paymentDesk: 'Mega Centre Pickup Counter',
  },
  // 29. Uasin Gishu County (2 hubs)
  {
    id: 'st-eldoret',
    name: 'Eldoret Zion Mall Station',
    city: 'Eldoret',
    county: 'Uasin Gishu',
    address: 'Uganda Road, Zion Mall Ground Shop 14, Eldoret',
    landmark: 'Opposite Eldoret Main Post Office',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 240,
    eta: 'Ready in 2–3 business days',
    agentCode: 'UG-01',
    paybillOrTill: 'M-Pesa Till 524938',
    paymentDesk: 'Zion Mall Parcel Hub',
  },
  {
    id: 'st-eldoret-langas',
    name: 'Eldoret Rupa Mall / Moi Hwy Station',
    city: 'Eldoret',
    county: 'Uasin Gishu',
    address: 'Malaba Road, Rupa Place Ground Arcade Shop 5',
    landmark: 'Inside Rupa Place near Naivas Supercentre',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 240,
    eta: 'Ready in 2–3 business days',
    agentCode: 'UG-02',
    paybillOrTill: 'M-Pesa Till 524939',
    paymentDesk: 'Rupa Place Agent Desk',
  },
  // 30. Elgeyo-Marakwet County
  {
    id: 'st-elgeyo-iten',
    name: 'Iten Town High Altitude Station',
    city: 'Iten',
    county: 'Elgeyo-Marakwet',
    address: 'Eldoret-Iten Rd, Keiyo Arcade Ground Shop 2',
    landmark: 'Opposite Iten Viewpoint & Main Stage',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 260,
    eta: 'Ready in 2–3 business days',
    agentCode: 'EMC-01',
    paybillOrTill: 'M-Pesa Till 524940',
    paymentDesk: 'Keiyo Arcade Pickup Desk',
  },
  // 31. Nandi County
  {
    id: 'st-nandi-kapsabet',
    name: 'Kapsabet Town Nandi Station',
    city: 'Kapsabet',
    county: 'Nandi',
    address: 'Eldoret-Kisumu Rd, Kapsabet Plaza Shop 6',
    landmark: 'Beside Kapsabet Post Office & Equity Bank',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 260,
    eta: 'Ready in 2–3 business days',
    agentCode: 'NND-01',
    paybillOrTill: 'M-Pesa Till 524941',
    paymentDesk: 'Kapsabet Plaza Counter',
  },
  // 32. Baringo County
  {
    id: 'st-baringo-kabarnet',
    name: 'Kabarnet Town Baringo Station',
    city: 'Kabarnet',
    county: 'Baringo',
    address: 'Nakuru-Kabarnet Rd, Tugen Plaza Shop 3',
    landmark: 'Opposite Kabarnet Museum Junction',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 260,
    eta: 'Ready in 2–3 business days',
    agentCode: 'BRG-01',
    paybillOrTill: 'M-Pesa Till 524942',
    paymentDesk: 'Tugen Plaza Agent Desk',
  },
  // 33. Laikipia County
  {
    id: 'st-laikipia-nanyuki',
    name: 'Nanyuki Cedar Mall Station',
    city: 'Nanyuki',
    county: 'Laikipia',
    address: 'Nanyuki-Nyeri Hwy, Cedar Mall Annex Shop 7',
    landmark: 'Next to Nanyuki Bus Stage & Posta',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 240,
    eta: 'Ready in 2 business days',
    agentCode: 'LKP-01',
    paybillOrTill: 'M-Pesa Till 524943',
    paymentDesk: 'Cedar Mall Pickup Desk',
  },
  // 34. Nakuru County (2 hubs)
  {
    id: 'st-nakuru',
    name: 'Nakuru Kenyatta Ave Station',
    city: 'Nakuru',
    county: 'Nakuru',
    address: 'Kenyatta Avenue, Westside Mall Annex Shop 4, Nakuru',
    landmark: 'Opposite Prestige Cinema & Stage',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 200,
    eta: 'Ready in 2 business days',
    agentCode: 'NKR-01',
    paybillOrTill: 'M-Pesa Till 524944',
    paymentDesk: 'Westside Mall Parcel Desk',
  },
  {
    id: 'st-naivasha',
    name: 'Naivasha Buffalo Mall Station',
    city: 'Naivasha',
    county: 'Nakuru',
    address: 'Moi South Lake Rd, Buffalo Mall Wing A Shop 3',
    landmark: 'Opposite Naivasha Shell Highway Stage',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 180,
    eta: 'Ready in 1–2 business days',
    agentCode: 'NKR-02',
    paybillOrTill: 'M-Pesa Till 524945',
    paymentDesk: 'Buffalo Mall Agent Counter',
  },
  // 35. Narok County
  {
    id: 'st-narok',
    name: 'Narok Town Mara Highway Station',
    city: 'Narok',
    county: 'Narok',
    address: 'Mai Mahiu-Bomet Hwy, Olmaa Mall Shop 5, Narok',
    landmark: 'Opposite Naivas Narok & Main Stage',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 230,
    eta: 'Ready in 2 business days',
    agentCode: 'NRK-01',
    paybillOrTill: 'M-Pesa Till 524946',
    paymentDesk: 'Olmaa Mall Parcel Desk',
  },
  // 36. Kericho County
  {
    id: 'st-kericho',
    name: 'Kericho Town Green Square Station',
    city: 'Kericho',
    county: 'Kericho',
    address: 'Moi Highway, Green Square Mall Shop 10, Kericho',
    landmark: 'Opposite Kericho Main Post Office',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 240,
    eta: 'Ready in 2–3 business days',
    agentCode: 'KRC-01',
    paybillOrTill: 'M-Pesa Till 524947',
    paymentDesk: 'Green Square Agent Desk',
  },
  // 37. Bomet County
  {
    id: 'st-bomet',
    name: 'Bomet Town Central Station',
    city: 'Bomet',
    county: 'Bomet',
    address: 'Narok-Sotik Hwy, Kipsigis Plaza Shop 4, Bomet',
    landmark: 'Beside Bomet Main Bus Park',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 250,
    eta: 'Ready in 2–3 business days',
    agentCode: 'BMT-01',
    paybillOrTill: 'M-Pesa Till 524948',
    paymentDesk: 'Kipsigis Plaza Pickup Desk',
  },
  // 38. Kakamega County
  {
    id: 'st-kakamega',
    name: 'Kakamega Holden Mall Station',
    city: 'Kakamega',
    county: 'Kakamega',
    address: 'Kenyatta Avenue, Holden Mall Annex Stall 9',
    landmark: 'Next to Kakamega Golf Hotel Junction',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 260,
    eta: 'Ready in 2–3 business days',
    agentCode: 'KKG-01',
    paybillOrTill: 'M-Pesa Till 524949',
    paymentDesk: 'Holden Mall Agent Desk',
  },
  // 39. Vihiga County
  {
    id: 'st-vihiga-mbale',
    name: 'Mbale / Vihiga Municipal Station',
    city: 'Mbale',
    county: 'Vihiga',
    address: 'Kisumu-Kakamega Hwy, Mbale Centre Shop 3',
    landmark: 'Opposite Vihiga County HQ Entrance',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 260,
    eta: 'Ready in 2–3 business days',
    agentCode: 'VHG-01',
    paybillOrTill: 'M-Pesa Till 524950',
    paymentDesk: 'Mbale Centre Pickup Desk',
  },
  // 40. Bungoma County
  {
    id: 'st-bungoma',
    name: 'Bungoma Town Kanduyi Station',
    city: 'Bungoma',
    county: 'Bungoma',
    address: 'Moi Avenue, Elegancia Plaza Shop 6, Bungoma',
    landmark: 'Opposite Bungoma Main Post Office',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 270,
    eta: 'Ready in 2–3 business days',
    agentCode: 'BGM-01',
    paybillOrTill: 'M-Pesa Till 524951',
    paymentDesk: 'Elegancia Plaza Agent Desk',
  },
  // 41. Busia County
  {
    id: 'st-busia',
    name: 'Busia Town Border Hub',
    city: 'Busia',
    county: 'Busia',
    address: 'Kisumu-Busia Hwy, Borderland Arcade Shop 4',
    landmark: '300m from Busia One-Stop Border Post',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 280,
    eta: 'Ready in 2–3 business days',
    agentCode: 'BSA-01',
    paybillOrTill: 'M-Pesa Till 524952',
    paymentDesk: 'Borderland Arcade Counter',
  },
  // 42. Siaya County
  {
    id: 'st-siaya',
    name: 'Siaya Town Alego Station',
    city: 'Siaya',
    county: 'Siaya',
    address: 'Rabango Road, Siaya Business Centre Shop 5',
    landmark: 'Opposite Siaya Central Bus Park & Equity',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 270,
    eta: 'Ready in 2–3 business days',
    agentCode: 'SYA-01',
    paybillOrTill: 'M-Pesa Till 524953',
    paymentDesk: 'Siaya Centre Pickup Desk',
  },
  // 43. Kisumu County (2 hubs)
  {
    id: 'st-kisumu',
    name: 'Kisumu CBD Swan Centre Station',
    city: 'Kisumu',
    county: 'Kisumu',
    address: 'Oginga Odinga St, Swan Centre Ground Floor, Kisumu',
    landmark: 'Opposite Kisumu Jubilee Market',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 250,
    eta: 'Ready in 2–3 business days',
    agentCode: 'KSM-01',
    paybillOrTill: 'M-Pesa Till 524954',
    paymentDesk: 'Swan Centre Parcel Hub',
  },
  {
    id: 'st-kisumu-mega',
    name: 'Kisumu Mega City Station',
    city: 'Kisumu',
    county: 'Kisumu',
    address: 'Nairobi-Kisumu Highway, Mega City Mall Shop G8',
    landmark: 'Beside Carrefour Mega City Entrance',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 250,
    eta: 'Ready in 2–3 business days',
    agentCode: 'KSM-02',
    paybillOrTill: 'M-Pesa Till 524955',
    paymentDesk: 'Mega City Mall Agent Desk',
  },
  // 44. Homa Bay County
  {
    id: 'st-homabay',
    name: 'Homa Bay Town Lakeview Station',
    city: 'Homa Bay',
    county: 'Homa Bay',
    address: 'Kisumu-Homa Bay Rd, Coldspring Arcade Shop 3',
    landmark: 'Opposite Homa Bay Main Stage & KCB',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 270,
    eta: 'Ready in 2–3 business days',
    agentCode: 'HMB-01',
    paybillOrTill: 'M-Pesa Till 524956',
    paymentDesk: 'Coldspring Arcade Pickup Desk',
  },
  // 45. Migori County
  {
    id: 'st-migori',
    name: 'Migori Town Highway Station',
    city: 'Migori',
    county: 'Migori',
    address: 'Kisii-Isebania Hwy, Migori Complex Shop 6',
    landmark: 'Opposite Migori Main Bus Park & Posta',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 280,
    eta: 'Ready in 2–3 business days',
    agentCode: 'MGR-01',
    paybillOrTill: 'M-Pesa Till 524957',
    paymentDesk: 'Migori Complex Counter',
  },
  // 46. Kisii County
  {
    id: 'st-kisii',
    name: 'Kisii Town Sansora Station',
    city: 'Kisii',
    county: 'Kisii',
    address: 'Hospital Road, Sansora Complex Ground Shop 5',
    landmark: 'Opposite Kisii Central Bus Park',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 260,
    eta: 'Ready in 2–3 business days',
    agentCode: 'KSI-01',
    paybillOrTill: 'M-Pesa Till 524958',
    paymentDesk: 'Sansora Complex Parcel Desk',
  },
  // 47. Nyamira County
  {
    id: 'st-nyamira',
    name: 'Nyamira Town Municipal Station',
    city: 'Nyamira',
    county: 'Nyamira',
    address: 'Kisii-Nyamira Rd, Gusii Highlands Plaza Shop 2',
    landmark: 'Opposite Nyamira County Assembly & Stage',
    hours: 'Mon–Sat 8:30 AM – 6:00 PM',
    fee: 260,
    eta: 'Ready in 2–3 business days',
    agentCode: 'NYM-01',
    paybillOrTill: 'M-Pesa Till 524959',
    paymentDesk: 'Nyamira Agent Counter',
  },
];

export function findPickupStationById(id?: string): PickupStation | undefined {
  if (!id) return undefined;
  return PICKUP_STATIONS.find((s) => s.id === id);
}

export function getPickupStationById(id?: string): PickupStation {
  return findPickupStationById(id) ?? PICKUP_STATIONS[0];
}

export function getPickupCounties(): string[] {
  return Array.from(new Set(PICKUP_STATIONS.map((s) => s.county))).sort((a, b) =>
    a.localeCompare(b)
  );
}

export const KENYA_COUNTY_CODES: Record<string, string> = {
  Mombasa: 'KE-001',
  Kwale: 'KE-002',
  Kilifi: 'KE-003',
  'Tana River': 'KE-004',
  Lamu: 'KE-005',
  'Taita Taveta': 'KE-006',
  Garissa: 'KE-007',
  Wajir: 'KE-008',
  Mandera: 'KE-009',
  Marsabit: 'KE-010',
  Isiolo: 'KE-011',
  Meru: 'KE-012',
  'Tharaka-Nithi': 'KE-013',
  Embu: 'KE-014',
  Kitui: 'KE-015',
  Machakos: 'KE-016',
  Makueni: 'KE-017',
  Nyandarua: 'KE-018',
  Nyeri: 'KE-019',
  Kirinyaga: 'KE-020',
  "Murang'a": 'KE-021',
  Kiambu: 'KE-022',
  Turkana: 'KE-023',
  'West Pokot': 'KE-024',
  Samburu: 'KE-025',
  'Trans Nzoia': 'KE-026',
  'Uasin Gishu': 'KE-027',
  'Elgeyo-Marakwet': 'KE-028',
  Nandi: 'KE-029',
  Baringo: 'KE-030',
  Laikipia: 'KE-031',
  Nakuru: 'KE-032',
  Narok: 'KE-033',
  Kajiado: 'KE-034',
  Kericho: 'KE-035',
  Bomet: 'KE-036',
  Kakamega: 'KE-037',
  Vihiga: 'KE-038',
  Bungoma: 'KE-039',
  Busia: 'KE-040',
  Siaya: 'KE-041',
  Kisumu: 'KE-042',
  'Homa Bay': 'KE-043',
  Migori: 'KE-044',
  Kisii: 'KE-045',
  Nyamira: 'KE-046',
  Nairobi: 'KE-047',
};

export const SAME_COUNTY_DELIVERY_FEE = 180;
export const INTER_COUNTY_DELIVERY_FEE = 320;

export function getStationCodes(station: PickupStation): {
  stationCode: string;
  countyCode: string;
} {
  const stationCode =
    station.stationCode || station.agentCode || station.id.replace(/^st-/, '').toUpperCase();
  const countyCode =
    station.countyCode || KENYA_COUNTY_CODES[station.county] || 'KE-047';
  return { stationCode, countyCode };
}

export function inferCountyFromText(text?: string): string {
  const clean = (text || '').trim().toLowerCase();
  if (!clean) return 'Nairobi';
  for (const st of PICKUP_STATIONS) {
    if (
      clean.includes(st.county.toLowerCase()) ||
      clean.includes(st.city.toLowerCase())
    ) {
      return st.county;
    }
  }
  for (const county of Object.keys(KENYA_COUNTY_CODES)) {
    if (clean.includes(county.toLowerCase())) {
      return county;
    }
  }
  return 'Nairobi';
}

export function calculateZoneDeliveryFee(params: {
  dropOffStationId?: string;
  dropOffCounty?: string;
  sellerLocation?: string;
  pickupStationId?: string;
}): {
  fee: number;
  zone: 'same_county' | 'inter_county';
  label: string;
  originCounty: string;
  destinationCounty: string;
} {
  const pickupStation = getPickupStationById(params.pickupStationId);
  const dropOffStation = findPickupStationById(params.dropOffStationId);
  const originCounty =
    dropOffStation?.county ||
    params.dropOffCounty ||
    inferCountyFromText(params.sellerLocation);
  const destinationCounty = pickupStation.county;
  const isSame = originCounty.toLowerCase() === destinationCounty.toLowerCase();
  return {
    fee: isSame ? SAME_COUNTY_DELIVERY_FEE : INTER_COUNTY_DELIVERY_FEE,
    zone: isSame ? 'same_county' : 'inter_county',
    label: isSame
      ? `Same County (${destinationCounty}) · KSh ${SAME_COUNTY_DELIVERY_FEE}`
      : `Inter-County (${originCounty} → ${destinationCounty}) · KSh ${INTER_COUNTY_DELIVERY_FEE}`,
    originCounty,
    destinationCounty,
  };
}

export interface PayOnDeliveryLocationInfo {
  title: string;
  whereToPay: string;
  howToPay: string;
  securityWarning: string;
}

export function getPayOnDeliveryDetails(
  fulfillmentMethod: DeliveryMethod | 'shipping',
  station?: PickupStation | null,
  shippingAddress?: { street?: string; city?: string; state?: string },
  remainingAmount?: number
): PayOnDeliveryLocationInfo {
  const amountLabel =
    typeof remainingAmount === 'number' && Number.isFinite(remainingAmount) && remainingAmount > 0
      ? formatCurrency(remainingAmount)
      : 'the item price';
  const stationExactInstruction = `Pay ${amountLabel} via M-Pesa Paybill/Till at the station before opening`;

  if (fulfillmentMethod === 'pickup_station' && station) {
    return {
      title: `Pay at ${station.name}`,
      whereToPay: `${station.address}${station.paymentDesk ? ` · ${station.paymentDesk}` : ''} (${station.hours})`,
      howToPay: `${stationExactInstruction} (${station.paybillOrTill || 'M-Pesa Till 524890'} · Ref: your Order Code)`,
      securityWarning:
        'Delivery fee is paid upfront to reserve your spot. Show your Ownership Pass + National ID at the station, pay the item balance to unlock your 4-digit PIN, then confirm handover.',
    };
  }
  if (fulfillmentMethod === 'pickup') {
    const spot = [shippingAddress?.street, shippingAddress?.city].filter(Boolean).join(', ');
    return {
      title: 'Pay at Seller Meetup',
      whereToPay: spot ? `At agreed public meetup (${spot})` : 'At the agreed public meetup spot',
      howToPay: `${stationExactInstruction} — pay only after seeing the item`,
      securityWarning:
        'Meet in a safe public place, inspect the item, confirm payment to unlock your 4-digit PIN, and enter it to complete handover.',
    };
  }
  const dest = [shippingAddress?.street, shippingAddress?.city, shippingAddress?.state]
    .filter(Boolean)
    .join(', ');
  return {
    title: 'Pay Rider at Your Door',
    whereToPay: dest ? `At delivery doorstep (${dest})` : 'At your delivery doorstep',
    howToPay: `${stationExactInstruction} (M-Pesa Paybill 522533 · Ref: your Order Code)`,
    securityWarning:
      'Delivery fee is paid upfront. Confirm your item balance payment at handover to unlock your 4-digit PIN and claim ownership.',
  };
}

export function formatPaymentLocationText(
  fulfillmentMethod: DeliveryMethod | 'shipping',
  station?: PickupStation | null,
  shippingAddress?: { street?: string; city?: string; state?: string },
  remainingAmount?: number
): string {
  const info = getPayOnDeliveryDetails(fulfillmentMethod, station, shippingAddress, remainingAmount);
  return `${info.title} — ${info.whereToPay}. ${info.howToPay}.`;
}

export const CONDITION_GUIDE: { id: ItemCondition; label: string; hint: string }[] = [
  { id: 'Pre-owned', label: 'Pre-owned', hint: 'Previously used, works properly' },
  { id: 'Open box', label: 'Open box', hint: 'Like new, barely used or opened' },
  { id: 'Certified Refurbished', label: 'Refurbished', hint: 'Cleaned, tested, ready to use' },
  { id: 'Vintage', label: 'Vintage', hint: 'Classic older item with character' },
  { id: 'New', label: 'New', hint: 'Unused, sealed or with tags' },
];

export const HONESTY_NOTE_CHIPS: string[] = [
  'Tested and works well',
  'Clean, from a smoke-free home',
  'Minor signs of wear shown in photos',
  'Original box & accessories included',
  'Battery holds charge well',
];

export const PLATFORM_TOLL_FEE_RATE = 0.052;

export function getTollFeeRate(grossAmount: number): number {
  const safe = Number.isFinite(grossAmount) && grossAmount > 0 ? grossAmount : 0;
  if (safe < 5000) return 0.052; // 5.2% on small items below KSh 5,000
  if (safe <= 25000) return 0.08; // 8% on items KSh 5,000 – KSh 25,000
  return 0.1; // 10% on items above KSh 25,000
}

export function formatTollFeePercent(rate: number): string {
  const pct = Math.round(rate * 1000) / 10;
  return `${pct % 1 === 0 ? pct.toFixed(0) : pct.toFixed(1)}%`;
}

export function calcFeeBreakdown(grossAmount: number) {
  const safe = Number.isFinite(grossAmount) && grossAmount > 0 ? grossAmount : 0;
  const rate = getTollFeeRate(safe);
  const ratePercent = formatTollFeePercent(rate);
  const tollFee = Math.round(safe * rate * 100) / 100;
  const sellerNet = Math.round((safe - tollFee) * 100) / 100;
  return { gross: safe, rate, ratePercent, tollFee, sellerNet };
}

export function getCategoryLabel(id: CategoryId): string {
  return CATEGORIES.find((c) => c.id === id)?.label ?? 'Marketplace';
}

export function getCategoryMeta(id: CategoryId): CategoryMeta {
  return CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[0];
}

export const BANK_DIRECTORY: { name: string; swiftPrefix: string; country: string }[] = [
  { name: 'Equity Bank Kenya', swiftPrefix: 'EQBLKENA', country: 'Kenya' },
  { name: 'KCB Bank Kenya', swiftPrefix: 'KCBLKENX', country: 'Kenya' },
  { name: 'Co-operative Bank of Kenya', swiftPrefix: 'KCOOKENA', country: 'Kenya' },
  { name: 'NCBA Bank Kenya', swiftPrefix: 'CBAFKENX', country: 'Kenya' },
  { name: 'Absa Bank Kenya', swiftPrefix: 'BARCKENX', country: 'Kenya' },
  { name: 'Stanbic Bank Kenya', swiftPrefix: 'SBICKENX', country: 'Kenya' },
  { name: 'Standard Chartered Kenya', swiftPrefix: 'SCBLKENX', country: 'Kenya' },
  { name: 'I&M Bank Kenya', swiftPrefix: 'IMBLKENA', country: 'Kenya' },
  { name: 'Diamond Trust Bank (DTB)', swiftPrefix: 'DTKEKENA', country: 'Kenya' },
  { name: 'Family Bank Kenya', swiftPrefix: 'FABLKENA', country: 'Kenya' },
  { name: 'Prime Bank Kenya', swiftPrefix: 'PRIEKENX', country: 'Kenya' },
  { name: 'Sidian Bank Kenya', swiftPrefix: 'SIDIKENA', country: 'Kenya' },
  { name: 'Other Local or International Bank (SWIFT / IBAN)', swiftPrefix: 'SWIFT', country: 'International' },
];

export const DELIVERY_METHOD_LABELS: Record<DeliveryMethod, string> = {
  pickup_station: 'Pick-up Station',
  door_delivery: 'Door Delivery',
  pickup: 'Seller Meetup',
  courier: 'Parcel / Courier',
  delivery: 'Door Delivery',
};

export function getListingDeliveryMethods(listing: Listing): DeliveryMethod[] {
  if (listing.deliveryMethods && listing.deliveryMethods.length > 0) {
    return listing.deliveryMethods;
  }
  return listing.allowsLocalPickup
    ? ['pickup_station', 'door_delivery', 'pickup']
    : ['pickup_station', 'door_delivery'];
}

export function formatDeliverySummary(listing: Listing): string {
  const uniqueLabels = Array.from(
    new Set(getListingDeliveryMethods(listing).map((m) => DELIVERY_METHOD_LABELS[m]))
  );
  return uniqueLabels.join(' · ');
}

export function formatCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(safe);
  return `KSh ${formatted}`;
}

export function getBidIncrement(price: number): number {
  if (price < 500) return 50;
  if (price < 5000) return 100;
  if (price < 25000) return 500;
  return 1000;
}

export function getMinimumNextBid(listing: Listing): number {
  if (listing.bidCount === 0) return listing.startingBid;
  return listing.currentBid + getBidIncrement(listing.currentBid);
}

export function formatCountdown(endsAt: number, now: number): string {
  const diff = Math.max(0, endsAt - now);
  if (diff === 0) return 'Ended';
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m ${String(seconds).padStart(2, '0')}s`;
  return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
}

export function formatRelativeTime(ts: number): string {
  const diff = Math.max(0, Date.now() - ts);
  const sec = Math.floor(diff / 1000);
  if (sec < 45) return 'Just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const days = Math.floor(hr / 24);
  return `${days}d ago`;
}

export function sanitizePhoneDigits(phone: string): string {
  return phone.replace(/[^\d]/g, '');
}

export function buildTelHref(phone: string): string | null {
  const cleaned = phone.replace(/[^\d+]/g, '');
  return cleaned.length >= 7 ? `tel:${cleaned}` : null;
}

export function buildWhatsappHref(phone: string, text: string): string | null {
  const digits = sanitizePhoneDigits(phone);
  if (digits.length < 7) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export function getCartItemKey(
  listingId: string,
  selectedChoices?: Record<string, string>
): string {
  if (!selectedChoices || Object.keys(selectedChoices).length === 0) return listingId;
  const serialized = Object.keys(selectedChoices)
    .sort()
    .map((k) => `${k}=${selectedChoices[k]}`)
    .join('&');
  return `${listingId}::${serialized}`;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to execCommand below when Clipboard API is blocked in embedded iframe
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export const ECOM_TERMS_VERSION = '2026-04-ecom-v1';

export interface UserAgreementSection {
  id: string;
  title: string;
  summary: string;
}

export const ECOM_USER_AGREEMENT_SECTIONS: UserAgreementSection[] = [
  {
    id: 'account_integrity',
    title: '1. Account Accuracy & Marketplace Conduct',
    summary:
      'You agree to provide truthful contact details, sell only authentic items you legally own, and never solicit off-platform deposits or phishing links.',
  },
  {
    id: 'escrow_pin',
    title: '2. Escrow Protection & 4-Digit Handover PIN',
    summary:
      'Buyer payments stay held safely in ecom Escrow until delivery or pick-up station collection is verified with the buyer’s private 4-digit Ownership Pass PIN.',
  },
  {
    id: 'fees_payouts',
    title: '3. Tiered Protection Fees (5.2%–10%) & Bank Withdrawals',
    summary:
      'Completed sales incur tiered ecom protection fees (5.2% under KSh 5,000; 8% from KSh 5,000–25,000; 10% above KSh 25,000). Net earnings credit to your My ecom Shop payout balance for withdrawal to your verified bank account.',
  },
  {
    id: 'safety_prohibited',
    title: '4. Prohibited Items & Dispute Resolution',
    summary:
      'Counterfeit, stolen, hazardous, or illegal goods are strictly banned and subject to immediate account suspension and escrow refund.',
  },
  {
    id: 'privacy_push',
    title: '5. Privacy, Receipts & Push Notifications',
    summary:
      'ecom stores your marketplace orders, listings, and shop details securely in Firebase and sends order, bid, message, and payout alerts via Email, SMS, or optional browser Web Push notifications.',
  },
];

