import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendRoot = path.resolve(__dirname, '..');
const backendRoot = path.resolve(frontendRoot, '..', 'toha_backend');
const backendEnvPath = path.join(backendRoot, '.env');

function readMongoUri() {
  if (process.env.MONGODB_URI) {
    return process.env.MONGODB_URI.trim();
  }
  if (!fs.existsSync(backendEnvPath)) {
    throw new Error(`Unable to locate backend .env at ${backendEnvPath}`);
  }
  const envContent = fs.readFileSync(backendEnvPath, 'utf8');
  const match = envContent.match(/^MONGODB_URI=(.*)$/m);
  if (!match) {
    throw new Error('MONGODB_URI is not set in backend .env');
  }
  return match[1].trim().replace(/^['"]|['"]$/g, '');
}

function sanitizeDoc(doc) {
  if (!doc || typeof doc !== 'object') return doc;
  const clone = { ...doc };
  delete clone.__v;
  if (clone._id && typeof clone._id !== 'string') {
    clone._id = String(clone._id);
  }
  return clone;
}

async function main() {
  const uri = readMongoUri();
  const require = createRequire(import.meta.url);
  const { MongoClient } = require(path.join(backendRoot, 'node_modules', 'mongodb'));

  const client = new MongoClient(uri);
  await client.connect();

  try {
    const db = client.db();

    const [productsRaw, bannersRaw, categoriesRaw, genderCardsRaw, settingsRaw] =
      await Promise.all([
        db
          .collection('products')
          .find({ isActive: { $ne: false } })
          .sort({ createdAt: -1 })
          .limit(100)
          .toArray(),
        db
          .collection('banners')
          .find({})
          .sort({ displayOrder: 1, createdAt: -1 })
          .toArray(),
        db.collection('categories').find({}).sort({ name: 1 }).toArray(),
        db.collection('gendercards').find({}).toArray(),
        db.collection('storesettings').findOne({}),
      ]);

    const snapshot = {
      exportedAt: new Date().toISOString(),
      products: productsRaw.map(sanitizeDoc),
      banners: bannersRaw.map(sanitizeDoc),
      categories: categoriesRaw.map(sanitizeDoc),
      genderCards: genderCardsRaw.map(sanitizeDoc),
      settings: settingsRaw
        ? {
            freeShippingThreshold: settingsRaw.freeShippingThreshold ?? 1499,
            standardShippingFee: settingsRaw.standardShippingFee ?? 99,
            gstTaxRate: settingsRaw.gstTaxRate ?? 5,
          }
        : {
            freeShippingThreshold: 1499,
            standardShippingFee: 99,
            gstTaxRate: 5,
          },
    };

    const targetPath = path.join(frontendRoot, 'src', 'data', 'dbFallback.json');
    fs.writeFileSync(targetPath, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');

    console.log(
      `Synced MongoDB fallback -> ${path.relative(frontendRoot, targetPath)} ` +
        `(products=${snapshot.products.length}, banners=${snapshot.banners.length}, categories=${snapshot.categories.length}, genderCards=${snapshot.genderCards.length})`,
    );
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error('Fallback snapshot sync failed:', err?.message || err);
  process.exit(1);
});
