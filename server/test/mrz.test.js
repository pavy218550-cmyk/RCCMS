import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDigit, parseMRZ } from '../../src/lib/mrz.js';

test('MRZ check digit (ICAO 7-3-1)', () => {
  assert.equal(checkDigit('062270943'), 3);
  assert.equal(checkDigit('040801'), 9);
  assert.equal(checkDigit('300914'), 1);
  assert.equal(checkDigit('L898902C3'), 6); // ICAO 9303 specimen
});

test('Cambodian ID MRZ parsed, check digits verified', () => {
  const { fields, checks } = parseMRZ('IDKHM0622709433<<<<<<<<<<<<<<<\n0408019M3009141KHM<<<<<<<<<<<8\nVENG<<VY<<<<<<<<<<<<<<<<<<<<<<');
  assert.deepEqual(fields, { id_number: '062270943', dob: '2004-08-01', gender: 'MALE', expiry_date: '2030-09-14', name_en: 'VENG VY' });
  assert.equal(checks.id_number, true);
  assert.equal(checks.dob, true);
  assert.equal(checks.expiry_date, true);
});

test('MRZ tolerates typical OCR noise (spaces, O for 0, « for <<)', () => {
  const { fields, checks } = parseMRZ('I D K H M O62270943 3 <<<<\n04O8O19 M 3OO9141 KHM<<<«\nVENG«VY<<<<KK');
  assert.equal(fields.id_number, '062270943');
  assert.equal(checks.id_number, true);
  assert.equal(fields.dob, '2004-08-01');
  assert.equal(fields.name_en, 'VENG VY');
});

test('name line with fillers misread as L/K/C is repaired but not trusted', () => {
  const { fields, checks } = parseMRZ('IDKHM0622709433<<<<<<LLLLLLLLK\n040801 9M300914 1KHML<LLLKLLLLLLLS\nVENGCLCVYLLLLLLLLLLLLLLLLLLKLKL LK');
  assert.equal(fields.id_number, '062270943');
  assert.equal(fields.expiry_date, '2030-09-14');
  assert.equal(fields.name_en, 'VENG VY');
  assert.equal(checks.name_en, false);
});

test('a wrong check digit is reported, not trusted', () => {
  const { fields, checks } = parseMRZ('IDKHM0622709438<<<<<<<<<<<<<<<');
  assert.equal(fields.id_number, '062270943');
  assert.equal(checks.id_number, false);
});
