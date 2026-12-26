import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatApaEnAuthorsList,
  formatApaInitials,
  parseGoogleScholarCitation,
} from './apaCitation';

test('formatApaInitials formats full names, hyphenated names, and existing initials', () => {
  assert.equal(formatApaInitials('Ting Jing'), 'T. J.');
  assert.equal(formatApaInitials('Ting-Jing'), 'T.-J.');
  assert.equal(formatApaInitials('Christophe'), 'C.');
  assert.equal(formatApaInitials('James M.'), 'J. M.');
  assert.equal(formatApaInitials('J.M.'), 'J. M.');
  assert.equal(formatApaInitials('JM'), 'J. M.');
  assert.equal(formatApaInitials('K. M.'), 'K. M.');
});

test('formatApaEnAuthorsList formats individuals and organization authors with trailing period', () => {
  assert.equal(
    formatApaEnAuthorsList([
      { enLastName: 'Li', enInitials: 'Ting Jing' },
      { enLastName: 'Barthélémy', enInitials: 'Christophe' },
      { enLastName: 'Carpenter', enInitials: 'James M.' },
    ]),
    'Li, T. J., Barthélémy, C., & Carpenter, J. M.'
  );

  assert.equal(
    formatApaEnAuthorsList([{ enLastName: 'AFCD', enInitials: '' }]),
    'AFCD.'
  );
});

test('parseGoogleScholarCitation parses MLA journal article', () => {
  const input =
    'Li, Ting-Jing, Christophe Barthélémy, and James M. Carpenter. "The Eumeninae (Hymenoptera, Vespidae) of Hong Kong (China), with description of two new species, two new synonymies and a key to the known taxa." Journal of Hymenoptera Research 72 (2019): 127-176.';
  const parsed = parseGoogleScholarCitation(input);
  assert.ok(parsed);
  assert.equal(parsed.detectedFormat, 'MLA');
  assert.equal(parsed.type, 'journal');
  assert.equal(parsed.year, '2019');
  assert.equal(parsed.sourceNameEn, 'Journal of Hymenoptera Research');
  assert.equal(parsed.volIssue, '72');
  assert.equal(parsed.pages, '127-176');
  assert.equal(
    formatApaEnAuthorsList(parsed.authors),
    'Li, T.-J., Barthélémy, C., & Carpenter, J. M.'
  );
});

test('parseGoogleScholarCitation parses APA journal article', () => {
  const input =
    'Li, T. J., Barthélémy, C., & Carpenter, J. M. (2019). The Eumeninae (Hymenoptera, Vespidae) of Hong Kong (China), with description of two new species, two new synonymies and a key to the known taxa. Journal of Hymenoptera Research, 72, 127-176.';
  const parsed = parseGoogleScholarCitation(input);
  assert.ok(parsed);
  assert.equal(parsed.detectedFormat, 'APA');
  assert.equal(parsed.type, 'journal');
  assert.equal(parsed.year, '2019');
  assert.equal(parsed.sourceNameEn, 'Journal of Hymenoptera Research');
  assert.equal(parsed.volIssue, '72');
  assert.equal(parsed.pages, '127-176');
  assert.equal(
    formatApaEnAuthorsList(parsed.authors),
    'Li, T. J., Barthélémy, C., & Carpenter, J. M.'
  );
});

test('parseGoogleScholarCitation parses ISO 690 journal article and normalizes uppercase surnames', () => {
  const input =
    'LI, Ting-Jing; BARTHÉLÉMY, Christophe; CARPENTER, James M. The Eumeninae (Hymenoptera, Vespidae) of Hong Kong (China), with description of two new species, two new synonymies and a key to the known taxa. Journal of Hymenoptera Research, 2019, 72: 127-176.';
  const parsed = parseGoogleScholarCitation(input);
  assert.ok(parsed);
  assert.equal(parsed.detectedFormat, 'ISO 690');
  assert.equal(parsed.type, 'journal');
  assert.equal(parsed.year, '2019');
  assert.equal(parsed.sourceNameEn, 'Journal of Hymenoptera Research');
  assert.equal(parsed.volIssue, '72');
  assert.equal(parsed.pages, '127-176');
  assert.equal(
    formatApaEnAuthorsList(parsed.authors),
    'Li, T.-J., Barthélémy, C., & Carpenter, J. M.'
  );
});

test('parseGoogleScholarCitation handles issue numbers and book format', () => {
  const isoWithIssue =
    'WONG, K. M.; AU, C. P. The Chinese university student. Journal of Chinese and Asian Education, 2009, 12.2: 891-902.';
  const parsedJournal = parseGoogleScholarCitation(isoWithIssue);
  assert.ok(parsedJournal);
  assert.equal(parsedJournal.volIssue, '12(2)');
  assert.equal(parsedJournal.pages, '891-902');

  const apaBook =
    'Bland, D. J., & Osterwalder, A. (2019). Testing business ideas: A field guide for rapid experimentation. John Wiley & Sons.';
  const parsedBook = parseGoogleScholarCitation(apaBook);
  assert.ok(parsedBook);
  assert.equal(parsedBook.type, 'book');
  assert.equal(parsedBook.publisherEn, 'John Wiley & Sons');
  assert.equal(formatApaEnAuthorsList(parsedBook.authors), 'Bland, D. J., & Osterwalder, A.');
});
