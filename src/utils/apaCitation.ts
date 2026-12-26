/**
 * APA 7th 英文作者格式化與 Google Scholar 引文（MLA / APA / ISO 690）自動解析工具
 */

export interface ApaAuthorInput {
  zh: string;
  enLastName: string;
  enInitials: string;
}

export type ScholarCitationFormat = 'APA' | 'MLA' | 'ISO 690';

export interface ParsedScholarCitation {
  detectedFormat: ScholarCitationFormat;
  type: 'journal' | 'book';
  authors: ApaAuthorInput[];
  year: string;
  titleEn: string;
  titleZh: string;
  sourceNameEn: string;
  sourceNameZh: string;
  publisherEn: string;
  publisherZh: string;
  volIssue: string;
  pages: string;
  url: string;
}

const CJK_REGEX = /[\u3400-\u9FFF\uF900-\uFAFF]/;

/**
 * 將英文名字或縮寫正規化為標準 APA 7th Initials 格式
 * 範例：
 * - "Ting Jing" -> "T. J."
 * - "Ting-Jing" -> "T.-J."
 * - "Christophe" -> "C."
 * - "James M." -> "J. M."
 * - "J.M." / "JM" -> "J. M."
 */
export function formatApaInitials(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';

  // 先把連在一起的縮寫如 "J.M." 拆開為 "J. M."，但保留連字號如 "T.-J."
  const spaced = cleaned.replace(/\.(\p{L})/gu, '. $1');
  const tokens = spaced.split(/\s+/).filter(Boolean);

  const formattedTokens = tokens
    .map((token) => {
      // 處理連字號雙名，例如 "Ting-Jing" -> "T.-J."、"T.-J." -> "T.-J."
      if (token.includes('-')) {
        const subParts = token
          .split('-')
          .map((part) => part.replace(/\.+$/g, '').trim())
          .filter(Boolean);
        if (subParts.length === 0) return '';
        return subParts
          .map((part) => {
            const firstChar = Array.from(part)[0];
            return firstChar ? `${firstChar.toUpperCase()}.` : '';
          })
          .filter(Boolean)
          .join('-');
      }

      const stripped = token.replace(/\.+$/g, '').trim();
      if (!stripped) return '';

      // 若是全大寫純縮寫串（2~3 個字母，例如 "JM" 或 "KML"），拆成 "J. M."
      if (/^\p{Lu}{2,3}$/u.test(stripped)) {
        return Array.from(stripped)
          .map((ch) => `${ch}.`)
          .join(' ');
      }

      // 一般名字（如 "Ting", "Christophe", "James", "M"）取首字母大寫加句點
      const firstChar = Array.from(stripped)[0];
      return firstChar ? `${firstChar.toUpperCase()}.` : '';
    })
    .filter(Boolean);

  return formattedTokens.join(' ');
}

/**
 * 將 ISO 690 全大寫姓氏（如 "BARTHÉLÉMY", "LI", "VAN DER BERG"）轉為標準大小寫
 * 若非全大寫（如 "McDonald", "de la Cruz"）則原樣保留
 */
function normalizeSurnameCase(surname: string): string {
  const trimmed = surname.trim();
  if (!trimmed) return '';

  const letters = trimmed.replace(/[^\p{L}]/gu, '');
  const isAllUpper = letters.length > 0 && letters === letters.toUpperCase();
  if (!isAllUpper) return trimmed;

  return trimmed
    .split(/(\s+|-|')/)
    .map((segment) => {
      if (!segment || /^(\s+|-|')$/.test(segment)) return segment;
      const chars = Array.from(segment);
      return chars[0].toUpperCase() + chars.slice(1).join('').toLowerCase();
    })
    .join('');
}

/**
 * 格式化單一位英文作者為 APA 7th 格式
 * - 個人作者（有姓與名/縮寫）：`Surname, A. B.`
 * - 機構作者（僅有 enLastName）：原樣回傳 `Organization`
 */
export function formatApaEnAuthor(author: Pick<ApaAuthorInput, 'enLastName' | 'enInitials'>): string {
  const last = author.enLastName.trim();
  const init = formatApaInitials(author.enInitials);
  if (last && init) return `${last}, ${init}`;
  if (last) return last;
  return '';
}

/**
 * 將多位英文作者組合為 APA 7th 作者字串（並確保結尾有句點供銜接 (Year).）
 */
export function formatApaEnAuthorsList(authors: Pick<ApaAuthorInput, 'enLastName' | 'enInitials'>[]): string {
  const validEnAuthors = authors
    .map((a) => formatApaEnAuthor(a))
    .filter(Boolean);

  let formatted = '';
  if (validEnAuthors.length === 1) {
    formatted = validEnAuthors[0];
  } else if (validEnAuthors.length === 2) {
    formatted = `${validEnAuthors[0]}, & ${validEnAuthors[1]}`;
  } else if (validEnAuthors.length >= 3 && validEnAuthors.length <= 20) {
    const allExceptLast = validEnAuthors.slice(0, -1).join(', ');
    const lastOne = validEnAuthors[validEnAuthors.length - 1];
    formatted = `${allExceptLast}, & ${lastOne}`;
  } else if (validEnAuthors.length > 20) {
    const first19 = validEnAuthors.slice(0, 19).join(', ');
    const lastOne = validEnAuthors[validEnAuthors.length - 1];
    formatted = `${first19}, ... ${lastOne}`;
  } else {
    formatted = 'Author, A. A.';
  }

  return formatted.endsWith('.') ? formatted : `${formatted}.`;
}

/**
 * 解析 "First [Middle] Last" 格式的個人作者（用於 MLA 第 2 位以後作者）
 */
function parseFirstLastAuthor(raw: string): ApaAuthorInput | null {
  const cleaned = raw.trim().replace(/^and\s+/i, '').replace(/\.$/, '').trim();
  if (!cleaned || /^et al\.?$/i.test(cleaned)) return null;

  if (CJK_REGEX.test(cleaned)) {
    return { zh: cleaned, enLastName: '', enInitials: '' };
  }

  // 若包含逗號則視為 "Last, First"
  if (cleaned.includes(',')) {
    const [lastPart, ...rest] = cleaned.split(',');
    const given = rest.join(' ').trim();
    return {
      zh: '',
      enLastName: normalizeSurnameCase(lastPart),
      enInitials: formatApaInitials(given),
    };
  }

  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return { zh: '', enLastName: normalizeSurnameCase(parts[0]), enInitials: '' };
  }

  const lastName = parts[parts.length - 1];
  const givenNames = parts.slice(0, -1).join(' ');
  return {
    zh: '',
    enLastName: normalizeSurnameCase(lastName),
    enInitials: formatApaInitials(givenNames),
  };
}

/**
 * 解析 "Last, First/Initials" 格式的作者
 */
function parseLastFirstAuthor(raw: string): ApaAuthorInput | null {
  const cleaned = raw.trim().replace(/^&\s*/, '').replace(/^and\s+/i, '').trim();
  if (!cleaned || /^et al\.?$/i.test(cleaned)) return null;

  if (CJK_REGEX.test(cleaned)) {
    return { zh: cleaned.replace(/\.$/, ''), enLastName: '', enInitials: '' };
  }

  const commaIdx = cleaned.indexOf(',');
  if (commaIdx === -1) {
    return { zh: '', enLastName: normalizeSurnameCase(cleaned.replace(/\.$/, '')), enInitials: '' };
  }

  const lastName = cleaned.slice(0, commaIdx).trim();
  const givenPart = cleaned.slice(commaIdx + 1).trim();
  return {
    zh: '',
    enLastName: normalizeSurnameCase(lastName),
    enInitials: formatApaInitials(givenPart),
  };
}

/**
 * 解析 APA 風格作者區塊，例如：
 * "Li, T. J., Barthélémy, C., & Carpenter, J. M."
 */
function parseApaAuthors(authorBlock: string): ApaAuthorInput[] {
  const cleaned = authorBlock.trim().replace(/\.\.\./g, ', ');
  if (!cleaned) return [];

  // 依照 "Surname, Initials." 結構切分：先用 ", &" / " &" 切分最後一位，再在 "., " 處切分
  const normalized = cleaned
    .replace(/,\s*&\s+/g, ' || ')
    .replace(/\s+&\s+/g, ' || ')
    .replace(/\.\s*,\s+/g, '. || ');

  const segments = normalized.split(' || ').map((s) => s.trim()).filter(Boolean);
  const parsed = segments
    .map((seg) => parseLastFirstAuthor(seg))
    .filter((a): a is ApaAuthorInput => a !== null);

  return parsed.length > 0 ? parsed : [{ zh: '', enLastName: cleaned, enInitials: '' }];
}

/**
 * 解析 ISO 690 作者區塊，例如：
 * "LI, Ting-Jing; BARTHÉLÉMY, Christophe; CARPENTER, James M."
 */
function parseIso690Authors(authorBlock: string): ApaAuthorInput[] {
  const cleaned = authorBlock.trim().replace(/\.$/, '');
  if (!cleaned) return [];

  const segments = cleaned.split(/\s*;\s*/).map((s) => s.trim()).filter(Boolean);
  const parsed = segments
    .map((seg) => parseLastFirstAuthor(seg))
    .filter((a): a is ApaAuthorInput => a !== null);

  return parsed;
}

/**
 * 解析 MLA 作者區塊，例如：
 * "Li, Ting-Jing, Christophe Barthélémy, and James M. Carpenter."
 */
function parseMlaAuthors(authorBlock: string): ApaAuthorInput[] {
  const cleaned = authorBlock.trim().replace(/\.$/, '');
  if (!cleaned) return [];

  if (CJK_REGEX.test(cleaned)) {
    return cleaned
      .split(/[、,，]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((zh) => ({ zh, enLastName: '', enInitials: '' }));
  }

  // 拆出首位 "Last, First" 與其餘 ", First Last, and First Last"
  const parts = cleaned.split(/\s*,\s*/).filter(Boolean);
  if (parts.length === 1) {
    const single = parseFirstLastAuthor(parts[0]);
    return single ? [single] : [];
  }

  const authors: ApaAuthorInput[] = [];
  // MLA 第一位作者為 "Last, First"（若第 2 段以 "and " 開頭代表只有兩位且首位是機構或單名）
  if (!/^and\s+/i.test(parts[1])) {
    const firstAuthor = parseLastFirstAuthor(`${parts[0]}, ${parts[1]}`);
    if (firstAuthor) authors.push(firstAuthor);
    for (let i = 2; i < parts.length; i += 1) {
      const next = parseFirstLastAuthor(parts[i]);
      if (next) authors.push(next);
    }
  } else {
    for (const part of parts) {
      const next = parseFirstLastAuthor(part);
      if (next) authors.push(next);
    }
  }

  return authors;
}

function normalizeVolIssue(rawVol: string): string {
  const cleaned = rawVol.trim();
  // 處理 MLA / ISO 690 的 "72.3" -> "72(3)"
  const dotMatch = cleaned.match(/^(\d+)\.(\d+[a-zA-Z0-9-]*)$/);
  if (dotMatch) {
    return `${dotMatch[1]}(${dotMatch[2]})`;
  }
  return cleaned;
}

function normalizePages(rawPages: string): string {
  return rawPages
    .trim()
    .replace(/^pp?\.\s*/i, '')
    .replace(/\.$/, '')
    .trim();
}

function assignLanguageFields(
  title: string,
  sourceName: string,
  publisher: string
): Pick<ParsedScholarCitation, 'titleEn' | 'titleZh' | 'sourceNameEn' | 'sourceNameZh' | 'publisherEn' | 'publisherZh'> {
  const isTitleZh = CJK_REGEX.test(title);
  const isSourceZh = CJK_REGEX.test(sourceName);
  const isPubZh = CJK_REGEX.test(publisher);

  return {
    titleZh: isTitleZh ? title : '',
    titleEn: isTitleZh ? '' : title,
    sourceNameZh: isSourceZh ? sourceName : '',
    sourceNameEn: isSourceZh ? '' : sourceName,
    publisherZh: isPubZh ? publisher : '',
    publisherEn: isPubZh ? '' : publisher,
  };
}

/**
 * 自動辨識並解析 Google Scholar 複製出來的 MLA / APA / ISO 690 引文
 */
export function parseGoogleScholarCitation(rawInput: string): ParsedScholarCitation | null {
  let text = rawInput
    .replace(/\r?\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!text) return null;

  // 若使用者連同 Google Scholar 左欄標籤（MLA / APA / ISO 690）一起複製，先清除前綴
  text = text.replace(/^(?:MLA|APA|ISO\s*690)\s+/i, '').trim();

  // 擷取結尾的 URL 或 DOI
  let url = '';
  const urlMatch = text.match(/\s*(https?:\/\/\S+|doi:\s*\S+)\s*$/i);
  if (urlMatch) {
    const rawUrl = urlMatch[1].replace(/[.,;]+$/, '');
    url = rawUrl.toLowerCase().startsWith('doi:')
      ? `https://doi.org/${rawUrl.replace(/^doi:\s*/i, '')}`
      : rawUrl;
    text = text.slice(0, urlMatch.index).trim();
  }

  // ==========================================
  // 1. 嘗試解析 MLA（特徵：標題以雙引號包住）
  // ==========================================
  const mlaJournalMatch = text.match(
    /^(.+?)\.\s*["“](.+?)[."”]\s*["”]?\s*(.+?)\s+(\d+(?:\.\d+|\(\d+[^)]*\))?)\s*\((\d{4}[a-z]?)\)\s*:\s*([^.]+)\.?$/
  );
  if (mlaJournalMatch) {
    const [, authorPart, rawTitle, journalPart, rawVol, year, rawPages] = mlaJournalMatch;
    const title = rawTitle.trim().replace(/\.$/, '');
    const authors = parseMlaAuthors(authorPart);
    return {
      detectedFormat: 'MLA',
      type: 'journal',
      authors: authors.length > 0 ? authors : [{ zh: '', enLastName: authorPart.trim(), enInitials: '' }],
      year,
      ...assignLanguageFields(title, journalPart.trim().replace(/,$/, ''), ''),
      volIssue: normalizeVolIssue(rawVol),
      pages: normalizePages(rawPages),
      url,
    };
  }

  // MLA 無頁碼或僅有年份的期刊文章：Author. "Title." Journal 72 (2019).
  const mlaJournalNoPageMatch = text.match(
    /^(.+?)\.\s*["“](.+?)[."”]\s*["”]?\s*(.+?)\s+(\d+(?:\.\d+|\(\d+[^)]*\))?)\s*\((\d{4}[a-z]?)\)\.?$/
  );
  if (mlaJournalNoPageMatch) {
    const [, authorPart, rawTitle, journalPart, rawVol, year] = mlaJournalNoPageMatch;
    const title = rawTitle.trim().replace(/\.$/, '');
    const authors = parseMlaAuthors(authorPart);
    return {
      detectedFormat: 'MLA',
      type: 'journal',
      authors: authors.length > 0 ? authors : [{ zh: '', enLastName: authorPart.trim(), enInitials: '' }],
      year,
      ...assignLanguageFields(title, journalPart.trim().replace(/,$/, ''), ''),
      volIssue: normalizeVolIssue(rawVol),
      pages: '',
      url,
    };
  }

  // ==========================================
  // 2. 嘗試解析 APA（特徵：作者後緊接 (YYYY). 或 (n.d.).）
  // ==========================================
  const apaBaseMatch = text.match(/^(.+?)\s*\((\d{4}[a-z]?|n\.d\.)\)\.\s*(.+)$/);
  if (apaBaseMatch) {
    const [, authorPart, rawYear, restRaw] = apaBaseMatch;
    const year = rawYear === 'n.d.' ? '' : rawYear;
    const authors = parseApaAuthors(authorPart);
    const rest = restRaw.trim().replace(/\.$/, '');

    // 嘗試拆出期刊格式：Title. Journal Name, 72(1), 127-176
    const journalTailMatch = rest.match(
      /^(.+?)[.?!]\s+([^.]+?),\s*(\d+(?:\([^)]+\))?)(?:,\s*([A-Za-z]?\d+(?:\s*[-–—]\s*[A-Za-z]?\d+)?))?$/
    );
    if (journalTailMatch) {
      const [, title, journalName, volIssue, pages = ''] = journalTailMatch;
      return {
        detectedFormat: 'APA',
        type: 'journal',
        authors,
        year,
        ...assignLanguageFields(title.trim(), journalName.trim(), ''),
        volIssue: normalizeVolIssue(volIssue),
        pages: normalizePages(pages),
        url,
      };
    }

    // 書籍格式：Book Title. Publisher
    const lastDotIdx = rest.lastIndexOf('. ');
    if (lastDotIdx > 0) {
      const title = rest.slice(0, lastDotIdx).trim();
      const publisher = rest.slice(lastDotIdx + 2).trim();
      return {
        detectedFormat: 'APA',
        type: 'book',
        authors,
        year,
        ...assignLanguageFields(title, '', publisher),
        volIssue: '',
        pages: '',
        url,
      };
    }

    return {
      detectedFormat: 'APA',
      type: 'book',
      authors,
      year,
      ...assignLanguageFields(rest, '', ''),
      volIssue: '',
      pages: '',
      url,
    };
  }

  // ==========================================
  // 3. 嘗試解析 ISO 690
  //    期刊特徵：Author1; Author2. Title. Journal, 2019, 72(1): 127-176. 或 Journal, 2019, 72.1: 127-176.
  // ==========================================
  const isoJournalMatch = text.match(
    /^(.+?)\.\s+(.+?)[.?!]\s+([^.]+?),\s*(\d{4}[a-z]?),\s*(\d+(?:\.\d+|\([^)]+\))?)\s*(?::\s*([^.]+))?\.?$/
  );
  if (isoJournalMatch) {
    const [, authorPart, title, journalName, year, rawVol, rawPages = ''] = isoJournalMatch;
    const authors = authorPart.includes(';')
      ? parseIso690Authors(authorPart)
      : (() => {
          const single = parseLastFirstAuthor(authorPart);
          return single ? [single] : [];
        })();

    return {
      detectedFormat: 'ISO 690',
      type: 'journal',
      authors: authors.length > 0 ? authors : [{ zh: '', enLastName: authorPart.trim(), enInitials: '' }],
      year,
      ...assignLanguageFields(title.trim(), journalName.trim(), ''),
      volIssue: normalizeVolIssue(rawVol),
      pages: normalizePages(rawPages),
      url,
    };
  }

  // ==========================================
  // 4. 嘗試解析 MLA / ISO 690 書籍格式：Author. Book Title. Publisher, 2019.
  // ==========================================
  const bookTailMatch = text.match(/^(.+?)\.\s+(.+?)\.\s+([^.]+?),\s*(\d{4}[a-z]?)\.?$/);
  if (bookTailMatch) {
    const [, authorPart, title, publisher, year] = bookTailMatch;
    const isIso = authorPart.includes(';') || /^[A-ZÀ-Ý\s'-]{2,},/.test(authorPart);
    const authors = isIso ? parseIso690Authors(authorPart) : parseMlaAuthors(authorPart);
    return {
      detectedFormat: isIso ? 'ISO 690' : 'MLA',
      type: 'book',
      authors: authors.length > 0 ? authors : [{ zh: '', enLastName: authorPart.trim(), enInitials: '' }],
      year,
      ...assignLanguageFields(title.trim(), '', publisher.trim()),
      volIssue: '',
      pages: '',
      url,
    };
  }

  return null;
}
