import fs from 'fs';
import path from 'path';
import { v5 as uuid } from 'uuid';
import readline from 'readline';
import { parse } from 'csv-parse/sync';

let sl = false;
for (let x = 0; x < process.argv.length; x++) {
  let a = process.argv[x];
  if (a === '-s') {
    sl = true;
    process.argv.splice(x, 1);
    x++;
  }
}
let confFile = process.argv[2];
let mfhdFile = process.argv[3];
let refDir;
let ns;
const refData = {};
const tsvMap = {};
const suppMap = {};
const outs = {};
const dbug = process.env.DEBUG || '';

const tsvCols = {
  locations: [1, 4],
  mtypes: [0, 1],
  statuses: [1, 4],
  statisticalCodes: [1, 4]
};

const elRelMap = {
  '0':'Resource',
  '1':'Version of resource',
  '2':'Related resource',
  '3':'No information provided',
  '8':'No display constant generated'
};

const illMap = {
  a: 'Will lend',
  b: 'Will not lend',
  c: 'Will lend hard copy only',
  l: 'Limited lending policy',
  u: 'Unknown lending policy'
}

const files = {
  holdings: 1,
  items: 1,
  rel: 1,
  bwp: 1
};

const cnTypeMap = {
  '0': '95467209-6d7b-468b-94df-0f5d7ad2747d',
  '1': '03dd64d0-5626-4ecd-8ece-4531e0069f35',
  '2': '054d460d-d6b9-4469-9e37-7a78a2266655',
  '3': 'fc388041-6cd0-4806-8a74-ebe3b9ab4c6e',
  '4': '28927d76-e097-4f63-8510-e56f2b7a3ad0',
  '5': '5ba6b62e-6858-490a-8102-5b1369873835',
  '6': 'cd70562c-dd0b-42f6-aa80-ce803d24d4a1',
  '7': '827a2b64-cbf5-4296-8545-130876e4dfc0',
  '8': '6caca63e-5651-4db6-9247-3205156e9699'
}

const inotes = {
};

const writeOut = (outStream, data, notJson, newLineChar) => {
  let nl = newLineChar || '';
  let dataStr = (notJson !== undefined && notJson) ? data + nl: JSON.stringify(data) + '\n';
  outStream.write(dataStr, 'utf8');
};

const makeNote = function (text, type, staffOnly) {
  if (!type) throw new Error('Note type not found');
  const out = {
    note: text,
    holdingsNoteTypeId: type,
    staffOnly: staffOnly
  };
  return out;
}

const makeItemNote = function (text, type, staffOnly) {
  if (!type) throw new Error('Note type not found');
  const out = {
    note: text,
    itemNoteTypeId: type,
    staffOnly: staffOnly
  };
  return out;
}

try {
  if (!mfhdFile) { throw "Usage: node holdingsItems-morgan.js <conf_file> <mfhd_jsonl_file>" }
  let confDir = path.dirname(confFile);
  let confData = fs.readFileSync(confFile, { encoding: 'utf8' });
  let conf = JSON.parse(confData);
  ns = conf.nameSpace;
  refDir = conf.refDir.replace(/^\./, confDir);
  let prefix = '';
  let hprefix = '';
  let iprefix = '';
  let wdir = path.dirname(mfhdFile);
  let fn = path.basename(mfhdFile, '.jsonl');
  let csvFile = wdir + '/hsup.csv';
  let outBase = wdir + '/' + fn;
  for (let f in files) {
    let p = (f === 'err') ? outBase + '-' + f + '.mrc' : (f === 'idmap') ? outBase + '.map' : outBase + '-' + f + '.jsonl';
    files[f] = p;
    if (fs.existsSync(p)) fs.unlinkSync(p);
    outs[f] = fs.createWriteStream(p)
  }

  // map ref data
  let refFiles = fs.readdirSync(refDir);
  refFiles.forEach(f => {
    let fullPath = refDir + '/' + f;
    try {
      let rd = fs.readFileSync(fullPath, { encoding: 'utf8'});
      let robj = JSON.parse(rd);
      delete robj.totalRecords;
      let props = Object.keys(robj);
      let prop = props[0];
      robj[prop].forEach(p => {
        if (!refData[prop]) refData[prop] = {};
        if (p.code) {
          refData[prop][p.code] = p.id;
        } 
        if (p.name) {
          refData[prop][p.name] = p.id;
        }
      });
    } catch {}
  });
  // throw(refData);

  // create tsv map
  let tsvDir = conf.tsvDir || conf.refDir;
  if (tsvDir) {
    let tsvFiles = fs.readdirSync(tsvDir);
    tsvFiles.forEach(f => {
      if (f.match(/\.tsv$/)) {
        let prop = f.replace(/\.tsv/, '');
        let cols = tsvCols[prop];
        tsvMap[prop] = {}
        let tpath = tsvDir + '/' + f;
        let dat = fs.readFileSync(tpath, { encoding: 'utf8' });
        dat.split(/\n/).forEach(l => {
          let c = l.split(/\t/);
          let k = c[cols[0]].trim();
          let v = c[cols[1]];
          v = v.trim();
          if (prop === 'statuses') {
            v = v.substring(0, 1) + v.substring(1).toLowerCase();
            v = (v.match(/Checked out|damaged|Aged|Paged/)) ? 'Available' : v;
          }
          tsvMap[prop][k] = (refData[prop]) ? refData[prop][v] : (prop === 'statuses') ? v : '';
        });
      }
    });
  }
  // throw(tsvMap.mtypes);
  
  const instMap = {};
  if (conf.makeInstMap) {
    let mfn = fn.replace(/^(.+)-.+/, wdir + '/$1.map');
    let fileStream = fs.createReadStream(mfn);
    let rl = readline.createInterface({
      input: fileStream,
      crlfDelay: Infinity
    });
    console.log(`INFO Creating instance map from ${mfn}...`);
    for await (let line of rl) {
      let c = line.split(/\|/);
      let k = c[0];
      let bid = k;
      instMap[k] = { id: c[1], ea: c[5], blvl: c[4], type: c[6], bibId: bid };
    }
  }
  // throw(instMap);

  const fstream = fs.createReadStream(csvFile);
  let rl = readline.createInterface({
    input: fstream,
    crlfDelay: Infinity
  });
  const suppMap = {};
  let clc = 0;
  let head;
  console.log(`INFO Creating suppression map from ${csvFile}...`);
  for await (let line of rl) {
    clc++;
    line = line.replace(/\uFEFF/, '');
    let c = line.split(/, */);
    if (clc === 1) {
      head = c;
    } else {
      let obj = {};
      c.forEach((d, e) => {
        let k = head[e];
        obj[k] = d;
      });
      let su = (obj.SUPPRESS_IN_OPAC === 'Y' || obj['MFHD_MASTER.SUPPRESS_IN_OPAC'] === 'Y') ? true : false;
      if (su) suppMap[obj['MFHD_ID']] = su ;
    }
  }
  // throw(suppMap);

  for (let k in cnTypeMap) {
    let t = cnTypeMap[k];
    let e = refData.callNumberTypes;
    if (!e) {
      throw new Error(`Call number type not found in RefData for id ${t}`);
    }
  }

  const items = {};
  const itemFile = wdir + '/items.csv';
  let csv = fs.readFileSync(itemFile, { encoding: 'utf8' });
  let rawItems = parse(csv, {
    columns: true,
    skip_empty_lines: true,
    bom: true
  });
  console.log(`INFO parsing items from ${itemFile}...`);
  rawItems.forEach(r => {
    let mid = r.MFHD_ID;
    delete r.MFHD_ID;
    if (!items[mid]) items[mid] = [];
    items[mid].push(r);
  });
  // throw(items);

  let ttl = {
    count: 0,
    holdings: 0,
    items: 0,
    boundwiths: 0,
    relationships: 0,
    holdingsErr: 0,
    itemErr: 0
  }

  let start = new Date().valueOf();

  const showStats = () => {
    let now = new Date().valueOf();
    let t = (now - start) / 1000;
    console.log('--------------------');
    ttl['time (secs)'] = t;
    if (t > 60) ttl['time (mins)'] = t / 60;
    for (let x in ttl) {
      let l = x.substring(0,1).toUpperCase() + x.substring(1);
      l = l.padEnd(14);
      let n = ttl[x].toString().padStart(8);
      console.log(l, ':', n);
    }
  }
  const bcseen = {};
  const occ = {};
  const iseen = {}

  const makeItems = (r, holdings, inst, leader) => {
    if (dbug === 'i') console.log(r);
    let ihrid = r.ITEM_ID;
    let lt = 'Available';
    if (ihrid && !iseen[ihrid]) {
      let i = {
        _version: 1,
        id: uuid(ihrid, ns),
        hrid: ihrid,
        permanentLoanTypeId: refData.loantypes[lt],
        holdingsRecordId: holdings.id,
        status: { name: 'Available' }
      }
      let mt = r.ITEM_TYPE_NAME;
      i.materialTypeId = tsvMap.mtypes[mt];
      let eparts = [];
      if (r.ITEM_ENUM) eparts.push(r.ITEM_ENUM);
      if (r.CHRON) eparts.push(r.CHRON);
      if (r.YEAR) eparts.push(r.YEAR);
      let estr = (eparts[0]) ? eparts.join(' ') : '';
      if (estr) i.enumeration = estr;
      let bc = r.ITEM_BARCODE;
      if (bc && !bcseen[bc]) {
        i.barcode = bc;
        bcseen[bc] = i.hrid;
      } else if (bc) {
        if (!sl) console.log(`WARN barcode "${bc}" already used by ${i.hrid}`);
      }
      let nt = r.ITEM_NOTE;
      if (nt) {
        let t = refData.itemNoteTypes['Note'];
        let o = makeItemNote(nt, t, true);
        i.notes = [ o ];
      }

      if (dbug === 'i') console.log(i);
      if (i.materialTypeId) {
        if (i.permanentLoanTypeId) {
          writeOut(outs.items, i);
          ttl.items++;
          iseen[ihrid] = 1;
          return i.id;
        } else {
          if (!sl) console.log(`ERROR item loantype not found for "${lt}`);
          ttl.itemErr++;
        }
      } else {
        if (!sl) console.log(`ERROR item material type not found for "${mt}" (${i.hrid})`);
        ttl.itemErr++;
      }
    } else {
      console.log(`ERROR: ITEM_ID ${ihrid} already used`);
      ttl.itemErr++;
    }
  }

  const makeBoundWith = (childInstId, itemId, parentHoldingsId) => {
    let hid = (parentHoldingsId) ? parentHoldingsId : i2hMap[childInstId];
    if (hid) {
      let id = uuid(hid + itemId, ns);
      let o = {
        id: id,
        holdingsRecordId: hid,
        itemId: itemId
      }
      if (!bwpSeen[id]) {
        writeOut(outs.bwp, o);
        ttl.boundwiths++;
        bwpSeen[id] = 1;
      }
    }
  }

  const makeInstRel = (f014, f004, itemId, holdings) => {
    let hid = holdings.id;
    let parentId = holdings.instanceId;
    f014.forEach(f => {
      f.subfields.forEach(s => {
        let bid = s.a;
        if (instMap[bid] && bid !== f004) {
          let childId = uuid(bid, ns);
          /*
          let rid = uuid(parentId + childId, ns);
          let robj = {
            id: rid,
            superInstanceId: parentId,
            subInstanceId: childId,
            instanceRelationshipTypeId: refData.instanceRelationshipTypes['bound-with']
          };
          if (!relSeen[rid]) {
            writeOut(outs.rel, robj);
            ttl.relationships++;
            relSeen[rid] = 1;
          }
          */
          makeBoundWith(childId, itemId);
          makeBoundWith('', itemId, hid);
        }
      });
    });
  }

  const hseen = {};
  const i2hMap = {};
  const relSeen = {};
  const bwpSeen = {};
  const bw = [];

  let fileStream = fs.createReadStream(mfhdFile);
  rl = readline.createInterface({
    input: fileStream,
    crlfDelay: Infinity
  });
  for await (let line of rl) {
    ttl.count++;
    let m = JSON.parse(line);
    let ctrl = (m['001']) ? m['001'][0] : '';
    let f004 = (m['004']) ? m['004'][0] : '';
    let bhrid = f004;
    let mh = {};
    if (m['852']) {
      m['852'].forEach(f => {
        f.subfields.forEach(s => {
          let k = Object.keys(s)[0];
          if (!mh[k]) mh[k] = [];
          mh[k].push(s[k]);
        });
      });
      mh.ind1 = m['852'][0].ind1;
      mh.ind2 = m['852'][0].ind2;
    }
    if (mh.i) { 
      mh.i = mh.i.join(' ');
    } 
    let loc = (mh.b) ? mh.b[0] : '';
    let cpn = (mh.t) ? mh.t[0] : '';
    let cn = (mh.h && mh.i) ? mh.h[0] + ' ' + mh.i : (mh.h) ? mh.h[0] : '';
    let typeId = refData.holdingsTypes.Physical;
    let inst = instMap[bhrid];
    let hhrid;
    if (ctrl) {
      hhrid = ctrl;
    }
    let hid = uuid(hhrid, ns);

    if (inst) {
      let h = {
        _version: 1,
        id: hid,
        hrid: hhrid,
        sourceId: refData.holdingsRecordsSources.FOLIO,
        holdingsTypeId: typeId,
        discoverySuppress: suppMap[hhrid] || false
      }
      h.instanceId = inst.id;
      h.permanentLocationId = tsvMap.locations[loc] || '';
      if (cn) {
        h.callNumber = cn;
        h.callNumberTypeId = cnTypeMap[mh.ind1] || cnTypeMap['8'];
      }
      if (mh.k) h.callNumberPrefix = mh.k[0];
      if (cpn) h.copyNumber = cpn;

      h.notes = [];
      let ntype = refData.holdingsNoteTypes.Note;
      if (mh.x) {
        mh.x.forEach(n => {
          let o = makeNote(n, ntype, true);
          h.notes.push(o);
        });
      }
      if (mh.z) {
        mh.z.forEach(n => {
          let o = makeNote(n, ntype, false);
          h.notes.push(o);
        });
      }
      let anotes = m['583'];
      if (anotes) {
        let ntype = refData.holdingsNoteTypes['Action note'];
        anotes.forEach(f => {
          let nparts = []
          f.subfields.forEach(s => {
            let n = Object.values(s)[0];
            let o = makeNote(n, ntype, true);
            h.notes.push(o);
          });
        });
      }

      let eaf = m['856'];
      if (eaf) {
        h.electronicAccess = [];
        eaf.forEach(f => {
          let rstr = elRelMap[f.ind2] || 'No information provided';
          let rid = refData.electronicAccessRelationships[rstr];
          let o = {}
          f.subfields.forEach(s => {
            if (s.u) { 
              o.uri = s.u;
            } else if (s.z) {
              o.linkText = s.z;
            } else if (s['3']) {
              o.materialsSpecification = s['3'];
            }
            o.relationshipId = rid;
          });
          if (o.uri) h.electronicAccess.push(o);
        });
      }

      h.holdingsStatements = [];
      let hst = m['866'] || [];
      hst.forEach(f => {
        let o = {};
        f.subfields.forEach(s => {
          if (s.a) {
            o.statement = s.a;
          } else if (s.z) {
            o.note = s.z;
          } else if (s.x) {
            o.staffNote = s.x;
          }
        });
        h.holdingsStatements.push(o);
      });

      h.holdingsStatementsForSupplements = [];
      hst = m['867'] || [];
      hst.forEach(f => {
        let o = {};
        f.subfields.forEach(s => {
          if (s.a) {
            o.statement = s.a;
          } else if (s.z) {
            o.note = s.z;
          } else if (s.x) {
            o.staffNote = s.x;
          }
        });
        h.holdingsStatementsForSupplements.push(o);
      });

      h.holdingsStatementsForIndexes = [];
      hst = m['868'] || [];
      hst.forEach(f => {
        let o = {};
        f.subfields.forEach(s => {
          if (s.a) {
            o.statement = s.a;
          } else if (s.z) {
            o.note = s.z;
          } else if (s.x) {
            o.staffNote = s.x;
          }
        });
        h.holdingsStatementsForIndexes.push(o);
      });

      let lchar = (m['008'] && m['008'][0]) ? m['008'][0].substring(20, 21) : 'u';
      let lstr = illMap[lchar];
      h.illPolicyId = refData.illPolicies[lstr];
      
      if (h.permanentLocationId) {
        if (!hseen[ctrl]) {
          ttl.holdings++;
          writeOut(outs.holdings, h);
          hseen[ctrl] = h.id;
          i2hMap[h.instanceId] = h.id;

          let itemRecs = items[ctrl];
          if (itemRecs) {
            itemRecs.forEach(item => {
              let iid = makeItems(item, h, inst, m.leader);
              if (m['014']) {
                let o = { f014: m['014'], f004: f004, iid: iid, h: h };
                bw.push(o);
              }
            });
          }

        } else {
          if (!sl) console.log(`ERROR holdings hrid ${hhrid} already used!`);
          ttl.holdingsErr++;
        }
      } else {
        if (!sl) console.log(`ERROR location not found for "${loc}" (${hhrid})`);
        ttl.holdingsErr++;
      }
      if (dbug === 'h') console.log(h);
    } else {
      if (!sl) console.log(`ERROR instance "${bhrid}" not found for ${hhrid}`);
      ttl.holdingsErr++;
    }
  }
  
  bw.forEach(p => {
    makeInstRel(p.f014, p.f004, p.iid, p.h);
  });

  showStats();

} catch (e) {
  console.log(e);
}
