import type {
  AgentActivityEvent,
  CaseNotification,
  DetectiveCase,
  ItemReport,
  ReportFormInput,
} from '../types/index.ts';

/**
 * 6 realistic seeded FOUND items (wallet, phone, keys, backpack/bag, umbrella, headphones)
 * timestamped within the last 24 hours across HITEC City, Madhapur & Jubilee Hills, Hyderabad, India.
 */

export const EVIDENCE_PHOTOS = {
  wallet: '/src/assets/images/evidence_leather_wallet_1796880980792.jpg',
  phone: '/src/assets/images/evidence_black_smartphone_1796880983440.jpg',
  keys: '/src/assets/images/evidence_brass_keys_1796880981841.jpg',
  bag: '/src/assets/images/evidence_olive_backpack_1796880984499.jpg',
  umbrella: '/src/assets/images/evidence_navy_umbrella_1796880982439.jpg',
  headphones: '/src/assets/images/evidence_silver_headphones_1796880983754.jpg',
} as const;

export const DEMO_LANDMARKS = [
  { name: 'HITEC City Metro Station Concourse', lat: 17.4486, lng: 78.3831 },
  { name: 'Durgam Cheruvu Cable Bridge Park', lat: 17.4316, lng: 78.3895 },
  { name: 'Jubilee Hills Road No. 36 Cafe', lat: 17.4310, lng: 78.4071 },
  { name: 'Raidurg Metro Station Platform 2', lat: 17.4422, lng: 78.3772 },
  { name: 'Inorbit Mall Madhapur Atrium', lat: 17.4344, lng: 78.3866 },
  { name: 'KBR National Park Walkers Gate', lat: 17.4248, lng: 78.4126 },
] as const;

function hoursAgoIso(hoursAgo: number): string {
  return new Date(Date.now() - hoursAgo * 60 * 60 * 1000).toISOString();
}

function hoursAgoLocalInput(hoursAgo: number): string {
  const date = new Date(Date.now() - hoursAgo * 60 * 60 * 1000);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

export interface SampleLostPreset {
  id: string;
  foundItemId: string;
  label: string;
  ownerName: string;
  build: () => ReportFormInput;
}

/**
 * One-click sample lost wallet report matching seeded found wallet (found 3h ago, lost 4.5h ago).
 */
export function createSampleLostWalletInput(): ReportFormInput {
  return {
    kind: 'lost',
    description:
      'Lost my worn cognac brown leather bifold wallet near HITEC City Metro Station ticket gates during my morning commute. Has natural surface scuffs from daily pocket carry.',
    occurredAt: hoursAgoLocalInput(4.5),
    placeName: 'HITEC City Metro Station Ticket Hall',
    lat: '17.4483',
    lng: '78.3834',
    contactName: 'Mahesh Reddy',
    contactEmail: 'mahesh.reddy@example.com',
    contactPhone: '',
    photoDataUrl: EVIDENCE_PHOTOS.wallet,
    photoMimeType: 'image/jpeg',
    photoSizeBytes: 185_000,
  };
}

/**
 * One-click sample lost backpack report matching seeded found olive backpack (found 6h ago, lost 8h ago).
 */
export function createSampleLostBagInput(): ReportFormInput {
  return {
    kind: 'lost',
    description:
      'Left my olive green waxed canvas roll-top backpack with tan leather buckle straps on the luggage rack arriving at Raidurg Metro Station.',
    occurredAt: hoursAgoLocalInput(8),
    placeName: 'Raidurg Metro Station Concourse',
    lat: '17.4425',
    lng: '78.3776',
    contactName: 'Ananya Rao',
    contactEmail: 'ananya.rao@example.com',
    contactPhone: '',
    photoDataUrl: EVIDENCE_PHOTOS.bag,
    photoMimeType: 'image/jpeg',
    photoSizeBytes: 210_000,
  };
}

export function createSampleLostKeysInput(): ReportFormInput {
  return {
    kind: 'lost',
    description:
      'Dropped my silver keyring with three brass house keys and a black oval electronic fob outside the cafe on Jubilee Hills Road No. 36.',
    occurredAt: hoursAgoLocalInput(8.5),
    placeName: 'Jubilee Hills Road No. 36',
    lat: '17.4313',
    lng: '78.4067',
    contactName: 'Arjun Varma',
    contactEmail: 'arjun.varma@example.com',
    contactPhone: '',
    photoDataUrl: EVIDENCE_PHOTOS.keys,
    photoMimeType: 'image/jpeg',
    photoSizeBytes: 162_000,
  };
}

export function createSampleLostUmbrellaInput(): ReportFormInput {
  return {
    kind: 'lost',
    description:
      'Forgot my navy blue compact folding umbrella in its matching cloth sleeve near the coffee kiosk at Inorbit Mall Madhapur.',
    occurredAt: hoursAgoLocalInput(12.5),
    placeName: 'Inorbit Mall Madhapur',
    lat: '17.4347',
    lng: '78.3863',
    contactName: 'Sneha Kulkarni',
    contactEmail: 'sneha.kulkarni@example.com',
    contactPhone: '',
    photoDataUrl: EVIDENCE_PHOTOS.umbrella,
    photoMimeType: 'image/jpeg',
    photoSizeBytes: 154_000,
  };
}

export function createSampleLostHeadphonesInput(): ReportFormInput {
  return {
    kind: 'lost',
    description:
      'Left my matte silver over-ear Sony wireless headphones with charcoal cushions on a shaded bench near KBR National Park Walkers Gate.',
    occurredAt: hoursAgoLocalInput(16.5),
    placeName: 'KBR National Park Jubilee Hills',
    lat: '17.4251',
    lng: '78.4122',
    contactName: 'Karthik Sharma',
    contactEmail: 'karthik.sharma@example.com',
    contactPhone: '',
    photoDataUrl: EVIDENCE_PHOTOS.headphones,
    photoMimeType: 'image/jpeg',
    photoSizeBytes: 196_000,
  };
}

export function createSampleLostPhoneInput(): ReportFormInput {
  return {
    kind: 'lost',
    description:
      'Misplaced my matte black Apple smartphone inside a clear silicone protective case while walking along Durgam Cheruvu Cable Bridge Park.',
    occurredAt: hoursAgoLocalInput(6.5),
    placeName: 'Durgam Cheruvu Lakefront Promenade',
    lat: '17.4319',
    lng: '78.3891',
    contactName: 'Kavya Nair',
    contactEmail: 'kavya.nair@example.com',
    contactPhone: '',
    photoDataUrl: EVIDENCE_PHOTOS.phone,
    photoMimeType: 'image/jpeg',
    photoSizeBytes: 178_000,
  };
}

export const SAMPLE_LOST_PRESETS: readonly SampleLostPreset[] = [
  {
    id: 'wallet',
    foundItemId: 'found-wallet-01',
    label: 'Leather Wallet (Mahesh Reddy)',
    ownerName: 'Mahesh Reddy',
    build: createSampleLostWalletInput,
  },
  {
    id: 'keys',
    foundItemId: 'found-keys-03',
    label: 'Brass Keys (Arjun Varma)',
    ownerName: 'Arjun Varma',
    build: createSampleLostKeysInput,
  },
  {
    id: 'bag',
    foundItemId: 'found-bag-04',
    label: 'Olive Backpack (Ananya Rao)',
    ownerName: 'Ananya Rao',
    build: createSampleLostBagInput,
  },
  {
    id: 'umbrella',
    foundItemId: 'found-umbrella-05',
    label: 'Navy Umbrella (Sneha Kulkarni)',
    ownerName: 'Sneha Kulkarni',
    build: createSampleLostUmbrellaInput,
  },
  {
    id: 'headphones',
    foundItemId: 'found-headphones-06',
    label: 'Silver Headphones (Karthik Sharma)',
    ownerName: 'Karthik Sharma',
    build: createSampleLostHeadphonesInput,
  },
  {
    id: 'phone',
    foundItemId: 'found-phone-02',
    label: 'Black Smartphone (Kavya Nair)',
    ownerName: 'Kavya Nair',
    build: createSampleLostPhoneInput,
  },
];

export function createSampleLostForFoundItem(foundItemId: string): ReportFormInput | null {
  const preset = SAMPLE_LOST_PRESETS.find((p) => p.foundItemId === foundItemId);
  return preset ? preset.build() : null;
}

export interface InitialBoardState {
  foundItems: ItemReport[];
  lostItems: ItemReport[];
  cases: DetectiveCase[];
  notifications: CaseNotification[];
  timeline: AgentActivityEvent[];
}

/**
 * Creates 6 realistic seeded found items timestamped within the last 24 hours in Hyderabad, India,
 * plus 1 active demo match case (smartphone) so judges can immediately inspect
 * the red evidence thread, score ring, map pins, and verification modal.
 */
export function createInitialBoardState(): InitialBoardState {
  const foundItems: ItemReport[] = [
    {
      id: 'found-wallet-01',
      kind: 'found',
      status: 'open',
      title: 'Cognac leather bifold wallet',
      description:
        'Picked up a worn cognac brown leather bifold wallet by the HITEC City Metro Station concourse gates.',
      occurredAt: hoursAgoIso(3),
      location: { name: 'HITEC City Metro Station Concourse', lat: 17.4486, lng: 78.3831 },
      photoUrl: EVIDENCE_PHOTOS.wallet,
      photoAlt: 'Worn brown leather bifold wallet resting on a limestone desk',
      contact: {
        name: 'Rohan Deshmukh',
        email: 'rohan.deshmukh@example.com',
        phone: '+91 98480 11420',
      },
      intake: {
        category: 'wallet',
        brand: null,
        color: 'cognac brown',
        public_details: ['bifold stitched leather', 'everyday surface wear and scuffs'],
        hidden_details: [
          'Embossed capital letter M on lower-right corner',
          'Dark navy Hyderabad Metro transit card peeking inside slot',
          'Diagonal scratch marks across top-center fold',
        ],
      },
      createdAt: hoursAgoIso(2.9),
    },
    {
      id: 'found-phone-02',
      kind: 'found',
      status: 'open',
      title: 'Matte black smartphone in clear case',
      description:
        'Found a matte black smartphone face-down on a bench near the Durgam Cheruvu Cable Bridge Park walkway.',
      occurredAt: hoursAgoIso(5),
      location: { name: 'Durgam Cheruvu Cable Bridge Park', lat: 17.4316, lng: 78.3895 },
      photoUrl: EVIDENCE_PHOTOS.phone,
      photoAlt: 'Matte black smartphone inside a clear silicone protective case on a stone table',
      contact: {
        name: 'Meera Krishnan',
        email: 'meera.krishnan@example.com',
        phone: '+91 98480 25518',
      },
      intake: {
        category: 'phone',
        brand: 'Apple',
        color: 'matte black',
        public_details: ['transparent silicone case', 'triple-lens rear camera array'],
        hidden_details: [
          'Small yellow crescent moon sticker tucked behind clear case',
          'Sticker sits in the bottom-right corner on the back',
          'Faint dust scuff beside the top-left camera bezel',
        ],
      },
      createdAt: hoursAgoIso(4.8),
    },
    {
      id: 'found-keys-03',
      kind: 'found',
      status: 'open',
      title: 'Set of brass house keys with black fob',
      description:
        'Found a silver keyring holding three brass house keys and a black oval fob outside a cafe on Jubilee Hills Road No. 36.',
      occurredAt: hoursAgoIso(7),
      location: { name: 'Jubilee Hills Road No. 36 Cafe', lat: 17.4310, lng: 78.4071 },
      photoUrl: EVIDENCE_PHOTOS.keys,
      photoAlt: 'Silver metal keyring with three brass keys and black electronic fob on oak desk',
      contact: {
        name: 'Vikramaditya Chowdary',
        email: 'vikram.c@example.com',
        phone: '+91 98480 39104',
      },
      intake: {
        category: 'keys',
        brand: 'Nissan',
        color: 'brass and silver',
        public_details: ['three brass keys on split ring', 'black oval electronic key fob'],
        hidden_details: [
          'One brass key wears a forest green rubber key cap',
          'Weathered red leather tag with white stitching',
          'Miniature brass compass charm mounted on the red leather tag',
        ],
      },
      createdAt: hoursAgoIso(6.8),
    },
    {
      id: 'found-bag-04',
      kind: 'found',
      status: 'open',
      title: 'Olive waxed canvas roll-top backpack',
      description:
        'Turned in an olive green waxed canvas roll-top backpack with tan leather straps left on Raidurg Metro Station Platform 2.',
      occurredAt: hoursAgoIso(6),
      location: { name: 'Raidurg Metro Station Platform 2', lat: 17.4422, lng: 78.3772 },
      photoUrl: EVIDENCE_PHOTOS.bag,
      photoAlt: 'Olive green waxed canvas roll-top backpack with tan leather buckle straps',
      contact: {
        name: 'Priya Menon',
        email: 'priya.menon@example.com',
        phone: '+91 98480 51890',
      },
      intake: {
        category: 'bag',
        brand: null,
        color: 'olive green',
        public_details: ['waxed canvas roll-top backpack', 'dual tan leather buckle straps'],
        hidden_details: [
          'White-and-navy enamel mountain peak pin on front left pocket',
          'Bright orange braided paracord pull with brass tip on right zipper',
          'Stitched rectangular brown leather label patch above side zipper',
        ],
      },
      createdAt: hoursAgoIso(5.7),
    },
    {
      id: 'found-umbrella-05',
      kind: 'found',
      status: 'open',
      title: 'Navy blue compact folding umbrella',
      description:
        'Left beside a window seating table inside Inorbit Mall Madhapur Atrium after an evening shower.',
      occurredAt: hoursAgoIso(11),
      location: { name: 'Inorbit Mall Madhapur Atrium', lat: 17.4344, lng: 78.3866 },
      photoUrl: EVIDENCE_PHOTOS.umbrella,
      photoAlt: 'Closed navy blue compact folding umbrella in matching sleeve on travertine table',
      contact: {
        name: 'Divya Subramanian',
        email: 'divya.subramanian@example.com',
        phone: '+91 98480 74211',
      },
      intake: {
        category: 'umbrella',
        brand: null,
        color: 'navy blue',
        public_details: ['matching navy cloth sleeve', 'compact folding canopy'],
        hidden_details: [
          'Carved dark walnut wooden handle',
          'Brushed silver collar band below the handle',
          'Navy-and-white striped elastic wrist strap with dark toggle',
        ],
      },
      createdAt: hoursAgoIso(10.8),
    },
    {
      id: 'found-headphones-06',
      kind: 'found',
      status: 'open',
      title: 'Matte silver over-ear wireless headphones',
      description:
        'Found matte silver over-ear wireless headphones resting on a shaded bench near KBR National Park Walkers Gate.',
      occurredAt: hoursAgoIso(15),
      location: { name: 'KBR National Park Walkers Gate', lat: 17.4248, lng: 78.4126 },
      photoUrl: EVIDENCE_PHOTOS.headphones,
      photoAlt: 'Matte silver over-ear wireless headphones on stone desk',
      contact: {
        name: 'Nikhil Patel',
        email: 'nikhil.patel@example.com',
        phone: '+91 98480 63477',
      },
      intake: {
        category: 'headphones',
        brand: 'Sony',
        color: 'matte silver',
        public_details: ['over-ear matte silver shell', 'dark charcoal ear cushions'],
        hidden_details: [
          'Model code WH-1000XM4 printed on headband arm',
          'Circular ring-shaped scuff mark on outer right earcup',
          'Coiled dark grey braided 3.5mm audio cable with gold plug kept alongside',
        ],
      },
      createdAt: hoursAgoIso(14.5),
    },
  ];

  const demoLostPhone: ItemReport = {
    id: 'lost-phone-demo-01',
    kind: 'lost',
    status: 'open',
    title: 'Black smartphone in clear case',
    description:
      'Dropped my matte black smartphone in a clear protective silicone case while walking along Durgam Cheruvu Cable Bridge Park.',
    occurredAt: hoursAgoIso(6),
    location: { name: 'Durgam Cheruvu Lakefront Promenade', lat: 17.4321, lng: 78.3889 },
    photoUrl: EVIDENCE_PHOTOS.phone,
    photoAlt: 'Reference photo of black smartphone in transparent silicone case',
    contact: {
      name: 'Kavya Nair',
      email: 'kavya.nair@example.com',
      phone: '+91 98480 41902',
    },
    intake: {
      category: 'phone',
      brand: 'Apple',
      color: 'matte black',
      public_details: ['clear silicone protective case', 'triple camera bump'],
      hidden_details: [],
    },
    createdAt: hoursAgoIso(5.6),
  };

  const demoCase: DetectiveCase = {
    id: 'case-sh-201',
    caseNumber: 'SH-201',
    status: 'CANDIDATES_FOUND',
    lostReport: demoLostPhone,
    foundReport: foundItems[1],
    match: {
      id: foundItems[1].id,
      score: 93,
      distanceKm: 0.08,
      reasons_for: [
        'Same device category (phone), Apple triple-lens profile, and clear silicone case',
        'Found 1.0 hour after loss within 0.08 km along the Durgam Cheruvu lakefront path',
      ],
      reasons_against: [
        'Public lost description omits interior case marks — ownership must be confirmed via blind questions',
      ],
    },
    verification: null,
    handover: null,
    updatedAt: hoursAgoIso(4.7),
  };

  const notifications: CaseNotification[] = [
    {
      id: 'notif-seed-201-owner',
      caseId: demoCase.id,
      recipient: 'owner',
      title: 'Match pinned for Case SH-201 (93/100)',
      body: 'Matcher connected your lost smartphone report near Durgam Cheruvu to a found device 0.08 km away. Complete the 3 blind verification questions to unlock finder contact.',
      createdAt: hoursAgoIso(4.7),
      read: false,
      includesContact: false,
    },
    {
      id: 'notif-seed-201-finder',
      caseId: demoCase.id,
      recipient: 'finder',
      title: 'Potential owner matched on Case SH-201',
      body: 'A lost report matched your found smartphone (93/100). Your contact details remain hidden until the claimant passes ownership verification.',
      createdAt: hoursAgoIso(4.7),
      read: false,
      includesContact: false,
    },
  ];

  const timeline: AgentActivityEvent[] = [
    {
      id: 'evt-seed-1',
      caseId: demoCase.id,
      agent: 'Intake Agent',
      action: 'Catalogued found smartphone & sequestered 3 photo-only details',
      reasoning:
        'Extracted category: phone, brand: Apple, color: matte black. Held 3 private visual clues off the public board for ownership verification.',
      timestamp: hoursAgoIso(4.8),
      tone: 'neutral',
    },
    {
      id: 'evt-seed-2',
      caseId: demoCase.id,
      agent: 'Matcher Agent',
      action: 'Pinned red thread on Case SH-201 — strong match (93/100)',
      reasoning:
        'Passed hard filters (category: phone, found >= lost by 1.0h, Haversine 0.08 km <= 5 km, open status). Sent top candidate to Gemini for skeptical look-alike scoring.',
      scoreLabel: '93/100',
      timestamp: hoursAgoIso(4.75),
      tone: 'success',
    },
    {
      id: 'evt-seed-3',
      caseId: demoCase.id,
      agent: 'Notifier Agent',
      action: 'Notified owner & finder with finder contact redacted',
      reasoning:
        'Sent dual in-app alerts. Privacy gate remains closed until the deterministic decision engine records VERIFIED (>= 80%).',
      timestamp: hoursAgoIso(4.7),
      tone: 'neutral',
    },
  ];

  return {
    foundItems,
    lostItems: [demoLostPhone],
    cases: [demoCase],
    notifications,
    timeline,
  };
}
