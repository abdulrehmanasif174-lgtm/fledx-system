import ExcelJS from 'exceljs';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 500);
}

export function downloadCsvRows(
  headers: string[],
  rows: Array<Record<string, unknown> | unknown[]>,
  filename: string
) {
  const escape = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v);
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const lines = [headers.map(escape).join(',')];
  for (const r of rows) {
    if (Array.isArray(r)) {
      lines.push(r.map(escape).join(','));
    } else {
      lines.push(headers.map((h) => escape(r[h])).join(','));
    }
  }
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

export async function downloadExcelWorkbook(
  sheets: Array<{
    name: string;
    headers: string[];
    rows: Array<Record<string, unknown> | unknown[]>;
  }>,
  filename: string
) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'FLEDX Operations System';
  workbook.created = new Date();

  for (const sheetDef of sheets) {
    const safeName = sheetDef.name.replace(/[\\/?*[\]:]/g, '_').slice(0, 31) || 'Sheet';
    const ws = workbook.addWorksheet(safeName);
    ws.views = [{ state: 'frozen', ySplit: 1 }];

    const headerRow = ws.addRow(sheetDef.headers);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF102139' },
    };
    headerRow.height = 24;

    for (const r of sheetDef.rows) {
      const vals = Array.isArray(r)
        ? r
        : sheetDef.headers.map((h) => (r[h] === undefined || r[h] === null ? '' : r[h]));
      ws.addRow(vals);
    }

    sheetDef.headers.forEach((h, idx) => {
      const col = ws.getColumn(idx + 1);
      const maxDataLen = sheetDef.rows.slice(0, 50).reduce<number>((max, r) => {
        const val = Array.isArray(r) ? r[idx] : r[h];
        return Math.max(max, String(val ?? '').length);
      }, h.length);
      col.width = Math.min(42, Math.max(12, maxDataLen + 4));
    });
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export async function parseExcelFileToRows(file: File): Promise<{
  headers: string[];
  rows: Array<Record<string, string>>;
}> {
  const buf = await file.arrayBuffer();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buf);
  const ws = workbook.worksheets[0];
  if (!ws || ws.rowCount < 2) {
    throw new Error('Excel workbook must contain a header row and at least one data row.');
  }

  const headerValues: string[] = [];
  ws.getRow(1).eachCell({ includeEmpty: true }, (cell, colNumber) => {
    headerValues[colNumber - 1] = String(cell.text || cell.value || '').trim();
  });
  while (headerValues.length > 0 && !headerValues[headerValues.length - 1]) {
    headerValues.pop();
  }
  const cleanHeaders = headerValues.map((h, i) => h || `Column_${i + 1}`);

  const rows: Array<Record<string, string>> = [];
  for (let rIdx = 2; rIdx <= ws.rowCount; rIdx++) {
    const row = ws.getRow(rIdx);
    const obj: Record<string, string> = {};
    let hasValue = false;
    for (let cIdx = 0; cIdx < cleanHeaders.length; cIdx++) {
      const cell = row.getCell(cIdx + 1);
      let strVal = '';
      if (cell.value instanceof Date) {
        strVal = cell.value.toISOString().slice(0, 10);
      } else if (cell.value && typeof cell.value === 'object' && 'text' in cell.value) {
        strVal = String((cell.value as { text?: unknown }).text || '');
      } else if (cell.value && typeof cell.value === 'object' && 'result' in cell.value) {
        strVal = String((cell.value as { result?: unknown }).result ?? '');
      } else {
        strVal = String(cell.text || cell.value || '').trim();
      }
      if (strVal) hasValue = true;
      obj[cleanHeaders[cIdx]] = strVal;
    }
    if (hasValue) rows.push(obj);
  }
  return { headers: cleanHeaders, rows };
}
