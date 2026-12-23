// Копия базы:      node backup.js
// Восстановление:  node backup.js restore backups/файл.gz   (записи с тем же _id заменяются)
require('dotenv').config();
const fs = require('fs');
const zlib = require('zlib');
const readline = require('readline');
const mongoose = require('mongoose');
const { backupTo } = require('./storage');

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const [cmd, file] = process.argv.slice(2);
  if (cmd === 'restore') {
    const { EJSON } = mongoose.mongo.BSON;
    const lines = readline.createInterface({ input: fs.createReadStream(file).pipe(zlib.createGunzip()), crlfDelay: Infinity });
    let n = 0;
    for await (const line of lines) {
      const { c, d } = EJSON.parse(line, { relaxed: false });
      await mongoose.connection.db.collection(c).replaceOne({ _id: d._id }, d, { upsert: true });
      n++;
    }
    console.log('Восстановлено записей:', n);
  } else {
    fs.mkdirSync('backups', { recursive: true });
    const name = `backups/likeya-${new Date().toISOString().slice(0, 10)}.gz`;
    await backupTo(fs.createWriteStream(name));
    console.log('Готово:', name);
  }
  await mongoose.disconnect();
})().catch(e => { console.error(e); process.exit(1); });
