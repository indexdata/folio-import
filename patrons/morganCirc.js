const readline = require('readline');
const fs = require('fs');
const path = require('path');
const { parse } = require('csv-parse/sync');
let uuid;
try {
  uuid = require('uuid/v5');
} catch (e) {
  const { v5 } = require('uuid');
  uuid = v5;
}

const ns = 'a8b3bbd8-dee6-4607-9835-ec252a7f7706';
let inFile = process.argv[2];

const files = {
  co: 'checkouts',
  ia: 'inactive-checkouts',
  er: 'errors'
};

const rfiles = {
  users: 'users.jsonl',
  items: 'items.jsonl',
  sp: 'service-points.jsonl'
}

const writeOut = (fileName, data) => {
  let line = JSON.stringify(data) + "\n";
  fs.writeFileSync(fileName, line, { flag: 'a' });
}

const parseDate = (date) => {
  let out = '';
  try {
    out = new Date(date).toISOString();
  } catch (e) {
    console.log(e);
  }
  return(out);
}

(async () => {
  try {
    if (!inFile) throw 'Usage: node morganCirc.js <circ_csv_file>';
    if (!fs.existsSync(inFile)) throw `Can't find user file: ${inFile}!`;
    let dir = path.dirname(inFile);

    for (let f in files) {
      let path = `${dir}/${files[f]}.jsonl`;
      if (fs.existsSync(path)) fs.unlinkSync(path);
      files[f] = path;
    }
    // throw(files);

    const data = {};
    const imap = {};
    const umap = {};
    for (let f in rfiles) {
      data[f] = {};
      let fn = `${dir}/${rfiles[f]}`;
      console.log(`INFO Reading ${fn}`);
      let fileStream = fs.createReadStream(fn);
      let rl = readline.createInterface({
        input: fileStream,
        crlfDelay: Infinity
      });
      let tt = 0;
      for await (let line of rl) {
        let j = JSON.parse(line);
        tt++;
        if (f === 'users') {
          let k = j.externalSystemId;
          if (!k) k = (j.barcode) ? j.barcode.replace(/^PAT/, '') : '';
          if (k) umap[k] = { bc: j.barcode, active: j.active, expirationDate: j.expirationDate };
        } else if (j.code) {
          data[f][j.code] = j.id;
          if (j.name) data[f][j.name] = j.id;
        } else if (f === 'items') {
          imap[j.hrid] = j.barcode;
        }
      }
      console.log(`INFO ${f} mapped:`, tt);
    }
    // throw(umap);
    // throw(imap);

    let csv = fs.readFileSync(inFile, {encoding: 'utf8'});
    inRecs = parse(csv, {
      columns: true,
      skip_empty_lines: true,
      relax_column_count: true,
      quote: '"',
      bom: true
    })
    // throw(inRecs);

    const today = new Date().valueOf();

    let spId = data.sp['Reading Room'];
    // throw(spId);

    const ttl = { count: 0, checkouts: 0, inactives: 0, errors: 0}
    for (let x = 0; x < inRecs.length; x++) {
      ttl.count++;
      let r = inRecs[x];
      if (process.env.DEBUG) console.log(r);
      let pnum = r.PatronID;
      let user = umap[pnum];
      let ubc = (user) ? user.bc : '';
      let iid = r['Item ID'];
      let ibc = imap[iid];
      let ld = r.Charged;
      let dd = r.Discharged;
      if (!ubc) {
        console.log(`ERROR Patron barcode not found for ${pnum}`);
        ttl.errors++;
        writeOut(files.er, r);
        continue;
      }
      if (!ibc) {
        console.log(`ERROR Item barcode not found in line ${ttl.count}`);
        ttl.errors++;
        writeOut(files.er, r);
        continue;
      }
      if (user) {
        console.log(user);
        let exp = user.expirationDate; 
        let ldStr = parseDate(ld);
        let ddStr = parseDate(dd);
        if (!ddStr) {
          console.log(`ERROR Invalid dueDate "${dd}"`);
          ttl.errors++;
          writeOut(files.er, r);
          continue;
        } else {
          ddStr = ddStr.replace(/T.+/, 'T23:59:59.000Z');
        }
        if (!ldStr) {
          console.log(`ERROR Invalid loanDate "${ld}"`);
          ttl.errors++;
          writeOut(files.er, r);
          continue;
        }
        let co = {
          userBarcode: ubc,
          itemBarcode: ibc,
          loanDate: ldStr,
          dueDate: ddStr,
          servicePointId: spId
        }
        if (exp) co.expirationDate = exp;
        if (process.env.DEBUG) console.log(co);
        writeOut(files.co, co);
        ttl.checkouts++;
        if (!user.active) {
          writeOut(files.ia, co);
          ttl.inactives++;
        }
      } else {
        console.log(`ERROR user not found with barcode "${ubc}" (${pnum})`);
        ttl.errors++;
        writeOut(files.er, r);
      }
    } 

    const t = (new Date().valueOf() - today) / 1000;
    console.log('------------');
    console.log('Finished!');
    for (let k in ttl) {
      console.log(k, ttl[k]);
    }
    
  } catch (e) {
    console.log(e);
  }
})();
