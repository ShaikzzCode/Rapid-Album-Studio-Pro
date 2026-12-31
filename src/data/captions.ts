export interface CaptionCategory {
  id: string;
  label: string;
  captions: string[];
}

/**
 * Exact caption categories and entries ported from Rapid Album.jsx.
 */
export const CAPTION_CATEGORIES: CaptionCategory[] = [
  {
    id: 'wedding',
    label: 'Wedding',
    captions: [
      'Best Day',
      'Best Moments',
      'Beautiful Day',
      'The Couple',
      'Wedding',
      'The Wedding',
      'Forever Begins Today',
      'Tied with Love',
      'Two Hearts, One Story',
      'A Promise Made',
      'You & Me',
      'Always',
      'Whispers of Love',
      'Timeless Union',
      'Eternal Embrace',
      'In Bloom Together',
      '#ForeverUs',
      '#Forever',
      'A Day to Remember',
      'Two souls, one heart. 💍',
      "Forever starts today – let's celebrate love!",
      'Love in full bloom on this magical day. 🌸',
      'Wedding vibes: Pure joy and endless romance.',
      'Cheers to the couple who found their perfect match!',
      'A day of dreams coming true. 💕',
    ],
  },
  {
    id: 'engagement',
    label: 'Engagement',
    captions: [
      'Engaged and in love!',
      'Two hearts united',
      'The beginning of forever',
      'A spark that lights up life',
      'Sealed with a kiss 💍',
      'The ring says it all',
      'Our adventure begins',
      'Together is a beautiful place to be',
    ],
  },
  {
    id: 'seemantham',
    label: 'Seemantham',
    captions: [
      'Blessings on this special day',
      'A joyful celebration',
      'Traditions and love',
      'Family ties that strengthen',
      'A beautiful beginning',
      'Cherished moments ahead',
    ],
  },
  {
    id: 'half_saree',
    label: 'Half Saree',
    captions: [
      'Grace and elegance',
      'A radiant glow',
      'A celebration of tradition',
      'Youthful charm and beauty',
      'Wrapped in silk and smiles',
      'Moments to treasure forever',
    ],
  },
  {
    id: 'birthday',
    label: 'Birthday',
    captions: [
      'Happy Birthday!',
      'Celebrate your special day',
      'Wishing you joy and love',
      'Another year wiser',
      'May all your dreams come true',
      'Cheers to more adventures',
    ],
  },
];
