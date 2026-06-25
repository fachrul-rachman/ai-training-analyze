const { truncateText } = require('../utils/text');

function quoteSheetName(sheetName) {
  return `'${String(sheetName).replace(/'/g, "''")}'`;
}

function columnLetter(index) {
  let n = index + 1;
  let letters = '';

  while (n > 0) {
    const remainder = (n - 1) % 26;
    letters = String.fromCharCode(65 + remainder) + letters;
    n = Math.floor((n - 1) / 26);
  }

  return letters;
}

async function readSheetRows(sheets, spreadsheetId, sheetName) {
  const range = `${quoteSheetName(sheetName)}!A:Z`;
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range
  });

  const values = response.data.values || [];
  if (values.length === 0) {
    throw new Error(`Sheet "${sheetName}" is empty`);
  }

  const headers = values[0].map((header) => String(header).trim());
  const rows = values.slice(1).map((row, index) => ({
    rowNumber: index + 2,
    values: row,
    data: rowToObject(headers, row)
  }));

  return { headers, rows };
}

function rowToObject(headers, row) {
  return headers.reduce((acc, header, index) => {
    acc[header] = row[index] == null ? '' : row[index];
    return acc;
  }, {});
}

async function updateCells(sheets, spreadsheetId, sheetName, headers, rowNumber, valuesByHeader) {
  const data = Object.entries(valuesByHeader).map(([header, value]) => {
    const columnIndex = headers.indexOf(header);
    if (columnIndex === -1) {
      throw new Error(`Cannot update missing header "${header}"`);
    }

    return {
      range: `${quoteSheetName(sheetName)}!${columnLetter(columnIndex)}${rowNumber}`,
      values: [[value == null ? '' : String(value)]]
    };
  });

  if (data.length === 0) {
    return;
  }

  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId,
    requestBody: {
      valueInputOption: 'USER_ENTERED',
      data
    }
  });
}

async function updateStatus(sheets, spreadsheetId, sheetName, headers, rowNumber, status, fields = {}) {
  const values = {
    Status: status,
    ...fields
  };

  if (Object.prototype.hasOwnProperty.call(values, 'Error')) {
    values.Error = truncateText(values.Error, 1000);
  }

  await updateCells(sheets, spreadsheetId, sheetName, headers, rowNumber, values);
}

module.exports = {
  columnLetter,
  quoteSheetName,
  readSheetRows,
  rowToObject,
  updateCells,
  updateStatus
};
