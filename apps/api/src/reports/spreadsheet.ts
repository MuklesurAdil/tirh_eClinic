function cell(value: string | number): string {
  const text = String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<Cell><Data ss:Type="${typeof value === 'number' ? 'Number' : 'String'}">${text}</Data></Cell>`;
}

/** SpreadsheetML that Excel opens. Avoids a vendor spreadsheet library. */
export function buildSpreadsheet(name: string, rows: Array<Array<string | number>>): string {
  const body = rows
    .map((row) => `<Row>${row.map(cell).join('')}</Row>`)
    .join('');
  return `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
<Worksheet ss:Name="${name.replace(/[^\w ]/g, '').slice(0, 31) || 'Report'}">
<Table>${body}</Table>
</Worksheet>
</Workbook>`;
}
