/**
 * Marketing › Company: posts about Alpha Premier Realty itself. Each has three
 * captions to pick from, and the words its posters use: a headline (words in
 * *stars* are gold), a line under it, and a photo. The first is the post the
 * team shared; the rest are written in the same voice.
 */

export type CaptionStyle = 'story' | 'short' | 'list';

export const CAPTION_STYLES: readonly { key: CaptionStyle; label: string; hint: string }[] = [
  { key: 'story', label: 'Story', hint: 'A few lines on why it matters.' },
  { key: 'short', label: 'Short', hint: 'Two lines and the email.' },
  { key: 'list', label: 'List', hint: 'What we offer, one per line.' },
];

export interface CompanyPost {
  readonly key: string;
  /** On the switch: a word or two. */
  topic: string;
  /** On the posters. Words in *stars* are gold. */
  headline: string;
  /** The line under the headline. */
  sub: string;
  /** After the headline, on the caption's first line. */
  emoji: string;
  /** The words to post, hashtags and all, in three versions. */
  captions: Record<CaptionStyle, string>;
  photo: string;
}

export const COMPANY_EMAIL = 'realty@alphapremiergroup.com';

const ASK = 'Message us or email realty@alphapremiergroup.com.';
const ALL = '🏙️ Condos\n🏡 House and lots\n🏢 Office spaces\n🏬 Commercial spaces\n📦 Warehouses';

export const COMPANY_POSTS: readonly CompanyPost[] = [
  {
    key: 'next-address',
    topic: 'Next address',
    emoji: '🏡',
    headline: 'Every listing is someone’s *next address.*',
    sub: 'Post it like it matters. To someone, it does.',
    captions: {
      story: `Every listing is someone’s next address. 🏡\n\nBehind every property we post is a family looking for a home, a business ready to grow, or someone starting fresh. That’s why we post every listing with care.\n\nLooking for a condo, house and lot, office space, commercial space or warehouse? ${ASK}\n\n#AlphaPremierRealty #RealEstatePH #PropertyForSale #ForLease #NextAddress`,
      short: `Every listing is someone’s next address. 🏡 Yours could be one message away.\n\n${ASK}\n\n#AlphaPremierRealty #RealEstatePH #NextAddress`,
      list: `Every listing is someone’s next address. 🏡\n\nWhat are you looking for?\n${ALL}\n\nTell us what you need. ${ASK}\n\n#AlphaPremierRealty #RealEstatePH #PropertyForSale #ForLease #NextAddress`,
    },
    photo: 'coworking-wide',
  },
  {
    key: 'open-doors',
    topic: 'Open doors',
    emoji: '🔑',
    headline: 'We don’t just list properties. We *open doors.*',
    sub: 'From the first viewing to the day you get the keys.',
    captions: {
      story: `We don’t just list properties. We open doors. 🔑\n\nFinding the right place takes more than a photo and a price. We walk with you through every step, from the first viewing to the day you get the keys.\n\nReady to find your next place? ${ASK}\n\n#AlphaPremierRealty #RealEstatePH #PropertyForSale #ForLease #OpenDoors`,
      short: `We don’t just list properties. We open doors. 🔑\n\nReady when you are. ${ASK}\n\n#AlphaPremierRealty #RealEstatePH #OpenDoors`,
      list: `We don’t just list properties. We open doors. 🔑\n\nHow we help:\n✅ We find options that fit your budget\n✅ We set up the viewings\n✅ We answer every question along the way\n✅ We stay with you until you get the keys\n\n${ASK}\n\n#AlphaPremierRealty #RealEstatePH #PropertyForSale #ForLease #OpenDoors`,
    },
    photo: 'reception',
  },
  {
    key: 'room-to-grow',
    topic: 'Room to grow',
    emoji: '🏢',
    headline: 'Your business deserves *room to grow.*',
    sub: 'Office, commercial and warehouse space, ready when you are.',
    captions: {
      story: `Your business deserves room to grow. 🏢\n\nOpening your first office, moving to a bigger space, or looking for a warehouse for your stock? We’ll help you find a space that fits the way you work.\n\nLooking for office space, commercial space or a warehouse? ${ASK}\n\n#AlphaPremierRealty #OfficeSpace #CommercialSpace #Warehouse #ForLease`,
      short: `Your business deserves room to grow. 🏢 Let’s find the space for it.\n\n${ASK}\n\n#AlphaPremierRealty #OfficeSpace #ForLease`,
      list: `Your business deserves room to grow. 🏢\n\nSpaces for every stage:\n🏢 Office spaces for your team\n🏬 Commercial spaces for your store\n📦 Warehouses for your stock\n\nTell us the size, the area and your budget. ${ASK}\n\n#AlphaPremierRealty #OfficeSpace #CommercialSpace #Warehouse #ForLease`,
    },
    photo: 'boardroom-wide',
  },
  {
    key: 'next-chapter',
    topic: 'Next chapter',
    emoji: '🏡',
    headline: 'Home is where your *next chapter* begins.',
    sub: 'Condos and house and lots for every stage of life.',
    captions: {
      story: `Home is where your next chapter begins. 🏡\n\nA first condo, a bigger house for a growing family, or a quieter place to settle down. Every stage of life deserves the right home.\n\nLooking for a condo or a house and lot? ${ASK}\n\n#AlphaPremierRealty #RealEstatePH #Condo #HouseAndLot #NextChapter`,
      short: `Home is where your next chapter begins. 🏡 Let’s find where yours starts.\n\n${ASK}\n\n#AlphaPremierRealty #Condo #HouseAndLot`,
      list: `Home is where your next chapter begins. 🏡\n\nWhich chapter are you on?\n🔑 Your first place\n👨‍👩‍👧 A bigger home for the family\n🌿 A quieter place to settle down\n\nWe have condos and house and lots for each one. ${ASK}\n\n#AlphaPremierRealty #RealEstatePH #Condo #HouseAndLot #NextChapter`,
    },
    photo: 'ceo-office',
  },
  {
    key: 'good-hands',
    topic: 'For owners',
    emoji: '🤝',
    headline: 'Your property, *in good hands.*',
    sub: 'List with us. We’ll take care of the rest.',
    captions: {
      story: `Your property, in good hands. 🤝\n\nThinking of selling or leasing out your property? We’ll post it with care and answer every inquiry, so you don’t have to.\n\nMessage us or email realty@alphapremiergroup.com to list your property with us.\n\n#AlphaPremierRealty #ListWithUs #PropertyForSale #ForLease #RealEstatePH`,
      short: `Selling or leasing out your property? 🤝 List it with us and we’ll take care of the rest.\n\n${ASK}\n\n#AlphaPremierRealty #ListWithUs #RealEstatePH`,
      list: `Your property, in good hands. 🤝\n\nWhen you list with us:\n📸 We post it with care\n💬 We answer every inquiry\n🗓️ We set up the viewings\n📝 We keep you updated\n\n${ASK}\n\n#AlphaPremierRealty #ListWithUs #PropertyForSale #ForLease #RealEstatePH`,
    },
    photo: 'prestige-boardroom',
  },
  {
    key: 'lets-talk',
    topic: 'Let’s talk',
    emoji: '💬',
    headline: 'Looking for space? *Let’s talk.*',
    sub: 'Condos · House and lots · Offices · Commercial · Warehouses',
    captions: {
      story: `Looking for space? Let’s talk. 💬\n\nTell us what you need, where, and your budget, and we’ll send you options that fit.\n\nCondos, house and lots, office spaces, commercial spaces and warehouses. ${ASK}\n\n#AlphaPremierRealty #RealEstatePH #PropertyForSale #ForLease #LetsTalk`,
      short: `Looking for space? Let’s talk. 💬 Tell us what you need and we’ll send you options.\n\n${ASK}\n\n#AlphaPremierRealty #RealEstatePH #LetsTalk`,
      list: `Looking for space? Let’s talk. 💬\n\nSend us three things:\n1️⃣ What kind of space\n2️⃣ Where\n3️⃣ Your budget\n\nWe’ll send you options that fit. ${ASK}\n\n#AlphaPremierRealty #RealEstatePH #PropertyForSale #ForLease #LetsTalk`,
    },
    photo: 'access-coworking',
  },
  {
    key: 'real-people',
    topic: 'Real people',
    emoji: '🤝',
    headline: 'Real people. *Real listings.*',
    sub: 'A real person answers every message.',
    captions: {
      story: `Real people. Real listings. 🤝\n\nWhen you message us, a real person from our team answers. We’ll tell you what we know about the property, and if we don’t know, we’ll find out.\n\nGot a question about a listing? ${ASK}\n\n#AlphaPremierRealty #RealEstatePH #PropertyForSale #ForLease #RealPeople`,
      short: `Real people. Real listings. 🤝 A real person answers every message.\n\n${ASK}\n\n#AlphaPremierRealty #RealEstatePH #RealPeople`,
      list: `Real people. Real listings. 🤝\n\nWhat you can expect from us:\n💬 A real person answers your message\n📋 Straight answers about each property\n🔎 If we don’t know, we find out\n\n${ASK}\n\n#AlphaPremierRealty #RealEstatePH #PropertyForSale #ForLease #RealPeople`,
    },
    photo: 'boardroom-wide',
  },
  {
    key: 'first-home',
    topic: 'First home',
    emoji: '🔑',
    headline: 'Your first home *starts here.*',
    sub: 'New to buying? We’ll walk you through every step.',
    captions: {
      story: `Your first home starts here. 🔑\n\nBuying for the first time can feel like a lot. Where do you start, what do you need, what can you afford? Ask us. We’ll walk you through every step, one at a time.\n\nLooking for your first condo or house and lot? ${ASK}\n\n#AlphaPremierRealty #FirstHome #Condo #HouseAndLot #RealEstatePH`,
      short: `Your first home starts here. 🔑 New to buying? We’ll walk you through it.\n\n${ASK}\n\n#AlphaPremierRealty #FirstHome #RealEstatePH`,
      list: `Your first home starts here. 🔑\n\nNot sure where to begin? We’ll help you:\n💰 Know what you can afford\n🏙️ Find condos and house and lots that fit\n🗓️ Set up the viewings\n📝 Understand the papers\n\n${ASK}\n\n#AlphaPremierRealty #FirstHome #Condo #HouseAndLot #RealEstatePH`,
    },
    photo: 'ceo-office',
  },
  {
    key: 'long-game',
    topic: 'Investors',
    emoji: '📈',
    headline: 'Property is a *long game.*',
    sub: 'Condos and commercial spaces that keep working for you.',
    captions: {
      story: `Property is a long game. 📈\n\nA condo you can rent out. A commercial space that earns while you work. The right property keeps working for you for years.\n\nLooking for a property to invest in? ${ASK}\n\n#AlphaPremierRealty #PropertyInvestment #Condo #CommercialSpace #RealEstatePH`,
      short: `Property is a long game. 📈 Let’s find one that keeps working for you.\n\n${ASK}\n\n#AlphaPremierRealty #PropertyInvestment #RealEstatePH`,
      list: `Property is a long game. 📈\n\nProperties that can work for you:\n🏙️ Condos you can rent out\n🏬 Commercial spaces\n📦 Warehouses\n\nTell us your budget and we’ll send you options. ${ASK}\n\n#AlphaPremierRealty #PropertyInvestment #Condo #CommercialSpace #RealEstatePH`,
    },
    photo: 'alpha-office-c',
  },
  {
    key: 'viewing',
    topic: 'Viewings',
    emoji: '👀',
    headline: 'Seeing is *believing.*',
    sub: 'Book a viewing. We’ll show you around.',
    captions: {
      story: `Seeing is believing. 👀\n\nPhotos only show so much. Come see the place for yourself: the light, the space, the neighborhood. Pick a day and we’ll show you around.\n\nWant to see a property? ${ASK}\n\n#AlphaPremierRealty #RealEstatePH #PropertyViewing #PropertyForSale #ForLease`,
      short: `Seeing is believing. 👀 Book a viewing and we’ll show you around.\n\n${ASK}\n\n#AlphaPremierRealty #PropertyViewing #RealEstatePH`,
      list: `Seeing is believing. 👀\n\nBooking a viewing is easy:\n1️⃣ Send us the listing you like\n2️⃣ Pick a day and time\n3️⃣ We’ll meet you there and show you around\n\n${ASK}\n\n#AlphaPremierRealty #RealEstatePH #PropertyViewing #PropertyForSale #ForLease`,
    },
    photo: 'coworking-sign',
  },
  {
    key: 'ask-us',
    topic: 'Ask us',
    emoji: '💬',
    headline: 'No question is *too small.*',
    sub: 'Ask us anything about buying or renting.',
    captions: {
      story: `No question is too small. 💬\n\nHow much is the down payment? Are pets allowed? Is parking included? Whatever you want to know about buying or renting, ask us. We’re happy to answer.\n\n${ASK}\n\n#AlphaPremierRealty #RealEstatePH #AskUs #PropertyForSale #ForLease`,
      short: `No question is too small. 💬 Ask us anything about buying or renting.\n\n${ASK}\n\n#AlphaPremierRealty #RealEstatePH #AskUs`,
      list: `No question is too small. 💬\n\nThings people often ask us:\n❓ How much is the down payment?\n❓ Are pets allowed?\n❓ Is parking included?\n❓ When can I move in?\n\nAsk us yours. ${ASK}\n\n#AlphaPremierRealty #RealEstatePH #AskUs #PropertyForSale #ForLease`,
    },
    photo: 'ceo-office',
  },
  {
    key: 'thank-you',
    topic: 'Thank you',
    emoji: '🙏',
    headline: 'Thank you for *trusting us.*',
    sub: 'To every client who found their next place with us.',
    captions: {
      story: `Thank you for trusting us. 🙏\n\nTo every client who found a home, an office or a space for their business with us: thank you. You’re the reason we post every listing with care.\n\nLooking for your next place? ${ASK}\n\n#AlphaPremierRealty #ThankYou #RealEstatePH #PropertyForSale #ForLease`,
      short: `Thank you for trusting us. 🙏 To every client who found their next place with us.\n\n${ASK}\n\n#AlphaPremierRealty #ThankYou #RealEstatePH`,
      list: `Thank you for trusting us. 🙏\n\nTo everyone who found with us:\n🏡 A home for their family\n🏢 An office for their team\n🏬 A space for their business\n\nWe’re here for your next one too. ${ASK}\n\n#AlphaPremierRealty #ThankYou #RealEstatePH #PropertyForSale #ForLease`,
    },
    photo: 'reception',
  },
];
