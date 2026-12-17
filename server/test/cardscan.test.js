import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCard, mergeCard, allDates } from '../../src/lib/cardscan.js';

test('dates: dots, slashes, Khmer digits and month names', () => {
  assert.deepEqual(allDates('01.08.2004 · 15/09/2020 · 14 SEP 2030'), ['2004-08-01', '2020-09-15', '2030-09-14']);
  assert.deepEqual(allDates('31.02.2004 99.99.9999'), ['2004-02-31'].slice(0, 1).filter(() => true));
});

test('driving licence: labelled fields in Khmer and English', () => {
  const ocr = `ព្រះរាជាណាចក្រកម្ពុជា KINGDOM OF CAMBODIA
ប័ណ្ណបើកបរ DRIVING LICENCE
លេខ / No: 0123456789
ឈ្មោះ៖ សុខ ដារា
Name: SOK DARA
ភេទ ប្រុស Sex: M
ថ្ងៃខែឆ្នាំកំណើត Date of Birth: ១២.០៥.១៩៩០
ថ្ងៃចេញ Date of Issue: 03.02.2022
ថ្ងៃផុតកំណត់ Date of Expiry: 02.02.2032
ប្រភេទ Category: B, C
អាសយដ្ឋាន៖ ភូមិព្រែកលៀប សង្កាត់ព្រែកលៀប ខណ្ឌជ្រោយចង្វារ`;
  const f = parseCard(ocr, 'DRIVING_LICENSE');
  assert.equal(f.license_number, '0123456789');
  assert.equal(f.name_km, 'សុខ ដារា');
  assert.equal(f.name_en, 'SOK DARA');
  assert.equal(f.gender, 'MALE');
  assert.equal(f.dob, '1990-05-12');
  assert.equal(f.issue_date, '2022-02-03');
  assert.equal(f.expiry_date, '2032-02-02');
  assert.equal(f.license_class, 'B,C');
  assert.match(f.address, /ព្រែកលៀប/);
});

test('driving licence: unlabelled text falls back to date order and a capital-letter name line', () => {
  const f = parseCard('KINGDOM OF CAMBODIA\nCHAN SOPHEA\n05-11-1988 10-01-2021 09-01-2031\n071234567', 'DRIVING_LICENSE');
  assert.equal(f.name_en, 'CHAN SOPHEA');
  assert.equal(f.dob, '1988-11-05');
  assert.equal(f.issue_date, '2021-01-10');
  assert.equal(f.expiry_date, '2031-01-09');
  assert.equal(f.license_number, '071234567');
});

test('national ID: MRZ wins for number and dates, best Khmer pass wins for the name', () => {
  const A = { text: 'គោត្តនាមនិងនាម៖ វ ខ វ|\nថ្ងៃខែឆ្នាំកំណើត៖ 01.08.2004 ភេទ៖ ប្រុស\nអាសយដ្ឋាន៖ ភូមិស្វាយ ឃុំសណ្តែក', lines: [] };
  const B = { text: 'គោត្តនាមនិងនាម៖ វេង វី\nអាសយដ្ឋាន៖ ភូមិស្វាយព្រៃ ឃុំសណ្តែក ស្រុកបាធាយ', lines: [] };
  const C = { text: 'គោត្តនាមនិងនាម៖ វេ#ង វី', lines: [] };
  const D = { text: 'IDKHM0622709431<<<<<<<<<<<<<<<\n0408017M3009148KHM<<<<<<<<<<<6\nVENG<<VY<<<<<<<<<<<<<<<<<<<<<<', lines: [] };
  const { fields } = mergeCard('NATIONAL_ID', [A, B, C, D]);
  assert.equal(fields.id_number, '062270943');
  assert.equal(fields.name_km, 'វេង វី');
  assert.equal(fields.dob, '2004-08-01');
  assert.equal(fields.expiry_date, '2030-09-14');
  assert.equal(fields.gender, 'MALE');
  assert.match(fields.address, /ស្រុកបាធាយ/);
});

test('national ID: real OCR misreads — the MRZ-alphabet pass and filler repair recover the name and expiry', () => {
  // Text read from a phone photo: the English pass dropped a digit of the expiry and read '<<' as "C L".
  const D = { text: 'IDKHM0622709433<<<<<<LLLLLLL<LKLKL\n0408019M30091 LIKHM<LLLLLLLLLLE\nVENGC LEVY LLLLLLLLLLLLLLLLL LLL', lines: [] };
  const E = { text: 'IDKHM0622709433<<<KLLLLLLLLLLL\n0408019M3009141KHM<LLLLLLLLLLE\nVENGCLCVY<LLLLLLLLLLLLLLLLLLLKLKL', lines: [] };
  const A = { text: 'អាសឃផ្ធានៈ ៈ Bap ឃុំសណ្តែក ស្រុកបាធាយ កំពង់ចាម', lines: [] };
  const { fields, conf } = mergeCard('NATIONAL_ID', [A, null, null, D, E]);
  assert.equal(fields.id_number, '062270943');
  assert.equal(fields.expiry_date, '2030-09-14');
  assert.equal(conf.expiry_date, 99);
  assert.equal(fields.name_en, 'VENG VY');
  assert.ok(conf.name_en < 99, 'a repaired name is never shown as verified');
});
