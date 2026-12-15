import p1 from '../assets/p1.png';
import p2 from '../assets/p2.png';
import p3 from '../assets/p3.png';
import p4 from '../assets/p4.png';
import p5 from '../assets/p5.png';
import p6 from '../assets/p6.png';
import p7 from '../assets/p7.png';
import p8 from '../assets/p8.png';
import dbFallback from './dbFallback.json';

export const products = Array.isArray(dbFallback?.products) ? dbFallback.products : [];

export const ageCards = [
  {
    id: '0-8',
    ageLabel: '0–8 years',
    tagline: 'Cute & Comfortable',
    bgColor: '#FFFBEB',
    accentColor: '#F5D77A',
    textColor: '#854D0E',
    image: 'https://images.unsplash.com/photo-1596870230751-ebdfce98ec42?auto=format&fit=crop&w=600&q=80'
  },
  {
    id: '9-12',
    ageLabel: '9–12 years',
    tagline: 'Stylish & Playful',
    bgColor: '#FDF2F8',
    accentColor: '#E9A6C5',
    textColor: '#9D174D',
    image: 'https://images.unsplash.com/photo-1621786062536-4752b04f7b4c?auto=format&fit=crop&w=600&q=80'
  },
  {
    id: '13-16',
    ageLabel: '13–16 years',
    tagline: 'Trendy & Elegant',
    bgColor: '#F3E8FF',
    accentColor: '#D9B8E8',
    textColor: '#6B21A8',
    image: 'https://images.unsplash.com/photo-1617627143750-d86bc21e42bb?auto=format&fit=crop&w=600&q=80'
  }
];

export const collectionsList = [
  {
    id: 'festive',
    title: 'Festive Edit',
    tagline: 'Sparkling ethnic wear for Pujas & Diwalis',
    image: 'https://images.unsplash.com/photo-1621786062536-4752b04f7b4c?auto=format&fit=crop&w=800&q=80'
  },
  {
    id: 'wedding',
    title: 'Wedding Celebrations',
    tagline: 'Grand Sherwanis & Heavy Lehengas',
    image: 'https://images.unsplash.com/photo-1617627143750-d86bc21e42bb?auto=format&fit=crop&w=800&q=80'
  },
  {
    id: 'birthday',
    title: 'Birthday Specials',
    tagline: 'Playful Gowns & Dapper Kurta Sets',
    image: 'https://images.unsplash.com/photo-1518831959646-742c3a14ebf7?auto=format&fit=crop&w=800&q=80'
  },
  {
    id: 'sibling',
    title: 'Sibling Goals',
    tagline: 'Matching brother & sister coordinated outfits',
    image: 'https://images.unsplash.com/photo-1543269865-cbf427effbad?auto=format&fit=crop&w=800&q=80'
  }
];

export const categoriesList = [
  { name: 'Lehenga Choli', category: 'Girls', image: p1 },
  { name: 'Kurta Sets', category: 'Boys', image: p4 },
  { name: 'Sharara Sets', category: 'Girls', image: p6 },
  { name: 'Anarkali', category: 'Girls', image: p5 },
  { name: 'Ethnic Gowns', category: 'Girls', image: p3 },
  { name: 'Nehru Jackets', category: 'Boys', image: p7 },
  { name: 'Sibling Sets', category: 'Siblings', image: p8 },
  { name: 'Girls Dresses', category: 'Girls', image: p2 }
];

export const parentReviews = [
  {
    id: 1,
    name: 'Priya S.',
    city: 'Delhi',
    rating: 5,
    avatar: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=120&q=80',
    comment: 'The lehenga looked absolutely beautiful on my daughter. The fabric and finishing were excellent.',
    outfit: 'Floral Orange Lehenga Choli',
    outfitImage: p1
  },
  {
    id: 2,
    name: 'Neha M.',
    city: 'Mumbai',
    rating: 5,
    avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=120&q=80',
    comment: 'Beautiful outfit and exactly as shown in the pictures. My son looked so handsome!',
    outfit: 'Blue Ethnic Kurta Set',
    outfitImage: p4
  },
  {
    id: 3,
    name: 'Anjali T.',
    city: 'Bangalore',
    rating: 5,
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=120&q=80',
    comment: 'Great quality and comfortable for kids. Will definitely shop again!',
    outfit: 'Pastel Pink Party Gown',
    outfitImage: p2
  },
  {
    id: 4,
    name: 'Ritika K.',
    city: 'Pune',
    rating: 5,
    avatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=120&q=80',
    comment: 'Loved the matching set for my both kids. Perfect for festivals!',
    outfit: 'Sibling Goals Co-ords',
    outfitImage: p8
  }
];

export const faqs = [
  {
    id: 1,
    category: 'Sizing & Fit',
    q: 'How do I pick the right size for my child?',
    a: 'We provide an age-based sizing chart on every product detail page. Our kids ethnic wear features comfortable tailored stitching and elasticated waistbands so your child stays comfortable all day.'
  },
  {
    id: 2,
    category: 'Fabric & Comfort',
    q: 'Are the fabrics skin-friendly for sensitive kids skin?',
    a: 'Yes, 100%! All Tohay Kids outfits are crafted with 100% soft breathable cotton lining inside. Heavy embroideries and seams never touch your child’s delicate skin, ensuring zero itching or irritation.'
  },
  {
    id: 3,
    category: 'Shipping & Delivery',
    q: 'What is the delivery timeline?',
    a: 'Standard delivery takes 3 to 5 business days across India. Real-time SMS and WhatsApp tracking updates are sent once your parcel is dispatched.'
  },
  {
    id: 4,
    category: 'Payments',
    q: 'What payment methods do you accept?',
    a: 'We accept 100% secure online payments via UPI (Google Pay, PhonePe, Paytm), Credit & Debit Cards (Visa, Mastercard, RuPay), Net Banking, and Wallets through Razorpay.'
  },
  {
    id: 5,
    category: 'Returns & Exchange',
    q: 'What is your return & exchange policy?',
    a: 'We offer a 7-day easy return & exchange policy. If the size doesn’t fit or you need a different color, you can request a pickup right from your Account dashboard.'
  },
  {
    id: 6,
    category: 'Wash Care',
    q: 'How should I wash and care for ethnic outfits?',
    a: 'For silk lehengas, sherwanis, and heavily embellished festive wear, dry cleaning is recommended. Cotton kurtas and tunic sets can be gently hand-washed in cold water.'
  }
];
