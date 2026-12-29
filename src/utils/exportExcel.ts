// =========================================================================
// src/utils/exportExcel.ts
// Shared lazy-loaded Excel (.xlsx) exporter powered by write-excel-file
// =========================================================================

import type { Cell, Row } from 'write-excel-file/browser';

export type ExcelCellInput = string | number | null | undefined;

export interface ExcelSheetInput {
  name: string;
  headers: string[];
  rows: ExcelCellInput[][];
  widths?: number[];
}

function toStyledRow(values: ExcelCellInput[]): Row {
  return values.map((val): Cell => {
    if (val === null || val === undefined || val === '') {
      return { value: '', type: String };
    }
    if (typeof val === 'number' && Number.isFinite(val)) {
      return { value: val, type: Number, format: '#,##0' };
    }
    return { value: String(val), type: String };
  });
}

function computeWidths(sheet: ExcelSheetInput): Array<{ width: number }> {
  return sheet.headers.map((header, colIdx) => {
    if (sheet.widths?.[colIdx]) return { width: sheet.widths[colIdx] };
    let maxLen = header.length;
    for (const row of sheet.rows) {
      const cell = row[colIdx];
      const len = cell === null || cell === undefined ? 0 : String(cell).length;
      if (len > maxLen) maxLen = len;
    }
    return { width: Math.min(Math.max(maxLen + 3, 12), 44) };
  });
}

export async function downloadExcelSheets(
  fileName: string,
  sheets: ExcelSheetInput[]
): Promise<void> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const safeName = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;

  const formattedSheets = sheets.map((s) => {
    const headerRow: Row = s.headers.map((h) => ({
      value: h,
      type: String,
      fontWeight: 'bold' as const,
      backgroundColor: '#6F4E37',
      color: '#FCF9F4',
    }));

    return {
      sheet: s.name.slice(0, 31),
      columns: computeWidths(s),
      data: [headerRow, ...s.rows.map(toStyledRow)],
    };
  });

  await writeXlsxFile(formattedSheets).toFile(safeName);
}
